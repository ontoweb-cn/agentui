// @see specs/004-intellect-enterprise-adapter/data-model.md (实体 1)
// @see specs/004-intellect-enterprise-adapter/contracts/intellect-enterprise-sse-mapping.ts
/**
 * IntellectEnterpriseAdapter — Intellect 企业版(intellect-team)Adapter 实现。
 *
 * Authority source: specs/004-intellect-enterprise-adapter/data-model.md
 * Runtime: bff/src/services/adapters/intellect-enterprise/intellect-enterprise-adapter.ts
 *
 * Constitution references (v1.3.0):
 * - Principle II (Adapter Abstraction): Layer 1 所有后端必选实现
 * - Principle IV (SSE Dual-Protocol): sendMessage 用 parseIntellectEnterpriseRunEventsSSE
 *   (v1.3.0 /v1/runs events SSE 格式,不复用 parseIntellectEnterpriseSSE/parseCanvasWorkflowSSE)
 * - Principle V (Tenant Isolation): 注入 X-Intellect-Team / X-Intellect-Project 头
 *   (通过 httpClient 统一注入,BffTenant.intellectTenantId 映射到 BackendContext.intellectTeamId)
 * - Principle VIII (BFF ↔ Intellect Enterprise Access Contract):
 *   v1.3.0 主通道 POST /v1/runs + GET /v1/runs/{run_id}/events,鉴权 API_SERVER_KEY
 *   审批端点 POST /v1/runs/{run_id}/approval
 *
 * Naming: 类名 IntellectEnterpriseAdapter,目录 intellect-enterprise/(Constitution 命名规范)
 */

import type { IHarnessAdapter } from '../../../types/adapter';
import type {
  AgentSummary,
  SendMessageRequest,
  Session,
} from '../../../types/domain';
import type {
  HarnessBackend,
  HarnessCapabilities,
} from '../../../types/harness';
import type { StreamIterable } from '../../../types/stream';
import type { BackendContext } from '../../../types/tenant';
import { redactWebSearchSecretsFromPromptConfig } from '../../../utils/web-search-capability';
import { omitBlankWebSearchApiKeys } from '../../../utils/web-search-validation';
import {
  IntellectBackendError,
  IntellectEnterpriseHttpClient,
  IntellectNotFoundError,
} from './http-client';
import { parseIntellectEnterpriseRunEventsSSE } from './parse-intellect-enterprise-run-events-sse';

/**
 * 企业版默认能力(当 /v1/capabilities 端点不存在时降级返回)。
 * research.md R4 决策:canvas=false(Principle III),multiTenant=true(Principle V,实例内 Team/Project 组织模型)。
 * 注意:真正的租户隔离通过多实例部署实现,multiTenant flag 仅表示实例内 Team/Project 组织能力。
 */
const DEFAULT_ENTERPRISE_CAPABILITIES: HarnessCapabilities = {
  canvas: false,
  knowledgeBase: false,
  memory: true,
  mcp: true,
  multiTenant: true,
  modelManagement: false,
};

/**
 * 将时间值归一化为 ISO 字符串。
 * 兼容三种输入:
 * - number: Unix 秒(Gateway started_at/ended_at 字段,float)
 * - string: ISO 字符串或数字字符串
 * - undefined/null: 回退到当前时间
 */
function toIsoString(v: unknown): string {
  if (v == null) {
    return new Date().toISOString();
  }
  if (typeof v === 'number') {
    // Unix 秒 → ISO 字符串(Gateway 使用秒,JS Date 使用毫秒)
    return new Date(v * 1000).toISOString();
  }
  if (typeof v === 'string') {
    // 数字字符串 → 当作 Unix 秒处理
    const num = Number(v);
    if (!Number.isNaN(num) && /^\d+(\.\d+)?$/.test(v)) {
      return new Date(num * 1000).toISOString();
    }
    // 已是 ISO 字符串或其它可解析格式
    const d = new Date(v);
    return Number.isNaN(d.getTime())
      ? new Date().toISOString()
      : d.toISOString();
  }
  return new Date().toISOString();
}

/**
 * session→run / clarify→run 映射的容量上限(防内存泄漏,超限清理最早条目)。
 */
const MAX_TRACKED_RUNS = 512;

/** Gateway RunStatusEnum 终态(snake_case)。 */
const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'cancelled']);

/**
 * sessionRuns 的租户作用域键(S1 加固):`<backendId>:<sessionId>`。
 * 同一 adapter 实例可能被多个租户共享(Registry 按 harness backendId 缓存),
 * 不带租户前缀会跨租户命中他人 run。
 */
