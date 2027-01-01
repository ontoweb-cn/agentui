/**
 * chat-stream/runner — Gateway SSE 消费引擎(模块级,F-CSI-02)。
 *
 * 从 `useSendAgentMessageWithSse` 迁移出的 fetch/SSE reader 循环:
 * 不绑定组件生命周期,卸载后继续消费并把增量写入模块级 store;
 * 组件重挂后通过 `useGatewayStreamState` 读回同一份状态。
 *
 * 另提供刷新恢复:`recoverGatewayRun`(runId/active-run 探测)与
 * `resumeGatewayStream`(GET /runs/:runId/events 重连),对应 BFF 新增路由。
 */
import { Authorization } from '@/constants/authorization';
import {
  createDispatcherState,
  dispatchSseFrame,
  type SseEventHandlers,
} from '@/hooks/logic-hooks/sse-event-dispatcher';
import { ResponseType } from '@/interfaces/database/base';
import {
  IReference,
  PendingApproval,
  PendingClarify,
  TokenUsage,
  ToolCallRecord,
} from '@/interfaces/database/chat';
import { GATEWAY_CHAT_AGENT_ID } from '@/services/gateway-chat-service';
import api from '@/utils/api';
import { getAuthorization } from '@/utils/authorization-util';
import { EventSourceParserStream } from 'eventsource-parser/stream';
import { omit } from 'lodash';
import { toast } from 'sonner';
import {
  abortGatewayStream,
  beginGatewayStreamController,
  clearActiveRunId,
  endGatewayStreamController,
  getGatewayStreamController,
  getGatewayStreamState,
  loadActiveRunId,
  resetGatewayStreamState,
  saveActiveRunId,
  updateGatewayStreamState,
  type GatewayStreamState,
} from './store';

const TERMINAL_RUN_STATUSES = new Set(['completed', 'failed', 'cancelled']);
const MAX_PREVIEW_LENGTH = 2000;

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: unknown }).name;
  return name === 'AbortError';
}

function now(): number {
  return Date.now();
}

interface StreamFlags {
  errored: boolean;
  aborted: boolean;
}

type StreamPatch = (
  updater: (s: GatewayStreamState) => GatewayStreamState,
) => void;

