import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { getAuthSession } from '../middleware/auth-session';
import {
  proxy as proxyToUpstream,
  type ProxyRequest,
} from '../services/intellect-rag-client';
import { resolveKbToken } from '../services/kb-token-provider';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import { resolveRagBackendId } from '../services/rag-plugin-backend';
import {
  IDP_SESSION_COOKIE,
  resolveUidAssertion,
} from '../services/uid-assertion-exchange';
import type { BackendStore, HarnessStore } from '../types';
import {
  getModelMgmtServiceTokenMode,
  isImtCanvasAgentsEnabled,
} from '../utils/feature-flags';
import { isBffKbFacadeEnabled, isKbPlatformPath } from '../utils/kb-facade';
import { streamResponse } from '../utils/response';

interface ProxyVariables {
  backendStore: BackendStore;
  harnessStore: HarnessStore;
}

// 模型管理路径:providers 目录与实例 CRUD、models 列表与默认模型。
// 不含 users/me/models(身份绑定语义,"当前用户的租户信息"不适用服务视角)。
// 消费方:上游 401 的诚实透传(P1-a)与后续服务令牌强制/写门控(P1-b),
// 见 docs/model-provider-empty-models-fix-design.md §4。
export const MODEL_MANAGEMENT_PATH_RE = /^(providers|models)(\/|$)/;

// ---------------------------------------------------------------------------
// BFF 透明反向代理路由 (Multi-Harness P0-前置, Constitution Principle I)
// ---------------------------------------------------------------------------
// catch-all /proxy/v1/* → Intellect RAG /api/v1/*
// 挂载点:index.ts app.route('/api/bff', proxyRoutes)
// 完整路径:/api/bff/proxy/v1/{path} → intellect-rag /api/v1/{path}
//
// 透传规则:
// - method/headers(含 Authorization)/body/query 全透传
// - 不重复注入 admin token(避免双重鉴权)
// - SSE 响应(text/event-stream)直接用上游 ReadableStream,不缓冲
// - 未授权请求返回 401,不进入 proxy 逻辑(authMiddleware 在 index.ts 已挂载到 /api/*)
//
// 日志:每条请求记录 method/path/status/耗时(SC-003)

export const proxyRoutes = new Hono<{ Variables: ProxyVariables }>();

/**
 * 4.4.28：文档预览路径标识（GET /documents/{id}/preview）。
 * 预览响应统一加 CSP sandbox + attachment，阻断存储型 XSS 的同源脚本执行。
 */
const DOCUMENT_PREVIEW_PATH_RE = /^documents\/[^/]+\/preview$/;

export function isDocumentPreviewPath(relativePath: string): boolean {
  // 上游 rag-go 对 path 做 Trim("/")，/preview/ 与 /preview 同义——归一后再匹配，
  // 否则尾斜杠可绕过预览安全头（4.4.28 评审 P1）。
  return DOCUMENT_PREVIEW_PATH_RE.test(relativePath.replace(/\/+$/, ''));
}

/** 可能被浏览器内联渲染为活动内容的类型（HTML/XHTML/SVG）——一律沙箱+附件化。 */
function isInlineActiveContentType(contentType: string): boolean {
  const ct = contentType.toLowerCase();
  return (
    ct.includes('text/html') ||
    ct.includes('application/xhtml+xml') ||
    ct.includes('image/svg+xml')
  );
}

function finalizeUpstreamResponse(
  upstream: Response,
  relativePath: string,
): Response {
  const out = streamResponse(upstream);
  // 路径命中（documents/{id}/preview）或响应本身是活动内容类型（含
  // /documents/artifact/*.html 回显面）都加 CSP sandbox + attachment。
  if (
    isDocumentPreviewPath(relativePath) ||
    isInlineActiveContentType(out.headers.get('Content-Type') ?? '')
  ) {
    out.headers.set('Content-Security-Policy', "sandbox; default-src 'none'");
    out.headers.set('Content-Disposition', 'attachment');
  }
  return out;
}