function sessionRunKey(backendId: string, sessionId: string): string {
  return `${backendId}:${sessionId}`;
}

/**
 * Intellect 企业版 Adapter 实现。
 * 封装 intellect-team REST API 调用,baseUrl 形如 'http://localhost:9091'。
 */
export class IntellectEnterpriseAdapter implements IHarnessAdapter {
  readonly backendId: string;
  readonly adapterKind = 'multi-tenant' as const;
  private readonly httpClient: IntellectEnterpriseHttpClient;
  private readonly capabilities: HarnessCapabilities;
  /**
   * sessionId → 最近一次 run 信息(cancelMessage / active-run 恢复用)。
   * S1 加固:键含 BackendContext.backendId(租户作用域)。
   * SEC-CSI-01:值携带 memberId(服务端解析的成员身份);同租户其他成员查询
   * 该 session 时不得返回 runId、不得删除映射、不得代发 stop。
   */
  private readonly sessionRuns = new Map<
    string,
    { runId: string; memberId?: string }
  >();
  /**
   * clarifyId → run 信息(社区版 clarify 提交走 /v1/runs/{run_id}/clarify,需要 run_id)。
   * S1 加固:值携带 ownerBackendId,submitClarify 时校验租户一致才走社区分支。
   */
  private readonly clarifyRuns = new Map<
    string,
    { runId: string; ownerBackendId: string }
  >();

  constructor(backend: HarnessBackend) {
    this.backendId = backend.id;
    const baseUrl = backend.endpoint.replace(/\/$/, '');
    // Constitution Principle VIII: adminToken 字段承载 API_SERVER_KEY(env 注入)
    this.httpClient = new IntellectEnterpriseHttpClient(
      baseUrl,
      backend.adminToken,
    );
    // AdapterRegistry 按 backend.type 路由,enterprise 后端 capabilities 必为 HarnessCapabilities
    this.capabilities = backend.capabilities as HarnessCapabilities;
  }

  /**
   * 方案 2 (P2):清除 tenant 健康度缓存。
   * 由 AdapterRegistry.invalidate() 调用,管理操作后立即重新校验。
   */
  clearTenantCache(): void {
    this.httpClient.clearTenantCache();
  }

  // -----------------------------------------------------------------------
  // Agent methods (US1)
  // -----------------------------------------------------------------------

  async listAgents(ctx: BackendContext): Promise<AgentSummary[]> {
    try {
      const data = await this.httpClient.request<
        { data: unknown[] } | unknown[]
      >('GET', '/v1/models', ctx);
      // intellect-team /v1/models 可能返回 {data:[...]} 或 [...] 兼容两种
      const arr = Array.isArray(data) ? data : (data?.data ?? []);
      return arr.map((m) => this.normalizeAgent(m));
    } catch (err) {
      // Principle VII:后端不可达返回空数组 + console.warn,不抛异常
      if (
        err instanceof IntellectNotFoundError ||
        err instanceof IntellectBackendError
      ) {
        console.warn(
          `[IntellectEnterpriseAdapter] listAgents failed: ${(err as Error).message}`,
        );
        return [];
      }
      throw err;
    }
  }

  async getAgent(ctx: BackendContext, agentId: string): Promise<AgentSummary> {
    const data = await this.httpClient.request<unknown>(
      'GET',
      `/v1/models/${encodeURIComponent(agentId)}`,
      ctx,
    );
    return this.normalizeAgent(data);
  }

  // -----------------------------------------------------------------------
  // Session methods (US2, intellect-team /api/sessions 不嵌套在 agent 下)
  // -----------------------------------------------------------------------

  async createSession(
    ctx: BackendContext,
    _agentId: string,
    title?: string,
    kbIds?: string[],
    promptConfig?: Record<string, unknown>,
    workspace?: string,
  ): Promise<Session> {
    // intellect-team POST /api/sessions, body 可带 title, kb_ids, prompt_config,
    // workspace (workspace-wire: 会话工作目录,网关侧按 gateway.workspace_roots 校验)
    const body: Record<string, unknown> = {};
    if (title) body.title = title;
    if (kbIds?.length) body.kb_ids = kbIds;
    if (promptConfig) body.prompt_config = promptConfig;
    if (workspace) body.workspace = workspace;
    const data = await this.httpClient.request<
      | { id?: string; session_id?: string; title?: string }
      | { session: { id?: string; session_id?: string; title?: string } }
    >('POST', '/api/sessions', ctx, Object.keys(body).length > 0 ? body : {});
    return this.normalizeSession(data, _agentId);
  }

