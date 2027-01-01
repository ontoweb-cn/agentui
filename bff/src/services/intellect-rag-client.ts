import { resolveRagBaseUrl } from '../utils/rag-base-url';
import { assertEndpointAllowed } from './endpoint-guard';
import { fetchWithRagToken } from './rag-fetch';

// ---------------------------------------------------------------------------
// Transparent reverse proxy (Multi-Harness P0-前置, Constitution Principle I)
// ---------------------------------------------------------------------------
// 透传前端请求到 Intellect RAG /api/v1/*,支持 SSE 流式透传。
// Authorization 统一由 fetchWithRagToken 注入(动态 token 优先,降级 env var),
// 不透传客户端 Authorization 头,防止客户端伪造任意用户 JWT 绕过 BFF 身份校验。
// 返回 fetch Response 原样,路由层用 response.body ReadableStream 构造 BFF Response。

export interface ProxyRequest {
  /** HTTP method (GET/POST/PUT/DELETE/PATCH...) */
  method: string;
  /** 原始请求 headers(含 Authorization) */
  headers: Headers;
  /** 请求 body stream(可选,GET 无 body) */
  body?: ReadableStream<Uint8Array> | null;
  /** 原始 query string(已含 ?,如 "?page=1&size=10") */
  query: string;
  /**
   * BFF-P0-1: 解析后的 member_id (来自 token → /api/members/me 解析)。
   * 设置后注入 X-Intellect-User header,让 intellect-kb-app 获知调用方身份。
   * 仅企业版 (authMode=intellect-enterprise) 下传入,RAG 版为 undefined。
   */
  intellectUserId?: string;
  /**
   * 方案 A (V1): 解析后的 member role (来自 token → /api/members/me 的 role 字段)。
   * 设置后注入 X-Intellect-Role header,让 intellect-rag 首次建 membership 时写正确角色。
   * 仅企业版下传入,RAG 版为 undefined。
   */
  intellectRole?: string;
  /**
   * D1.2 B (identity-model-migration): 实例内 Team 组织隔离 ID。
   * 来自 BffTenant.intellectTenantId(经 backend-context 中间件过滤 "0" 缺省值)。
   * 设置后注入 X-Intellect-Team header,让 intellect-kb-app 在 KB ownership
   * 字段写入时使用正确的 team_id(visibility=team)。
   */
  intellectTeamId?: string;
  /**
   * D1.2 B (identity-model-migration): 实例内 Project 组织隔离 ID。
   * 来自 BffTenant.intellectProjectId(可选,project 隶属于 team)。
   * 设置后注入 X-Intellect-Project header。
   */
  intellectProjectId?: string;
  /**
   * 方案 B: 实例级 Tenant ID (来自 HarnessBackend.intellectTenantId)。
   * 注入到 X-Intellect-Tenant header,让 intellect-rag 的 SubjectContext.tenant_id
   * 正确解析(避免走 legacy current_user.id 回退)。
   * 与 intellectTeamId (实例内 Team 组织隔离) 不同,这是实例级标识。
   */
  intellectTenantId?: string;
  /**
   * 方案 B: 用户会话 token (imt_ 前缀,来自 cookie)。
   * 优先于 admin JWT 传递给 intellect-rag,实现真实身份透传。
   */
  sessionToken?: string;
  /** 方案 A: 按租户解析的 RAG origin,缺省回退 INTELLECT_RAG_URL */
  ragBaseUrl?: string;
  /** 伴生 RAG backend 的 API Key / adminToken */
  ragAdminToken?: string;
  /**
   * P1-b(§4.1): 强制以 ragAdminToken(服务账号)鉴权——跳过会话/动态令牌注入
   * 与全部 X-Intellect-* 身份头(服务令牌本身就是身份,混入成员身份头会让 RAG
   * 归属判断混乱)。仅模型管理路径 + flag 开 + ragAdminToken 存在时由 proxy.ts
   * 置 true(三条件缺一不可,ragAdminToken 缺失自动退回成员令牌)。
   */
  forceServiceToken?: boolean;
  /**
   * B1：uid signer 签发的用户断言（`X-UID-Assertion`）。仅当 BFF 持有该会话的
   * IdP 令牌并成功 exchange 时设置；未设置时保持原有通道。
   */
  uidAssertion?: string;
  /**
   * C9（v2 §3.6 Step 2）：KB 门面 gkbt_ 令牌。非空时改走门面 `/kb/platform/`
   * 腿（`/kb/platform/api/v1/${path}`），以 `Authorization: Bearer <gkbt>` 由
   * kbgate 裁决身份；不再注入 X-Intellect-* / 服务令牌 / uid 断言（那套头与
   * gkbt 身份是两条通道，不能混用）。
   */
  kbFacadeToken?: string;
}