function createStreamHandlers(
  sessionId: string,
  controller: AbortController,
  flags: StreamFlags,
): SseEventHandlers {
  const patch: StreamPatch = (updater) => {
    // 已被新流取代/手动停止:旧 reader 的事件不再写入
    if (getGatewayStreamController(sessionId) !== controller) return;
    updateGatewayStreamState(sessionId, (state) => {
      const next = updater(state);
      return next === state ? state : { ...next, updatedAt: now() };
    });
  };

  return {
    onRunStarted: (data) => {
      // QA-CSI-03: 被新流取代的旧流晚到 run_started 不得覆盖新流的 active runId
      if (getGatewayStreamController(sessionId) !== controller) return;
      patch((state) => ({ ...state, runId: data.runId }));
      if (data.runId) saveActiveRunId(sessionId, data.runId);
    },
    onDelta: (content, metadata) => {
      patch((state) => ({
        ...state,
        answer: state.answer + content,
        ...(metadata?.reference
          ? { reference: metadata.reference as IReference }
          : {}),
      }));
    },
    onReasoning: (content) => {
      patch((state) => ({
        ...state,
        reasoning: state.reasoning + content,
        liveReasoning: state.liveReasoning + content,
      }));
    },
    onToolStart: (data) => {
      const record: ToolCallRecord = {
        toolCallId: data.toolCallId,
        toolName: data.toolName,
        args: data.args,
        status: 'running',
        startedAt: now(),
      };
      patch((state) => ({
        ...state,
        // 工具调用开始:重置 liveReasoning,避免跨工具污染(保留 reasoning 累积)
        liveReasoning: '',
        toolCalls: [...state.toolCalls, record],
      }));
    },
    onToolComplete: (data) => {
      patch((state) => {
        const existing = state.toolCalls.find(
          (tc) => tc.toolCallId === data.toolCallId,
        );
        if (!existing) {
          // 兼容乱序:tool_start 未到达时补建 record
          return {
            ...state,
            liveReasoning: '',
            toolCalls: [
              ...state.toolCalls,
              {
                toolCallId: data.toolCallId,
                toolName: '(unknown)',
                result: data.result,
                status: 'completed' as const,
                startedAt: now(),
                durationMs: 0,
              },
            ],
          };
        }
        return {
          ...state,
          liveReasoning: '',
          toolCalls: state.toolCalls.map((tc) =>
            tc.toolCallId === data.toolCallId
              ? {
                  ...tc,
                  result: data.result,
                  status: 'completed' as const,
                  durationMs: now() - tc.startedAt,
                }
              : tc,
          ),
        };
      });
    },
    onToolProgress: (data) => {
      if (!data.toolCallId) {
        console.warn(
          '[gateway-stream] tool_progress 缺少 toolCallId,跳过更新',
          { toolName: data.toolName },
        );
        return;
      }
      patch((state) => {
        const matched = state.toolCalls.some(
          (tc) => tc.toolCallId === data.toolCallId,
        );
        if (!matched) {
          return {
            ...state,
            toolCalls: [
              ...state.toolCalls,
              {
                toolCallId: data.toolCallId!,
                toolName: data.toolName,
                preview: data.content.slice(-MAX_PREVIEW_LENGTH),
                status: 'running' as const,
                startedAt: now(),
              },
            ],
          };
        }
        return {
          ...state,
          toolCalls: state.toolCalls.map((tc) =>
            tc.toolCallId === data.toolCallId
              ? {
                  ...tc,
                  preview: ((tc.preview ?? '') + data.content).slice(
                    -MAX_PREVIEW_LENGTH,
                  ),
                }
              : tc,
          ),
        };
      });
    },
    onUsage: (usage: TokenUsage) => {
      patch((state) => ({ ...state, usage }));
    },
    onError: (message, toolCallId, errorDetails) => {
      flags.errored = true;
      const offline =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      patch((state) => ({
        ...state,
        error: message,
        errorDetails,
        ...(toolCallId
          ? {
              toolCalls: state.toolCalls.map((tc) =>
                tc.toolCallId === toolCallId
                  ? { ...tc, status: 'failed' as const }
                  : tc,
              ),
            }
          : {}),
        // P2:离线时不写入错误到正文,由 OfflineBanner 统一处理
        ...(offline ? {} : { answer: `**ERROR**: ${message}` }),
      }));
    },
    onDone: () => {
      patch((state) => ({
        ...state,
        pendingApproval: null,
        pendingClarify: null,
      }));
    },
    onApprovalRequest: (data) => {
      const pending: PendingApproval = {
        toolName: data.toolName,
        arguments: data.arguments,
        choices: data.choices,
        runId: data.runId,
        status: 'pending',
      };
      patch((state) => ({ ...state, pendingApproval: pending }));
    },
    onApprovalResponded: (data) => {
      if (data.choice === null) {
        console.warn(
          '[gateway-stream] onApprovalResponded: received null choice (invalid data), skip update',
        );
        return;
      }
      patch((state) => {
        const pending = state.pendingApproval;
        if (
          pending &&
          pending.status === 'pending' &&
          pending.runId === data.runId
        ) {
          return {
            ...state,
            pendingApproval: {
              ...pending,
              status: 'submitted',
              submittedChoice: data.choice!,
              submittedAt: now(),
            },
          };
        }
        return state;
      });
    },
    onClarifyRequest: (data) => {
      const pending: PendingClarify = {
        question: data.question,
        choices: data.choices,
        clarifyId: data.clarifyId,
        sessionId: data.sessionId,
        status: 'pending',
      };
      patch((state) => ({ ...state, pendingClarify: pending }));
    },
  };
}