  async listSessions(ctx: BackendContext, agentId: string): Promise<Session[]> {
    const data = await this.httpClient.request<
      { data?: unknown[]; sessions?: unknown[] } | unknown[]
    >('GET', '/api/sessions', ctx);
    // gateway 返回 { sessions: [...] },兼容 { data: [...] } 和 [...] 两种格式
    const arr = Array.isArray(data)
      ? data
      : (data?.sessions ?? data?.data ?? []);
    // 评审加固:列表宽面脱敏联网搜索 Key;详情 getSession 仍保留供设置页回填
    return arr.map((s) =>
      this.normalizeSession(s, agentId, { redactWebSearchSecrets: true }),
    );
  }

  async getSession(
    ctx: BackendContext,
    agentId: string,
    sessionId: string,
  ): Promise<Session> {
    const data = await this.httpClient.request<unknown>(
      'GET',
      `/api/sessions/${encodeURIComponent(sessionId)}`,
      ctx,
    );
    // Gateway GET /api/sessions/{id} 响应格式: { object: "intellect.session", session: {...} }
    // 与 PATCH 响应格式一致,需解包 session 字段后再归一化。
    const session = (data as { session?: unknown })?.session ?? data;
    return this.normalizeSession(session, agentId);
  }

  async deleteSession(
    ctx: BackendContext,
    _agentId: string,
    sessionId: string,
  ): Promise<void> {
    await this.httpClient.request<void>(
      'DELETE',
      `/api/sessions/${encodeURIComponent(sessionId)}`,
      ctx,
    );
  }

  async updateSession(
    ctx: BackendContext,
    agentId: string,
    sessionId: string,
    params: {
      title?: string;
      kbIds?: string[];
      promptConfig?: unknown;
      workspace?: string;
    },
  ): Promise<Session> {
    // T2.10:Gateway PATCH 完整支持 title/end_reason/kb_ids/prompt_config(snake_case);
    // workspace-wire: workspace 可中途修改(网关同款 fail-closed 校验)
    const body: Record<string, unknown> = {};
    if (params.title !== undefined) {
      body.title = params.title;
    }
    if (params.kbIds !== undefined) {
      body.kb_ids = params.kbIds;
    }
    if (params.promptConfig !== undefined) {
      // Blank keys are "leave empty to keep". Non-empty keys stay for
      // Gateway PATCH to store and strip in one transaction.
      body.prompt_config = omitBlankWebSearchApiKeys(params.promptConfig);
    }
    if (params.workspace !== undefined && params.workspace !== '') {
      body.workspace = params.workspace;
    }
    const data = await this.httpClient.request<unknown>(
      'PATCH',
      `/api/sessions/${encodeURIComponent(sessionId)}`,
      ctx,
      body,
    );
    // Gateway PATCH 响应格式: { object: "intellect.session", session: {...} }
    const session = (data as { session?: unknown })?.session ?? data;
    return this.normalizeSession(session, agentId);
  }

  /** T4.2/M3: provider names with a stored secret (metadata only, no keys). */
  async getWebSearchSecretStatus(
    ctx: BackendContext,
    _agentId: string,
    sessionId: string,
  ): Promise<string[]> {
    const data = await this.httpClient.request<{
      items?: Array<{ provider?: unknown }>;
    }>(
      'GET',
      `/api/sessions/${encodeURIComponent(sessionId)}/web-search-secrets`,
      ctx,
    );
    return (data?.items ?? [])
      .map((item) => item?.provider)
      .filter((value): value is string => typeof value === 'string');
  }

  async getSessionMessages(
    ctx: BackendContext,
    _agentId: string,
    sessionId: string,
    options?: { limit?: number; afterSeq?: number },
  ): Promise<unknown[]> {
    const query = new URLSearchParams();
    if (typeof options?.limit === 'number' && options.limit > 0) {
      query.set('limit', String(Math.min(Math.floor(options.limit), 10000)));
    }
    if (typeof options?.afterSeq === 'number' && options.afterSeq >= 0) {
      query.set('after_seq', String(Math.floor(options.afterSeq)));
    }
    const qs = query.toString();
    const path = `/api/sessions/${encodeURIComponent(sessionId)}/messages${qs ? `?${qs}` : ''}`;
    const data = await this.httpClient.request<
      | {
          messages?: unknown[];
          has_more?: boolean;
          next_cursor?: string | null;
        }
      | unknown[]
    >('GET', path, ctx);
    // Gateway 返回 { messages: [...] },兼容裸数组
    return Array.isArray(data) ? data : (data?.messages ?? []);
  }