// Hono catch-all:匹配 /proxy/v1/* 任意子路径(含多段,如 /proxy/v1/agents/123/sessions)
proxyRoutes.all('/proxy/v1/*', async (c) => {
  const startedAt = Date.now();
  const method = c.req.method;
  const fullPath = c.req.path; // 如 /proxy/v1/agents/123

  // 提取相对路径:剥离 /proxy/v1/ 前缀
  const prefix = '/proxy/v1/';
  const relativePath = fullPath.startsWith(prefix)
    ? fullPath.slice(prefix.length)
    : fullPath.replace(/^\/proxy\/v1\/?/, '');

  // 安全校验:防止路径遍历攻击
  if (relativePath.includes('..') || relativePath.startsWith('/')) {
    return c.json(
      {
        code: 400,
        message: 'Invalid path: path traversal not allowed',
      },
      400,
    );
  }

  const isModelMgmtPath = MODEL_MANAGEMENT_PATH_RE.test(relativePath);

  // 构造 query string(保留原始 ? 前缀)
  const queryString = c.req.url.includes('?')
    ? '?' + c.req.url.split('?')[1]
    : '';

  // BFF-P0-1: 解析 member_id + role (仅企业版,解析失败不阻塞)
  let intellectUserId: string | undefined;
  let intellectRole: string | undefined;
  try {
    const info = await resolveMemberInfoFromContext(c);
    intellectUserId = info?.memberId;
    intellectRole = info?.role;
  } catch (err) {
    // D10-IDENTITY-01（2026-12-02 走查）：原先这里静默吞异常，导致「身份头没注入
    // → Go 401 identity required → 上游 401 又被改写成 data:null」整条链完全不可诊断。
    // 解析失败仍不阻塞（单租户场景不需要 member_id），但必须留下日志。
    console.error('[proxy] member resolve failed:', (err as Error).message);
  }

  // D1.2 B (identity-model-migration): 从 BackendStore 读取 team/project 绑定。
  // proxy 路由未挂载 backendContextMiddleware,此处内联解析(与 backend-context.ts 同逻辑)。
  // getIntellectTeamId 已过滤缺省值 "0"(intellect-team 走全局默认上下文)。
  const backendStore = c.get('backendStore');
  const harnessStore = c.get('harnessStore');
  // Fallback '0' 对应 bff-backends.json 中的 Default Enterprise Backend,
  // 确保 X-Intellect-Tenant header 能正确解析(避免 sync_membership 用
  // current_user.id 作为 tenant_id 创建孤儿 tenant_membership 行)。
  const backendId = c.req.header('X-Backend-Id') || '0';
  const intellectTeamId = backendStore?.getIntellectTeamId(backendId);
  const intellectProjectId = backendStore?.getIntellectProjectId(backendId);

  // 方案 B: 从 HarnessBackend 读取 intellectTenantId (实例级 tenant_id)。
  // 注入到 X-Intellect-Tenant header,让 intellect-rag 的 SubjectContext.tenant_id 正确解析。
  let intellectTenantId: string | undefined;
  if (backendStore && harnessStore) {
    const bffTenant = backendStore.getBackend(backendId);
    if (bffTenant) {
      const harnessBackend = harnessStore.get(bffTenant.intellectBackendId);
      if (harnessBackend?.intellectTenantId) {
        intellectTenantId = harnessBackend.intellectTenantId;
      }
    }
  }
  // G2 / D10-IDENTITY-02 (2026-12-02 裁定): the all-zero tenant IS this
  // deployment's default tenant, not a wizard placeholder.
  //   * intellect-team's real tenant is 0000…0000 (GET /api/tenant/info)
  //   * rag-server accepts it (direct request returns 200 + real data)
  //   * dropping the header made every proxied call answer 401 "identity
  //     required", which proxy.ts then masked as {code:0,data:null} — a silent
  //     empty list. That masked the missing identity for weeks.
  // The startup validator (index.ts) still ensures the configured value equals
  // the live team tenant, so tenant/rag split is still detected.
  const injectableTenantId = intellectTenantId || undefined;

  // R5.1: chat 路由迁移到 Rust Gateway 的 410 短路已于 D-PYF-14 摘除
  // (pyexit-final 评审轮 2026-12-13)：rag-go 已挂完整 chats CRUD
  // (chat_routes.go:39-58) 且 RAG_GO_RULES 的 /api/v1/chats→9382 生效，
  // 410 会把已承接面挡在 RULES 之外（前端零调用方，审计见
  // outline/pyf14-15-fixes-spec.md）。chat 子路径(chat/audio/speech,
  // chat/mindmap, chat/recommendation)本就透传，行为不变。

  // 方案 B: 从 AuthSession 提取会话 token (imt_*),优先于 admin JWT 传递给 intellect-rag。
  const authSession = getAuthSession(c);
  // 审计缺陷 B 修复:与 feature-flags 的默认语义统一(默认开)。
  // 原判定 === 'true' 与 isImtCanvasAgentsEnabled() 的 !== 'false' 相反,
  // member token 透传在实践中永不生效,上游用户级验证缺位。
  const sessionToken = isImtCanvasAgentsEnabled()
    ? authSession?.token
    : undefined;

  let ragBaseUrl: string | undefined;
  let ragAdminToken: string | undefined;
  if (backendStore && harnessStore) {
    const tenant = backendStore.getBackend(backendId);
    const ragId = resolveRagBackendId(tenant, backendId, harnessStore);
    if (ragId) {
      const ragBackend = harnessStore.get(ragId);
      ragBaseUrl = ragBackend?.endpoint;
      ragAdminToken = ragBackend?.adminToken;
    }
  }
  if (!ragBaseUrl) {
    return c.json(
      {
        code: 503,
        // 稳定机器标记:前端据此静默该状态(能力门控的兜底安全网),
        // 避免依赖人类可读的 message 文案做字符串匹配
        error: 'RAG_UNAVAILABLE',
        message: `Tenant ${backendId} has no canvas backend bound`,
      },
      503,
    );
  }

  // P1-b(§4.1/D2): 模型管理路径按服务令牌模式决定强制范围。
  // 模式:'true'→read-write(读写均强制,§4.4 门控生效);'read-only'→仅 GET/HEAD
  // 强制,写请求保持成员令牌由上游鉴权(门控不适用);其余→off(默认零变化)。
  // ragAdminToken 缺失时自动退回成员令牌,不阻断(设计 §4.1)。
  // D2 已于 2026-11-21 采纳设计推荐"读+写"(决策简报 docs/model-mgmt-d1-d2-decision-brief.md),
  // read-only 作为仅读回退档保留——D2 回摆无需改代码。
  const serviceTokenMode = getModelMgmtServiceTokenMode();
  // 评审 #5:读语义 = GET/HEAD;其余按写对待(OPTIONS 同源部署无 preflight 实际到达)。
  const isReadMethod = method === 'GET' || method === 'HEAD';
  const forceServiceToken =
    isModelMgmtPath &&
    serviceTokenMode !== 'off' &&
    !!ragAdminToken &&
    (serviceTokenMode === 'read-write' || isReadMethod);

  // P1-b(§4.4): 写权限门控(仅强制服务令牌时生效;read-only 模式下写请求
  // forceServiceToken=false,门控自然不适用)。
  // fail-closed:role 解析失败(resolver 对缺失 role 兜底 'member'/undefined)
  // 一律 403——不允许无法确权者以服务身份改租户配置。60s 角色缓存缓解 TEAM 抖动。
  // off 模式下门控整体不生效,写请求由上游按成员令牌鉴权,与现状完全一致。
  const ADMIN_ROLES = new Set(['admin', 'owner']); // 与 llm-auth.ts、MemberRole(domain.ts) 口径一致
  if (
    forceServiceToken &&
    !isReadMethod &&
    !ADMIN_ROLES.has(intellectRole ?? '')
  ) {
    return c.json(
      { code: 403, message: 'Model management write requires admin role' },
      403,
    );
  }

  // 构造透传请求
  // B1：开启 IdP 直通且当前会话持有 IdP 令牌时，换取目标 audience 的 uid
  // 断言并注入；任何失败都返回 null，保持原有身份头/服务令牌行为。
  const idpSessionKey = getCookie(c, IDP_SESSION_COOKIE);
  const uidAssertion =
    idpSessionKey && !forceServiceToken
      ? ((await resolveUidAssertion(
          idpSessionKey,
          (process.env.BFF_UID_ASSERTION_AUD_RAG ?? '').trim() || 'kb-app',
        )) ?? undefined)
      : undefined;

  // C9（v2 §3.6 Step 2 / BFF_KB_FACADE）：platform 业务前缀改用 gkbt 走门面
  // /kb/platform/* 腿（kbgate 裁决身份，不再自注入 X-Intellect-*）。换取失败时
  // 回退 Step 1 的 header-trust 路径（可用性优先；开关关闭时零变化）。
  let kbFacadeToken: string | undefined;
  if (
    isBffKbFacadeEnabled() &&
    sessionToken &&
    !forceServiceToken &&
    isKbPlatformPath(relativePath)
  ) {
    // P2-2：成员只申请成员级业务 scope；tenants/mcp 租户管理面需 Admin/Owner
    // 追加 kb:platform.admin（gateway 侧对成员签名该 scope 会 403）。
    const kbScopes = ['kb:platform.read', 'kb:platform.write'];
    if (ADMIN_ROLES.has(intellectRole ?? '')) {
      kbScopes.push('kb:platform.admin');
    }
    kbFacadeToken = (await resolveKbToken(sessionToken, kbScopes)) ?? undefined;
    if (!kbFacadeToken) {
      console.warn(
        `[proxy] BFF_KB_FACADE: gkbt unavailable for ${fullPath} — falling back to header-trust path`,
      );
    }
  }

  const proxyReq: ProxyRequest = {
    method,
    headers: c.req.raw.headers,
    body: c.req.raw.body,
    query: queryString,
    intellectUserId,
    intellectRole,
    intellectTeamId,
    intellectProjectId,
    intellectTenantId: injectableTenantId,
    sessionToken,
    forceServiceToken,
    ragBaseUrl,
    ragAdminToken,
    uidAssertion,
    kbFacadeToken,
  };

  let upstream: Response;
  try {
    upstream = await proxyToUpstream(relativePath, proxyReq);
  } catch (err) {
    const elapsed = Date.now() - startedAt;
    console.error(
      `[proxy] ERROR ${method} ${fullPath} - ${(err as Error).message} (${elapsed}ms)`,
    );
    return c.json(
      {
        code: 502,
        message: `BFF proxy upstream error: ${(err as Error).message}`,
      },
      502,
    );
  }

  const elapsed = Date.now() - startedAt;
  console.log(
    `[proxy] ${method} ${fullPath} - ${upstream.status} (${elapsed}ms)`,
  );

  // 上游 401 处理(docs/model-provider-empty-models-fix-design.md §4.2):
  // - 一律记录诊断日志(上游响应体;信封不含令牌,日志语句本身不含 Authorization)
  // - 成员身份(sessionToken 存在)发出的模型管理请求:诚实透传 401 与上游信封,
  //   由模型页以错误横幅/mutation toast 呈现。企业模式下前端拦截器对 401
  //   静默(request.ts 企业分支跳过登出与提示),透传不会引发跳登录。
  // - 其余场景维持改写为空数据:社区模式下 code:401 会触发前端登出跳转,而 RAG
  //   管理令牌失效无法靠重新登录解决,透传会形成登出循环;非模型路径的全局
  //   诚实化见设计文档 §7(后续项)。
  if (upstream.status === 401) {
    const bodyText = await upstream
      .clone()
      .text()
      .catch(() => '');
    console.warn(
      `[proxy] upstream 401 ${method} ${fullPath}: ${bodyText.slice(0, 500)}`,
    );
    // 评审 2026-12-12 P2:BFF_PROXY_HONEST_401=true 关闭改写——401 一律原样
    // 透传(诊断/联调模式)。默认关闭,保持「防社区模式登出循环」的历史语义;
    // 该改写面即 r32 生产事故中「401 被改写成 200+data:null」的链路,给部署侧
    // 留一键诚实化的逃生口。诊断日志不受开关影响(上行 warn 照记)。
    if (
      (process.env.BFF_PROXY_HONEST_401 ?? '').trim().toLowerCase() === 'true'
    ) {
      return streamResponse(upstream);
    }
    const isDatasetPath =
      relativePath === 'datasets' || relativePath.startsWith('datasets/');
    // Identity failures are recoverable by re-authenticating, so surface the
    // real 401 (upstream message: rag `identity required`, kb-app
    // `<Unauthorized '401...>`). Admin/service-token failures (`unauthorized`)
    // are NOT fixed by login — passing those through would cause a logout
    // loop, so they keep the empty-data rewrite below.
    // 数据集路径与模型管理同属成员身份请求：静默改写会让前端拿到空下拉，
    // 因此同样透传 401。
    const isIdentityFailure = /identity required|Unauthorized '401/i.test(
      bodyText,
    );
    if (
      (sessionToken && (isModelMgmtPath || isDatasetPath)) ||
      isIdentityFailure
    ) {
      // 注(评审 #8):P1-b 强制服务令牌时,上游 401(ragAdminToken 失效)同样
      // 走此透传——企业模式前端拦截器对 401 静默,错误由模型页呈现,方向与
      // P1-a 错误可见化一致;社区模式(sessionToken 无)保持改写,无登出循环。
      return streamResponse(upstream);
    }
    // 返回 null data,前端 hooks 通过 data?.data ?? fallback 自动使用默认值
    // (如 { chats: [], total: 0 }, [] 等),避免 data:[] 导致 .chats.slice() 崩溃
    return c.json({ code: 0, data: null, message: 'success' });
  }

  // 透传上游响应:共享 streamResponse 工具(hono/node-server 处理 transfer-encoding)
  return finalizeUpstreamResponse(upstream, relativePath);
});