function finalizeStream(
  sessionId: string,
  controller: AbortController,
  flags: StreamFlags,
): void {
  // 已被新流取代或已手动 abort(abortGatewayStream 已置 stopped)→ 不覆盖状态
  if (getGatewayStreamController(sessionId) !== controller) return;
  endGatewayStreamController(sessionId, controller);
  const state = getGatewayStreamState(sessionId);
  if (state.status === 'streaming') {
    updateGatewayStreamState(sessionId, (prev) => ({
      ...prev,
      status: flags.errored ? 'error' : flags.aborted ? 'stopped' : 'completed',
      updatedAt: now(),
      finishedAt: now(),
    }));
  }
  clearActiveRunId(sessionId);
}

async function consumeSseBody(
  body: ReadableStream<Uint8Array<ArrayBuffer>>,
  handlers: SseEventHandlers,
  flags: StreamFlags,
): Promise<void> {
  const reader = body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .getReader();
  const dispatcherState = createDispatcherState();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (!chunk) break;
      const { done, value } = chunk;
      if (done) break;
      const shouldTerminate = dispatchSseFrame(
        value?.data ?? '',
        handlers,
        dispatcherState,
      );
      if (shouldTerminate) break;
    }
  } catch (error) {
    if (isAbortError(error)) {
      flags.aborted = true;
      return;
    }
    throw error;
  }
}

export interface GatewayStreamRequest {
  url: string;
  body: Record<string, unknown> & {
    session_id?: string;
    conversation_id?: string;
    agent_id?: string;
    agentId?: string;
    chatBoxId?: string;
  };
  sessionId: string;
  /** 兼容旧签名:调用方传入的 AbortController(显式 stop 时由 store abort) */
  controller?: AbortController;
}

/** 从非 2xx / JSON 错误体中提取用户可读错误信息(不泄露内部细节)。 */
function extractErrorMessage(data: unknown, status: number): string {
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    for (const key of ['message', 'detail', 'error']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
      if (
        value &&
        typeof value === 'object' &&
        typeof (value as { message?: unknown }).message === 'string'
      ) {
        const nested = (value as { message: string }).message.trim();
        if (nested) return nested;
      }
    }
  }
  return `Request failed (${status})`;
}

/** 校验 runId 可用于 URL 路径拼接(SEC-CSI-05,防 sessionStorage 篡改路径)。 */
const SAFE_RUN_ID_PATTERN = /^[A-Za-z0-9_.:-]{1,128}$/;

function markStreamError(
  sessionId: string,
  controller: AbortController,
  message: string,
  data?: unknown,
): void {
  if (getGatewayStreamController(sessionId) !== controller) return;
  const offline =
    typeof navigator !== 'undefined' && navigator.onLine === false;
  updateGatewayStreamState(sessionId, (state) => ({
    ...state,
    status: 'error',
    error: message,
    ...(data !== undefined ? { errorDetails: data } : {}),
    ...(offline ? {} : { answer: `**ERROR**: ${message}` }),
    finishedAt: now(),
    updatedAt: now(),
  }));
  if (!offline) {
    try {
      toast.error(message);
    } catch {
      // toast 在非浏览器测试环境不可用时忽略
    }
  }
}

/** 发起一次 Gateway SSE 消息发送(模块级,组件卸载不影响 reader)。 */
export async function runGatewayStream({
  url,
  body,
  sessionId,
  controller,
}: GatewayStreamRequest): Promise<
  { response: Response; data: ResponseType | null } | undefined