  // -----------------------------------------------------------------------
  // Active run recovery (F-CSI-02)
  // -----------------------------------------------------------------------

  /**
   * 查询会话当前活跃 run:先用 sendMessage 记录的 session→run 映射,
   * 再向网关 GET /v1/runs/{run_id} 校验是否仍在执行。
   *
   * SEC-CSI-01:
   * - 映射按成员隔离:映射记录的 memberId 与调用方不一致时直接返回 inactive,
   *   不调用网关、不返回 runId、不删除映射(防同租户跨成员探测/DoS);
   * - 网关 404 不返回 runId、不删除映射(非 owner 404 与 run 不存在不可区分,
   *   删除映射会破坏真正 owner 的恢复/停止能力);
   * - 仅 owner 查询到终态时清理映射并回传 runId/status(供前端收尾)。
   */
  async getActiveRun(
    ctx: BackendContext,
    _agentId: string,
    sessionId: string,
  ): Promise<{ active: boolean; runId?: string; status?: string }> {
    const key = sessionRunKey(ctx.backendId, sessionId);
    const entry = this.sessionRuns.get(key);
    if (!entry) return { active: false };
    if (entry.memberId && entry.memberId !== ctx.intellectUserId) {
      return { active: false };
    }
    try {
      const status = await this.getRunStatus(ctx, entry.runId);
      if (TERMINAL_RUN_STATUSES.has(status.status)) {
        if (this.sessionRuns.get(key)?.runId === entry.runId) {
          this.sessionRuns.delete(key);
        }
        return { active: false, runId: entry.runId, status: status.status };
      }
      return { active: true, runId: entry.runId, status: status.status };
    } catch (err) {
      if (err instanceof IntellectNotFoundError) {
        // 不删除映射、不回传 runId(不可区分「非 owner」与「run 已清理」)
        return { active: false, status: 'not_found' };
      }
      throw err;
    }
  }

  /** 查询 run 状态(Gateway GET /v1/runs/{run_id})。 */
  async getRunStatus(
    ctx: BackendContext,
    runId: string,
  ): Promise<{ runId: string; status: string; sessionId?: string }> {
    const data = await this.httpClient.request<{
      run_id?: string;
      status?: string;
      session_id?: string;
    }>('GET', `/v1/runs/${encodeURIComponent(runId)}`, ctx);
    const status =
      typeof data?.status === 'string' ? data.status.toLowerCase() : 'unknown';
    return {
      runId: typeof data?.run_id === 'string' ? data.run_id : runId,
      status,
      ...(typeof data?.session_id === 'string'
        ? { sessionId: data.session_id }
        : {}),
    };
  }

  /**
   * 重连活跃 run 的事件流(GET /v1/runs/{run_id}/events)。
   * 仅订阅当前时刻之后的事件;若增量事件缺失,parser 的 run.completed
   * output 兜底会把最终正文作为 delta 产出。
   */
  async resumeRunEvents(
    ctx: BackendContext,
    runId: string,
    signal?: AbortSignal,
  ): Promise<StreamIterable> {
    const stream = signal
      ? await this.httpClient.requestGetStream(
          `/v1/runs/${encodeURIComponent(runId)}/events`,
          ctx,
          signal,
        )
      : await this.httpClient.requestGetStream(
          `/v1/runs/${encodeURIComponent(runId)}/events`,
          ctx,
        );
    const clarifyRuns = this.clarifyRuns;
    const ownerBackendId = ctx.backendId;
    const inner = parseIntellectEnterpriseRunEventsSSE(stream);
    return (async function* () {
      for await (const chunk of inner) {
        if (chunk.type === 'clarify_request' && chunk.clarifyId) {
          clarifyRuns.set(chunk.clarifyId, { runId, ownerBackendId });
          if (clarifyRuns.size > MAX_TRACKED_RUNS) {
            const oldest = clarifyRuns.keys().next().value;
            if (oldest !== undefined) clarifyRuns.delete(oldest);
          }
        }
        yield chunk;
      }
    })();
  }

  // -----------------------------------------------------------------------
  // Message streaming (v1.3.0: sendMessage via /v1/runs flow)
  // -----------------------------------------------------------------------