/**
 * 透明代理到 Intellect RAG /api/v1/${path}。
 *
 * @param path 已剥离 /api/bff/proxy/v1 前缀的相对路径,如 "agents" 或 "agents/123"
 * @param req 请求组成部分(method/headers/body/query/intellectUserId)
 * @returns 上游 fetch Response(不调用 .json()/.text(),保留 body ReadableStream)
 */
export async function proxy(
  path: string,
  req: ProxyRequest,
): Promise<Response> {
  // 统一单上游（2027-01-01，RAG_GO_RULES 退役）：租户级 ragBaseUrl 优先，否则回落
  // INTELLECT_RAG_URL（生产=kb-app 门面）。域级路由由 kb-app 门面 location 维护。
  // C9：gkbt 走门面 /kb/platform/ 腿（platform 前缀在门面是独立 location，故 origin
  // 直接取租户 backend endpoint = 门面 origin）。
  const upstreamPath = req.kbFacadeToken
    ? `/kb/platform/api/v1/${path}`
    : `/api/v1/${path}`;
  const origin = resolveRagBaseUrl(upstreamPath, req.ragBaseUrl);
  const url = `${origin}${upstreamPath}${req.query}`;

  // 4.4.20：proxy 出站前对最终目标（含租户 endpoint 与回落 origin）做主机策略
  // 二次复核——不在白名单/私网目标一律不建立连接（抛出后由路由层 502）。
  await assertEndpointAllowed(url);

  // 复制请求头,删除 host 与客户端可能注入的 X-Intellect-* / Authorization 头。
  // Authorization 由 fetchWithRagToken 统一注入(动态 token 优先,降级 env var),
  // 不透传客户端 Authorization,防止客户端伪造任意用户 JWT 绕过 BFF 身份校验。
  const headers = new Headers(req.headers);
  headers.delete('host');
  headers.delete('X-Intellect-User');
  headers.delete('X-Intellect-Team');
  headers.delete('X-Intellect-Project');
  headers.delete('X-Intellect-Tenant');
  headers.delete('X-Intellect-Role');
  // GAP-11：客户端不得自带服务令牌（否则可绕过 RAG 的身份头闸门）。
  headers.delete('X-Intellect-Service-Token');
  headers.delete('X-UID-Assertion');
  headers.delete('Authorization');

  // BFF-P0-1 / D1.2 B / 方案 B: 注入服务端解析的 member_id / team_id / project_id / tenant_id
  // (intellect-kb-app 据此设置 KB ownership 字段,避免静默降级为 private)
  // P1-b(§4.1): 强制服务令牌时跳过全部身份注入——租户/团队隔离由服务令牌
  // 自己的上下文决定,成员身份头与令牌身份不一致会让 RAG 归属判断混乱。
  // C9（Step 2）：gkbt 通道同样不注入任何 X-Intellect-* / 服务令牌 / 断言——
  // 身份由 kbgate 从 gkbt 裁决后由门面注入；此分支只放 Authorization 供
  // fetchWithRagToken 走 explicit 分支（不覆盖、不重试）。
  if (req.kbFacadeToken) {
    headers.set('Authorization', `Bearer ${req.kbFacadeToken}`);
  } else if (!req.forceServiceToken) {
    if (req.intellectUserId) {
      headers.set('X-Intellect-User', req.intellectUserId);
    }
    if (req.intellectRole) {
      headers.set('X-Intellect-Role', req.intellectRole);
    }
    if (req.intellectTeamId) {
      headers.set('X-Intellect-Team', req.intellectTeamId);
    }
    if (req.intellectProjectId) {
      headers.set('X-Intellect-Project', req.intellectProjectId);
    }
    if (req.intellectTenantId) {
      headers.set('X-Intellect-Tenant', req.intellectTenantId);
    }
    // GAP-11（kb-app）：RAG 配置了 RAG_SERVICE_TOKEN 后，任何带 X-Intellect-*
    // 身份头的请求都必须同时带同一个服务令牌，否则一律 401
    // identity_service_token_invalid。BFF 是身份头的唯一注入方，必须成对下发；
    // 未配置时保持历史姿态（不带头）。
    const serviceToken = process.env.BFF_RAG_SERVICE_TOKEN?.trim();
    if (serviceToken) {
      headers.set('X-Intellect-Service-Token', serviceToken);
    }
    // B1：uid 断言是断言通道的唯一凭据，与身份头/服务令牌并列下发。
    if (req.uidAssertion) {
      headers.set('X-UID-Assertion', req.uidAssertion);
    }
  } else if (req.forceServiceToken && req.ragAdminToken) {
    // P1-b(§4.1): 服务令牌显式 Authorization,走 fetchWithRagToken 的既有
    // explicit 分支(不覆盖、不重试,见 rag-fetch.ts token 优先级)。
    // 调用方不变式(评审 #4):forceServiceToken=true 必须伴随 ragAdminToken
    // (proxy.ts 以 !!ragAdminToken 保证)。若未来调用方违反,此处静默回落
    // session 分支会造成"成员令牌+身份头已剥离"的半态——改前先读本注释。
    headers.set('Authorization', `Bearer ${req.ragAdminToken}`);
    // SEC-P3R-05（2027-01-01 评审）：kb-app 的 providers/models 管理面归
    // userauth 的 header-trust 通道（X-Intellect-User/Tenant + 服务令牌），
    // 不再认 api-token Bearer。故强制服务令牌分支除 Authorization（rag-go
    // api-token 回退仍可用）外，同时下发已解析的身份头与
    // X-Intellect-Service-Token（BFF_RAG_SERVICE_TOKEN，缺省回落 ragAdminToken），
    // 使 RAG 模式 + 服务令牌模式的部署切到 kb-app 后不被 401。
    if (req.intellectUserId) {
      headers.set('X-Intellect-User', req.intellectUserId);
    }
    if (req.intellectRole) {
      headers.set('X-Intellect-Role', req.intellectRole);
    }
    if (req.intellectTeamId) {
      headers.set('X-Intellect-Team', req.intellectTeamId);
    }
    if (req.intellectProjectId) {
      headers.set('X-Intellect-Project', req.intellectProjectId);
    }
    if (req.intellectTenantId) {
      headers.set('X-Intellect-Tenant', req.intellectTenantId);
    }
    const serviceToken = process.env.BFF_RAG_SERVICE_TOKEN?.trim();
    if (serviceToken) {
      headers.set('X-Intellect-Service-Token', serviceToken);
    }
  } else if (req.ragAdminToken) {
    headers.set('Authorization', `Bearer ${req.ragAdminToken}`);
  }

  // fetchWithRagToken 处理:token 注入(会话优先,降级动态/env var)+ 401 重试 + body 缓冲
  return fetchWithRagToken(
    url,
    {
      method: req.method,
      headers,
      body: req.body ?? undefined,
    },
    { sessionToken: req.sessionToken, fallbackStaticToken: req.ragAdminToken },
  );
}