> {
  if (!sessionId) return undefined;
  const activeController = beginGatewayStreamController(sessionId);
  const flags: StreamFlags = { errored: false, aborted: false };
  const agentId =
    (typeof body.agent_id === 'string' && body.agent_id) ||
    (typeof body.agentId === 'string' && body.agentId) ||
    '';
  resetGatewayStreamState(sessionId, { status: 'streaming', agentId });
  const handlers = createStreamHandlers(sessionId, activeController, flags);
  // 若调用方传入外部 controller,把它与内部 controller 联动(仅用于显式 abort;
  // 组件卸载不会 abort 外部 controller,因此流可继续)。
  if (controller && controller !== activeController) {
    if (controller.signal.aborted) activeController.abort();
    else {
      controller.signal.addEventListener(
        'abort',
        () => activeController.abort(),
        { once: true },
      );
    }
  }

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        [Authorization]: getAuthorization(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(omit(body, 'chatBoxId')),
      signal: activeController.signal,
    });
    // QA-CSI-04: 非 2xx(401/500/502 等)按错误处理并提示用户,不进入 SSE 解析
    // (否则 JSON 错误体无 SSE 帧 → 误置 completed 空态)。
    if (!response.ok) {
      let errorData: ResponseType | null = null;
      try {
        errorData = (await response.json()) as ResponseType;
      } catch {
        errorData = null;
      }
      const message = extractErrorMessage(errorData, response.status);
      flags.errored = true;
      markStreamError(sessionId, activeController, message, errorData);
      finalizeStream(sessionId, activeController, flags);
      return { data: errorData, response };
    }
    // 2xx JSON 错误信封(极少数代理场景):不当作 SSE 等待
    const contentType =
      typeof response.headers?.get === 'function'
        ? (response.headers.get('content-type') ?? '')
        : '';
    if (contentType.includes('application/json')) {
      const jsonData = (await response.json().catch(() => null)) as
        | (ResponseType & { code?: number })
        | null;
      const message = extractErrorMessage(jsonData, response.status);
      flags.errored = true;
      markStreamError(sessionId, activeController, message, jsonData);
      finalizeStream(sessionId, activeController, flags);
      return { data: jsonData, response };
    }
    // 正常 SSE:不再 clone().json()(那会复制并缓冲整条流,长输出/并发会话放大内存)
    if (!response.body) {
      finalizeStream(sessionId, activeController, flags);
      return { data: null, response };
    }
    await consumeSseBody(response.body, handlers, flags);
    finalizeStream(sessionId, activeController, flags);
    return { data: null, response };
  } catch (err) {
    const aborted = isAbortError(err);
    flags.aborted = aborted;
    flags.errored = !aborted;
    if (!aborted) {
      const message = err instanceof Error ? err.message : String(err);
      markStreamError(sessionId, activeController, message);
    }
    finalizeStream(sessionId, activeController, flags);
    return undefined;
  }
}

/** 重连活跃 run 的事件流(GET /api/bff/agents/:agentId/runs/:runId/events)。 */
export async function resumeGatewayStream({
  sessionId,
  runId,
  agentId = GATEWAY_CHAT_AGENT_ID,
}: {
  sessionId: string;
  runId: string;
  agentId?: string;
}): Promise<boolean> {
  if (!sessionId || !runId || !SAFE_RUN_ID_PATTERN.test(runId)) return false;
  const current = getGatewayStreamState(sessionId);
  if (current.status === 'streaming') return true;
  const activeController = beginGatewayStreamController(sessionId);
  const flags: StreamFlags = { errored: false, aborted: false };
  resetGatewayStreamState(sessionId, {
    status: 'streaming',
    runId,
    agentId,
  });
  saveActiveRunId(sessionId, runId);
  const handlers = createStreamHandlers(sessionId, activeController, flags);
  try {
    const response = await fetch(api.agentRunEvents(agentId, runId), {
      method: 'GET',
      headers: { [Authorization]: getAuthorization() },
      signal: activeController.signal,
    });
    if (!response.ok || !response.body) {
      const owned = getGatewayStreamController(sessionId) === activeController;
      endGatewayStreamController(sessionId, activeController);
      if (owned) {
        if (loadActiveRunId(sessionId) === runId) clearActiveRunId(sessionId);
        // 恢复失败(404 run 已过期/不可访问):回到 idle,由历史兜底展示
        resetGatewayStreamState(sessionId);
      }
      return false;
    }
    await consumeSseBody(response.body, handlers, flags);
    finalizeStream(sessionId, activeController, flags);
    return true;
  } catch (err) {
    const aborted = isAbortError(err);
    flags.aborted = aborted;
    flags.errored = !aborted;
    if (aborted) {
      finalizeStream(sessionId, activeController, flags);
      return false;
    }
    const owned = getGatewayStreamController(sessionId) === activeController;
    endGatewayStreamController(sessionId, activeController);
    if (owned) {
      if (loadActiveRunId(sessionId) === runId) clearActiveRunId(sessionId);
      resetGatewayStreamState(sessionId);
    }
    return false;
  }
}