  /**
   * 发送消息并返回流式响应(v1.3.0 /v1/runs 主通道)。
   *
   * Constitution Principle VIII v1.3.0 三步流程:
   * 1. POST /v1/runs 创建 run,body {input, session_id, model?, instructions?}
   * 2. 响应 {run_id, status: "started", session_id}(HTTP 202)
   * 3. GET /v1/runs/{run_id}/events 订阅 SSE 流(长连接,终态事件后自动关闭)
   *
   * 与 v1.2.0 legacy 通道(/api/sessions/{id}/chat/stream)的差异:
   * - 事件格式:data: {event:"<name>",...}(无独立 event: 行)
   * - 事件名:message.delta / tool.progress / approval.request / run.completed
   * - 原生支持 approval 事件(legacy 通道不发射 approval 事件)
   *
   * Run ID 管理:
   * - BFF 保存 POST /v1/runs 响应中的 run_id
   * - 前端通过 StreamApprovalRequest.runId 字段获取,提交审批时回传
   * - 不存在 GET /v1/runs?session_id= 查询端点,丢失 run_id 后无法反查
   */
  async sendMessage(
    ctx: BackendContext,
    req: SendMessageRequest,
  ): Promise<StreamIterable> {
    // Step 1: POST /v1/runs 创建 run
    const runResponse = await this.httpClient.request<{
      run_id: string;
      status?: string;
      session_id?: string;
    }>('POST', '/v1/runs', ctx, {
      input: req.content,
      session_id: req.sessionId,
      // model 仅来自 modelId；agentId 是会话/agent 标识符（如占位常量 'chat'），不是模型名。
      // 不传 model 时 Gateway 使用 config.yaml 中配置的默认模型（如 deepseek-chat）。
      ...(req.modelId ? { model: req.modelId } : {}),
      ...(req.attachments ? { attachments: req.attachments } : {}),
      // workspace-wire: 每轮透传工作区（网关按 gateway.workspace_roots 校验）
      ...(req.workspace ? { workspace: req.workspace } : {}),
    });

    const runId = runResponse.run_id;
    if (!runId) {
      throw new IntellectBackendError(
        'POST /v1/runs response missing run_id',
        502,
      );
    }

    // 深链一致性告警:网关可能改发 session_id(如请求的 session 不存在时按其
    // 策略新建并返回新 id)。前端 URL 仍持旧 id,后续 GET /api/sessions/{旧id}
    // 将 404(2026-12-09 生产聊天页事故的旁路风险面)。仅告警不阻断:run 已
    // 创建,流式继续;id 漂移是网关侧行为,BFF 无法单方面修正。
    // 日志注入防护:两个 id 均来自前端请求体(外部可控),JSON.stringify 转义
    // 控制字符 + 截断,防伪造日志行(与网关 auth.rs 的 fingerprint 策略对齐)。
    if (
      req.sessionId &&
      runResponse.session_id &&
      runResponse.session_id !== req.sessionId
    ) {
      const requested = JSON.stringify(req.sessionId.slice(0, 128));
      const returned = JSON.stringify(runResponse.session_id.slice(0, 128));
      console.warn(
        `[IntellectEnterpriseAdapter] sendMessage: gateway reassigned session_id ` +
          `(requested=${requested}, returned=${returned}, ` +
          `backend=${JSON.stringify(ctx.backendId)}); ` +
          `client deep-links to the requested id will 404`,
      );
    }

    // 记录 session → 最近 run(cancelMessage / active-run 恢复用),
    // 租户作用域 + 成员归属 + 容量上限防泄漏(SEC-CSI-01)
    if (req.sessionId) {
      this.sessionRuns.set(sessionRunKey(ctx.backendId, req.sessionId), {
        runId,
        memberId: ctx.intellectUserId,
      });
      if (this.sessionRuns.size > MAX_TRACKED_RUNS) {
        const oldest = this.sessionRuns.keys().next().value;
        if (oldest !== undefined) this.sessionRuns.delete(oldest);
      }
    }

    // Step 2: GET /v1/runs/{run_id}/events 订阅 SSE 流
    const eventsPath = `/v1/runs/${encodeURIComponent(runId)}/events`;
    const stream = await this.httpClient.requestGetStream(eventsPath, ctx);

    // Step 3: 用 /v1/runs events 解析器解析。
    // 外层包装拦截 clarify_request:记录 clarifyId → runId(含归属租户),
    // submitClarify 据此选择社区版(/v1/runs/{run_id}/clarify)或企业版提交路径。
    const clarifyRuns = this.clarifyRuns;
    const ownerBackendId = ctx.backendId;
    const inner = parseIntellectEnterpriseRunEventsSSE(stream);
    const runStartedSessionId = req.sessionId || runResponse.session_id;
    return (async function* () {
      // v1.5.0: 先产出 run_started(含 runId),前端据此持久化用于刷新/重挂恢复。
      // 不依赖网关 run.started SSE 事件:本地广播路径订阅前的 run.started 会丢失。
      yield {
        type: 'run_started',
        runId,
        ...(runStartedSessionId ? { sessionId: runStartedSessionId } : {}),
      } as const;
      for await (const chunk of inner) {
        if (chunk.type === 'clarify_request' && chunk.clarifyId) {
          clarifyRuns.set(chunk.clarifyId, { runId, ownerBackendId });
          if (clarifyRuns.size > MAX_TRACKED_RUNS) {
            const oldest = clarifyRuns.keys().next().value;
            if (oldest !== undefined) clarifyRuns.delete(oldest);
          }
        }
        yield chunk;
      }
    })();
  }

  async cancelMessage(ctx: BackendContext, sessionId: string): Promise<void> {
    // 停止生成:社区版与企业版均提供 POST /v1/runs/{run_id}/stop
    // (社区版实证:community adapter.py:4674;仅断开客户端 SSE 时网关侧 run 会继续跑完)
    const key = sessionRunKey(ctx.backendId, sessionId);
    const entry = this.sessionRuns.get(key);
    if (!entry) {
      // 无映射:常见于 BFF 重启丢内存态、registry 未就绪的每请求 adapter 兜底路径,
      // 或其他租户上下文的会话(租户隔离,评审 S1)。回退为仅断开客户端流。
      console.warn(
        `[IntellectEnterpriseAdapter] cancelMessage: no run tracked for ${key} (client abort only)`,
      );
      return;
    }
    // SEC-CSI-01:跨成员不得代发 stop(也不删除映射)
    if (entry.memberId && entry.memberId !== ctx.intellectUserId) {
      console.warn(
        `[IntellectEnterpriseAdapter] cancelMessage: actor mismatch for ${key} (ignored)`,
      );
      return;
    }
    const { runId } = entry;
    try {
      await this.httpClient.request<unknown>(
        'POST',
        `/v1/runs/${encodeURIComponent(runId)}/stop`,
        ctx,
        {},
      );
      // 网关接受 stop 后才清理映射(409 已停止/404 已结束时同样视为终态)
      if (this.sessionRuns.get(key)?.runId === runId) {
        this.sessionRuns.delete(key);
      }
    } catch (err) {
      const status =
        err instanceof IntellectNotFoundError
          ? 404
          : (err as { status?: number })?.status;
      if (status === 404 || status === 409) {
        if (this.sessionRuns.get(key)?.runId === runId) {
          this.sessionRuns.delete(key);
        }
        return;
      }
      // 其他错误(5xx/网络):保留映射,允许用户重试停止/恢复
      console.warn(
        `[IntellectEnterpriseAdapter] cancelMessage stop run ${runId} failed: ${(err as Error).message}`,
      );
    }
  }

  // -----------------------------------------------------------------------
  // Approval (v1.3.0 新增,Constitution Principle VIII)
  // -----------------------------------------------------------------------

  /**
   * 提交工具审批(v1.3.0 新增)。
   *
   * Constitution Principle VIII v1.3.0:
   * - 调用 intellect-team POST /v1/runs/{run_id}/approval 端点
   * - 请求体:{choice: "once"|"session"|"always"|"deny", all?, resolve_all?}
   * - 响应体:{object: "intellect.run.approval_response", run_id, choice, resolved}
   * - 错误码:400 invalid_approval_choice / 404 run_not_found / 409 approval_not_active / 409 approval_not_pending
   *
   * @param ctx 租户上下文
   * @param runId Run ID(从 StreamApprovalRequest.runId 获取)
   * @param choice 审批选项
   */
  async submitApproval(
    ctx: BackendContext,
    runId: string,
    choice: 'once' | 'session' | 'always' | 'deny',
  ): Promise<{
    runId: string;
    choice: 'once' | 'session' | 'always' | 'deny';
    resolved: number;
  }> {
    const path = `/v1/runs/${encodeURIComponent(runId)}/approval`;
    const data = await this.httpClient.request<{
      run_id?: string;
      choice?: string;
      resolved?: number;
    }>('POST', path, ctx, { choice });

    // 校验响应
    const respChoice = data.choice;
    if (
      respChoice !== 'once' &&
      respChoice !== 'session' &&
      respChoice !== 'always' &&
      respChoice !== 'deny'
    ) {
      throw new IntellectBackendError(
        `POST ${path} invalid choice in response: ${String(respChoice)}`,
        502,
      );
    }

    return {
      runId: typeof data.run_id === 'string' ? data.run_id : runId,
      choice: respChoice,
      resolved: typeof data.resolved === 'number' ? data.resolved : 0,
    };
  }