async function fetchJson(
  url: string,
): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const response = await fetch(url, {
    method: 'GET',
    headers: { [Authorization]: getAuthorization() },
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // 非 JSON 响应:保持 null
  }
  return { status: response.status, data };
}

/**
 * 刷新/重新挂载后恢复活跃 run:
 * 1) 优先用 sessionStorage 里保存的 runId(不依赖 BFF 内存映射,可跨 BFF 重启);
 * 2) 没有时回退 GET /sessions/:id/active-run(BFF session→run 映射);
 * 3) 查询 run 状态:非终态 → resumeGatewayStream 重连事件流;
 *    终态 → 清理并返回(completed 由历史展示;failed 提示可重试)。
 */
export async function recoverGatewayRun(
  sessionId: string,
  agentId: string = GATEWAY_CHAT_AGENT_ID,
  options?: { onTerminal?: () => void },
): Promise<boolean> {
  if (!sessionId) return false;
  const current = getGatewayStreamState(sessionId);
  if (current.status === 'streaming') return true;

  let runId = loadActiveRunId(sessionId);
  if (runId && !SAFE_RUN_ID_PATTERN.test(runId)) {
    clearActiveRunId(sessionId);
    runId = null;
  }
  if (!runId) {
    try {
      const { status, data } = await fetchJson(
        api.agentSessionActiveRun(agentId, sessionId),
      );
      if (status === 200 && data) {
        if (typeof data.runId === 'string' && data.runId) {
          runId = data.runId;
        }
        // QA-CSI-02: active=false 但带 status(终态 completed/failed/cancelled
        // 或 not_found)表示本会话有已结束的 run;即使历史快照滞后也要重拉。
        if (
          data.active === false &&
          typeof data.status === 'string' &&
          data.status
        ) {
          options?.onTerminal?.();
          return false;
        }
      }
    } catch {
      // 查询失败:按无活跃 run 处理
    }
  }
  if (!runId) return false;
  if (!SAFE_RUN_ID_PATTERN.test(runId)) return false;
  // 等待期间已有新流启动:让新流接管,不覆盖
  if (getGatewayStreamState(sessionId).status === 'streaming') return true;

  try {
    const { status, data } = await fetchJson(
      api.agentRunStatus(agentId, runId),
    );
    // 状态查询期间用户可能已发送新消息(新流):不干扰新流
    if (getGatewayStreamState(sessionId).status === 'streaming') return true;
    if (status === 404 || status >= 400) {
      if (loadActiveRunId(sessionId) === runId) clearActiveRunId(sessionId);
      // run 已被网关清理(过期/不可访问):通知上层重拉历史兜底
      options?.onTerminal?.();
      return false;
    }
    const runStatus =
      typeof data?.status === 'string' ? data.status.toLowerCase() : '';
    if (TERMINAL_RUN_STATUSES.has(runStatus)) {
      if (loadActiveRunId(sessionId) === runId) clearActiveRunId(sessionId);
      if (runStatus === 'failed') {
        if (getGatewayStreamState(sessionId).status !== 'streaming') {
          updateGatewayStreamState(sessionId, (state) => ({
            ...state,
            status: 'error',
            error: 'Run failed',
            answer: '**ERROR**: Run failed',
            finishedAt: now(),
            updatedAt: now(),
          }));
        }
      }
      // P1 评审修复:终态(completed/cancelled/failed)不进入 streaming 状态,
      // done 不会发生 false→true 过渡,由 onTerminal 显式触发上层重拉历史,
      // 避免刷新时挂载竞态留下的半截历史永不更新。
      options?.onTerminal?.();
      return false;
    }
    const resumed = await resumeGatewayStream({ sessionId, runId, agentId });
    // QA-CSI-02: 重连失败(404/断开/异常)同样需要重拉历史兜底
    if (!resumed) options?.onTerminal?.();
    return resumed;
  } catch {
    options?.onTerminal?.();
    return false;
  }
}

export { abortGatewayStream };