  // -----------------------------------------------------------------------
  // Clarify (v1.4.0 新增,Gateway set_clarify_fn 注入的 clarify 工具回调)
  // -----------------------------------------------------------------------

  /**
   * 提交 clarify 答案(v1.4.0 新增)。
   *
   * Gateway `set_clarify_fn` 注入的 clarify 工具回调:
   * - 调用 intellect-team `POST /v1/chat/completions/{session_id}/clarify` 端点
   * - 请求体:`{clarify_id, answer}`
   * - 响应体:`{status: "ok"}` / 400 缺字段 / 403 session 归属错 / 404 无活跃 clarify
   *
   * 注:此端点走 /v1/chat/completions 路径提交答案(与 sendMessage 的 /v1/runs 主通道不同)。
   * clarify_fn 必须在 /v1/runs handler 注入,BFF 才能通过 /v1/runs/{run_id}/events 收到 clarify 事件;
   * 提交答案端点 /v1/chat/completions/{session_id}/clarify 是独立的 REST 端点,与 clarify_fn 注入位置无关。
   * BFF 走 Adapter 抽象,前端不感知路径差异。
   *
   * @param ctx 租户上下文
   * @param sessionId Session ID(从 StreamClarifyRequest.sessionId 获取)
   * @param clarifyId clarify ID(从 StreamClarifyRequest.clarifyId 获取)
   * @param answer 用户输入的答案文本
   */
  async submitClarify(
    ctx: BackendContext,
    sessionId: string,
    clarifyId: string,
    answer: string,
  ): Promise<{ status: string }> {
    // 双网关路径自适应:
    // - 社区版 api_server:POST /v1/runs/{run_id}/clarify,body {response, clarify_id?}
    //   (community adapter.py:4444,clarifyId→runId 由 sendMessage 流拦截记录)
    // - 企业版网关:POST /v1/chat/completions/{session_id}/clarify,body {clarify_id, answer}
    // S1/S2 加固:仅当 clarify 归属当前租户上下文(backendId 一致)才走社区分支;
    // 不匹配时视为未记录(不删除条目、不泄露存在性),落入企业版路径由网关校验归属。
    const tracked = this.clarifyRuns.get(clarifyId);
    if (tracked && tracked.ownerBackendId === ctx.backendId) {
      this.clarifyRuns.delete(clarifyId);
      const communityPath = `/v1/runs/${encodeURIComponent(tracked.runId)}/clarify`;
      const data = await this.httpClient.request<{ status?: string }>(
        'POST',
        communityPath,
        ctx,
        { response: answer, clarify_id: clarifyId },
      );
      if (data.status === undefined) {
        return { status: 'ok' };
      }
      if (typeof data.status !== 'string') {
        throw new IntellectBackendError(
          `submitClarify ${communityPath}: upstream returned non-string status: ${JSON.stringify(data.status)}`,
          502,
        );
      }
      return { status: data.status };
    }

    const path = `/v1/chat/completions/${encodeURIComponent(sessionId)}/clarify`;
    const data = await this.httpClient.request<{ status?: string }>(
      'POST',
      path,
      ctx,
      { clarify_id: clarifyId, answer },
    );
    // Gateway 正常响应 {status: "ok"}。仅当 status 字段缺失时兜底为 "ok"
    // (兼容上游省略字段的合法情况);若 status 为非 string 类型则视为异常,抛出错误。
    if (data.status === undefined) {
      return { status: 'ok' };
    }
    if (typeof data.status !== 'string') {
      throw new IntellectBackendError(
        `submitClarify ${path}: upstream returned non-string status: ${JSON.stringify(data.status)}`,
        502,
      );
    }
    return { status: data.status };
  }

  // -----------------------------------------------------------------------
  // Health & discovery (US1)
  // -----------------------------------------------------------------------

  async healthCheck(): Promise<boolean> {
    try {
      await this.httpClient.request('GET', '/health', {
        backendId: '',
        userId: '',
      });
      return true;
    } catch {
      // Principle VII:不抛异常,返回 false
      return false;
    }
  }

  async discoverCapabilities(): Promise<HarnessCapabilities> {
    try {
      const data = await this.httpClient.request<Partial<HarnessCapabilities>>(
        'GET',
        '/v1/capabilities',
        { backendId: '', userId: '' },
      );
      // 合并默认能力(确保所有字段存在)
      return { ...DEFAULT_ENTERPRISE_CAPABILITIES, ...data };
    } catch (err) {
      if (
        err instanceof IntellectNotFoundError ||
        err instanceof IntellectBackendError
      ) {
        // research.md R4:端点不存在降级返回默认能力
        console.warn(
          `[IntellectEnterpriseAdapter] discoverCapabilities fallback to defaults: ${(err as Error).message}`,
        );
        return { ...DEFAULT_ENTERPRISE_CAPABILITIES };
      }
      throw err;
    }
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  /**
   * 归一化 intellect-team /v1/models 响应为 AgentSummary。
   * 兼容 {id,name,description} 和 {id,object,owned_by} 两种格式。
   */
  private normalizeAgent(raw: unknown): AgentSummary {
    const m = raw as Record<string, unknown>;
    return {
      id: String(m.id ?? ''),
      name: String(m.name ?? m.id ?? ''),
      description: m.description ? String(m.description) : undefined,
    };
  }

  /**
   * 归一化 intellect-team /api/sessions 响应为 Session。
   *
   * 兼容三种上游响应格式:
   * 1. POST /api/sessions 响应(Rust + Python 对齐后):
   *    { session_id: "xxx", title?: "..." }
   * 2. GET /api/sessions/{id} 响应(Rust + Python 对齐后):
   *    { session: { id: "xxx", title?: "...", started_at?, ... } }
   * 3. GET /api/sessions 列表项(扁平结构):
   *    { id: "xxx", title?: "...", started_at?, ... }
   *
   * 时间字段:Gateway 使用 started_at/ended_at(Unix 秒,float),
   * 兼容 created_at/updated_at(ISO 字符串)与 createdAt/updatedAt(camelCase)。
   */
  private normalizeSession(
    raw: unknown,
    agentId: string,
    opts?: { redactWebSearchSecrets?: boolean },
  ): Session {
    const s = raw as Record<string, unknown>;
    // X-T1: 兼容 {session: {...}} 嵌套格式(GET /{id} 响应)
    const sessionObj = (
      s.session && typeof s.session === 'object' ? s.session : s
    ) as Record<string, unknown>;
    const id = String(
      sessionObj.id ?? // GET 列表项 / GET /{id} 嵌套对象
        s.session_id ?? // POST 响应(顶层 session_id)
        sessionObj.session_id ?? // POST 响应(若包裹在 session 内)
        '',
    );
    const startedAt =
      sessionObj.started_at ?? sessionObj.created_at ?? sessionObj.createdAt;
    const endedAt =
      sessionObj.ended_at ??
      sessionObj.updated_at ??
      sessionObj.updatedAt ??
      startedAt;
    // T4.1a:prompt_config/kb_ids 经 metadata 透传(Constitution Layer 3),供
    // external-info 聚合与设置页回填;不纳入统一 Session schema 顶栏。
    const metadata: Record<string, unknown> = {};
    let promptConfig = sessionObj.prompt_config ?? sessionObj.promptConfig;
    if (promptConfig !== undefined && opts?.redactWebSearchSecrets) {
      promptConfig = redactWebSearchSecretsFromPromptConfig(promptConfig);
    }
    if (promptConfig !== undefined) {
      metadata.prompt_config = promptConfig;
    }
    const configuredProviders =
      sessionObj.web_search_configured_providers ??
      sessionObj.webSearchConfiguredProviders;
    if (Array.isArray(configuredProviders)) {
      metadata.web_search_configured_providers = configuredProviders.filter(
        (value): value is string => typeof value === 'string',
      );
    }
    const kbIds = sessionObj.kb_ids ?? sessionObj.kbIds;
    if (kbIds !== undefined) {
      metadata.kb_ids = kbIds;
    }
    // workspace-wire: 会话工作区回显（网关 GET/PATCH 响应携带）
    const workspace = sessionObj.workspace;
    if (typeof workspace === 'string' && workspace) {
      metadata.workspace = workspace;
    }
    return {
      id,
      agentId,
      title: sessionObj.title
        ? String(sessionObj.title)
        : (sessionObj.name as string | undefined),
      createdAt: toIsoString(startedAt),
      updatedAt: toIsoString(endedAt),
      ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
    };
  }
}
