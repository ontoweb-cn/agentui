/**
 * uid 门户断言代理。
 *
 * 前端路径 `/api/bff/uid/*`(经 Vite rewrite 去掉 `/api/bff` 后为 `/uid/*`)
 * 由本路由代理到 `{UID_BASE_URL}{去掉前缀后的路径}`。
 *
 * 安全约定:
 * - 从 `imt_token` cookie 取会话(由 authSessionMiddleware 注入 AuthSession);
 * - 复用 member-id-resolver 调 intellect-team `/api/members/me` 解析 memberId;
 * - 即时签发 Ed25519 JWS 断言,注入 `X-UID-Assertion`;
 * - 请求头白名单重建:仅保留 Content-Type / Accept + 合法 X-Request-Id,
 *   客户端传入的所有 `X-UID-*`、`Cookie`、`Authorization` 一律不转发;
 * - 认证失败返回 401（会话缺失/失效）或 403（身份缺失/租户不允许），并写一条 `auth.reject` 审计。
 */

import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { randomUUID } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import { getIdpTokens } from '../services/idp-token-store';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import type { UidConfigResult } from '../services/uid-assertion';
import {
  DEFAULT_UID_TIMEOUT_MS,
  loadUidConfig,
  signUidAssertion,
} from '../services/uid-assertion';
import { IDP_SESSION_COOKIE } from '../services/uid-assertion-exchange';
import {
  consoleUidAuditSink,
  type UidAuditSink,
  type UidAuthRejectEvent,
  type UidAuthRejectReason,
} from '../services/uid-audit';
import type { BackendStore, HarnessStore } from '../types/stores';
import { streamResponse } from '../utils/response';

interface UidVariables {
  backendStore: BackendStore;
  harnessStore: HarnessStore;
}

/** 支持两种挂载前缀:直连 BFF 的 /api/bff/uid,以及 Vite rewrite 后的 /uid */
const UID_PATH_PREFIXES = ['/api/bff/uid', '/uid'] as const;

/** 客户端可传入的 X-Request-Id 合法形态(防止超长/控制字符注入响应/日志) */
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

/** 允许代理的方法;其余(如 OPTIONS/TRACE)直接拒绝。PATCH 用于应用主档/自动建链编辑。 */
const ALLOWED_METHODS = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
]);

/**
 * If-Match 白名单形态（RFC 7232）：
 * - `*` 或一个/多个强实体标签（引号包裹，逗号分隔）；
 * - 拒绝弱标签（W/）与控制字符——If-Match 要求强比较，weak 标签无法生效。
 */
const IF_MATCH_PATTERN =
  // eslint-disable-next-line no-control-regex -- 本正则的目的就是拒绝控制字符(If-Match 白名单)
  /^(?:\*|"[^\x00-\x1F\x7F"\\]*"(?:\s*,\s*"[^\x00-\x1F\x7F"\\]*")*)$/;

/** 上游路径白名单:仅允许 uid 的 /api 路径,避免把 /healthz 等非 API 暴露给浏览器 */
const UPSTREAM_PATH_PATTERN = /^\/api\/[A-Za-z0-9_./{}$-]*$/;

/** 代理请求体上限(与 uid 导入接口的 8MB 上限对齐) */
const MAX_PROXY_BODY_BYTES = 8 * 1024 * 1024;

/** 请求体流计数超限错误(供 fetch 拒绝后映射为 413) */
class UidBodyTooLargeError extends Error {
  constructor() {
    super('UID_BODY_TOO_LARGE');
    this.name = 'UidBodyTooLargeError';
  }
}

/**
 * 包装请求体流并按字节计数,超过 limit 时中断。
 *
 * 仅校验 Content-Length 会被 chunked/缺失/非法长度绕过，因此对实际字节流兜底。
 */
export function limitBodyStream(
  body: ReadableStream<Uint8Array>,
  limit: number,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let received = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();
          return;
        }
        received += value.byteLength;
        if (received > limit) {
          await reader.cancel().catch(() => undefined);
          controller.error(new UidBodyTooLargeError());
          return;
        }
        controller.enqueue(value);
      } catch (err) {
        controller.error(err);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
}

/**
 * 从请求路径剥离 uid 前缀,得到上游相对路径。
 * 例:`/api/bff/uid/api/me` → `/api/me`;`/uid/api/me` → `/api/me`。
 */
export function resolveUidUpstreamPath(
  requestPath: string,
): string | undefined {
  for (const prefix of UID_PATH_PREFIXES) {
    if (requestPath === prefix) {
      return '/';
    }
    if (requestPath.startsWith(`${prefix}/`)) {
      return requestPath.slice(prefix.length);
    }
  }
  return undefined;
}

export interface UidIdpClaims {
  /** IdP 用户唯一标识：优先 token 的 `id` 声明（用户 UUID），缺失时回退 sub。 */
  subject?: string;
  /** IdP 登录名（OIDC preferred_username / name）。 */
  loginName?: string;
}

export interface UidRouteDeps {
  /** 配置加载器(默认每次请求从 env 解析;测试可注入固定配置) */
  configLoader?: () => UidConfigResult;
  /** token → memberId 解析器(默认复用 member-id-resolver) */
  resolveMemberId?: (
    c: Context<{ Variables: UidVariables }>,
  ) => Promise<string | undefined>;
  /**
   * IdP 身份线索解析器(默认读 bff_idp_session cookie → idp-token-store)。
   * 仅在首次登录自动绑定成员键时使用；缺失时断言不带 idp_sub/idp_login。
   */
  resolveIdpClaims?: (
    c: Context<{ Variables: UidVariables }>,
  ) => UidIdpClaims | undefined;
  /** 审计 sink(默认写单行 JSON 到 console.warn) */
  auditSink?: UidAuditSink;
  /** fetch 实现(测试可注入) */
  fetchImpl?: typeof fetch;
  /** 当前时间(毫秒),测试可注入 */
  now?: () => number;
  /** 请求 ID 生成器(缺省 randomUUID) */
  requestIdFactory?: () => string;
}

function reject(
  c: Context<{ Variables: UidVariables }>,
  params: {
    statusCode: 401 | 403;
    reason: UidAuthRejectReason;
    message: string;
    requestId: string;
    auditSink: UidAuditSink;
    now: () => number;
  },
): Response {
  const event: UidAuthRejectEvent = {
    event: 'auth.reject',
    ts: new Date(params.now()).toISOString(),
    requestId: params.requestId,
    method: c.req.method,
    path: c.req.path,
    reason: params.reason,
  };
  params.auditSink(event);
  return c.json(
    {
      code: params.statusCode,
      error: 'UID_AUTH_REJECTED',
      reason: params.reason,
      message: params.message,
    },
    params.statusCode,
  );
}

/** 默认配置加载器:进程内只解析一次 env/PEM,避免每请求重复解析私钥。 */
let cachedDefaultConfig: UidConfigResult | undefined;

function createCachedConfigLoader(): () => UidConfigResult {
  return () => (cachedDefaultConfig ??= loadUidConfig());
}

/** IdP 线索缓存有效期：会话内 subject/loginName 稳定，无需每请求读盘。 */
const IDP_CLAIMS_TTL_MS = 60_000;
/** 缓存条目上限：超出即整表清空，避免会话键无限增长。 */
const IDP_CLAIMS_CACHE_MAX = 1_000;

/**
 * 默认 IdP 线索解析:会话 cookie 只存会话键,令牌与身份字段在服务端存储。
 * 按 sessionKey 做短 TTL 缓存——`/uid` 是高 QPS 代理，逐请求同步读 token 文件会阻塞事件循环。
 */
function createDefaultIdpClaimsResolver(
  now: () => number,
): (c: Context<{ Variables: UidVariables }>) => UidIdpClaims | undefined {
  const cache = new Map<string, { claims: UidIdpClaims; cachedAt: number }>();
  return (c) => {
    const sessionKey = getCookie(c, IDP_SESSION_COOKIE);
    if (!sessionKey) return undefined;
    const nowMs = now();
    const hit = cache.get(sessionKey);
    if (hit && nowMs - hit.cachedAt <= IDP_CLAIMS_TTL_MS) {
      return hit.claims;
    }
    const tokens = getIdpTokens(sessionKey);
    if (!tokens) {
      cache.delete(sessionKey);
      return undefined;
    }
    const claims: UidIdpClaims = {
      subject: tokens.idpUserId ?? tokens.subject,
      loginName: tokens.loginName,
    };
    if (cache.size >= IDP_CLAIMS_CACHE_MAX) cache.clear();
    cache.set(sessionKey, { claims, cachedAt: nowMs });
    return claims;
  };
}

/**
 * 创建 uid 代理路由(依赖可注入,便于测试)。
 */
export function createUidRoutes(
  deps: UidRouteDeps = {},
): Hono<{ Variables: UidVariables }> {
  const configLoader = deps.configLoader ?? createCachedConfigLoader();
  const resolveMemberId =
    deps.resolveMemberId ??
    (async (c) => (await resolveMemberInfoFromContext(c))?.memberId);
  const auditSink = deps.auditSink ?? consoleUidAuditSink;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const resolveIdpClaims =
    deps.resolveIdpClaims ?? createDefaultIdpClaimsResolver(now);
  const requestIdFactory = deps.requestIdFactory ?? randomUUID;

  const routes = new Hono<{ Variables: UidVariables }>();

  const handler = async (c: Context<{ Variables: UidVariables }>) => {
    const upstreamPath = resolveUidUpstreamPath(c.req.path);
    if (upstreamPath === undefined) {
      return c.json(
        { code: 404, error: 'NOT_FOUND', message: 'Unknown uid path' },
        404,
      );
    }
    // 方法白名单:代理只承载 uid 实际使用的方法。
    const method = c.req.method;
    if (!ALLOWED_METHODS.has(method)) {
      return c.json(
        {
          code: 405,
          error: 'METHOD_NOT_ALLOWED',
          message: `Method ${method} not allowed`,
        },
        405,
      );
    }
    // 先解码再检查,覆盖 %2e%2e 等形式;并拒绝反斜杠路径。
    let decodedPath: string;
    try {
      decodedPath = decodeURIComponent(c.req.path);
    } catch {
      return c.json(
        { code: 400, error: 'INVALID_PATH', message: 'Malformed request path' },
        400,
      );
    }
    if (decodedPath.includes('..') || decodedPath.includes('\\')) {
      return c.json(
        {
          code: 400,
          error: 'INVALID_PATH',
          message: 'Invalid path: path traversal not allowed',
        },
        400,
      );
    }
    // 仅允许 /api/*,缩小暴露面。
    if (!UPSTREAM_PATH_PATTERN.test(upstreamPath)) {
      return c.json(
        { code: 404, error: 'NOT_FOUND', message: 'Unknown uid path' },
        404,
      );
    }

    // X-Request-Id 在鉴权前确定,失败审计与转发头共用同一个 ID。
    const clientRequestId = c.req.header('X-Request-Id')?.trim();
    const requestId =
      clientRequestId && REQUEST_ID_PATTERN.test(clientRequestId)
        ? clientRequestId
        : requestIdFactory();

    const configResult = configLoader();
    if (!configResult.ok) {
      return c.json(
        {
          code: configResult.statusCode,
          error: configResult.error,
          message: configResult.message,
        },
        configResult.statusCode,
      );
    }
    const { config } = configResult;

    const session = getAuthSession(c);
    if (!session?.token) {
      return reject(c, {
        statusCode: 401,
        reason: 'missing_session',
        message: 'Unauthorized: missing imt_token session cookie',
        requestId,
        auditSink,
        now,
      });
    }

    let rawMemberId: string | undefined;
    try {
      rawMemberId = await resolveMemberId(c);
    } catch (err) {
      console.error(`[uid] member id resolve error: ${(err as Error).message}`);
      rawMemberId = undefined;
    }

    if (rawMemberId === undefined) {
      return reject(c, {
        statusCode: 401,
        reason: 'invalid_session',
        message: 'Unauthorized: invalid or expired imt_token session',
        requestId,
        auditSink,
        now,
      });
    }

    const memberId = rawMemberId.trim();
    if (!memberId) {
      return reject(c, {
        statusCode: 403,
        reason: 'missing_member_id',
        message: 'Forbidden: session has no member identity',
        requestId,
        auditSink,
        now,
      });
    }

    // 租户 → 组织映射:未配置映射时仅允许默认租户(空或 '0'),避免多租户共用同一 uid 组织。
    const tenant = c.req.header('X-Backend-Id')?.trim() ?? '';
    let orgCode = config.org;
    if (tenant && tenant !== '0') {
      const mappedOrg = config.tenantOrgMap?.[tenant];
      if (!mappedOrg) {
        return reject(c, {
          statusCode: 403,
          reason: 'tenant_not_allowed',
          message: 'Forbidden: tenant is not allowed to access this uid org',
          requestId,
          auditSink,
          now,
        });
      }
      orgCode = mappedOrg;
    }

    // IdP 线索（可选）：uid 首次见到该成员键时据此自动绑定到本地人员；
    // 解析失败不阻断代理（维持既有 403 语义，由管理员人工绑定）。
    let idpClaims: UidIdpClaims | undefined;
    try {
      idpClaims = resolveIdpClaims(c);
    } catch (err) {
      console.warn(
        `[uid] idp claims resolve failed: ${(err as Error).message}`,
      );
    }

    const signed = signUidAssertion({
      config,
      memberId,
      org: orgCode,
      nowMs: now(),
      idpSubject: idpClaims?.subject,
      idpLogin: idpClaims?.loginName,
    });

    // 重建请求头白名单:客户端所有 X-UID-* / Cookie / Authorization 均被丢弃。
    const headers = new Headers();
    const contentType = c.req.header('Content-Type');
    if (contentType) {
      headers.set('Content-Type', contentType);
    }
    const accept = c.req.header('Accept');
    if (accept) {
      headers.set('Accept', accept);
    }
    // 并发控制：If-Match 必须透传，否则后端乐观锁永不触发（P1 评审发现）。
    const ifMatch = c.req.header('If-Match')?.trim();
    if (ifMatch) {
      if (!IF_MATCH_PATTERN.test(ifMatch)) {
        return c.json(
          {
            code: 400,
            error: 'INVALID_IF_MATCH',
            message: 'If-Match must be * or strong entity-tag(s)',
          },
          400,
        );
      }
      headers.set('If-Match', ifMatch);
    }
    headers.set('X-UID-Assertion', signed.assertion);
    headers.set('X-Request-Id', requestId);

    const query = c.req.url.includes('?') ? `?${c.req.url.split('?')[1]}` : '';
    const targetUrl = `${config.baseUrl}${upstreamPath}${query}`;

    const declaredLength = Number(c.req.header('Content-Length') ?? '0');
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_PROXY_BODY_BYTES
    ) {
      return c.json(
        {
          code: 413,
          error: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds 8MB limit',
        },
        413,
      );
    }

    const init: RequestInit & { duplex?: 'half' } = {
      method,
      headers,
      // 不跟随上游 3xx,避免断言头被带到非预期目标。
      redirect: 'manual',
      signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_UID_TIMEOUT_MS),
    };
    if (method !== 'GET' && method !== 'HEAD') {
      const body = c.req.raw.body;
      if (body) {
        init.body = limitBodyStream(body, MAX_PROXY_BODY_BYTES);
        // Node fetch 转发请求流时必需
        init.duplex = 'half';
      }
    }

    let upstream: Response;
    try {
      upstream = await fetchImpl(targetUrl, init);
    } catch (err) {
      const errorName = (err as Error)?.name;
      const causeName = (err as { cause?: { name?: string } })?.cause?.name;
      if (
        errorName === 'TimeoutError' ||
        errorName === 'AbortError' ||
        causeName === 'TimeoutError' ||
        causeName === 'AbortError'
      ) {
        console.error(`[uid] upstream timeout ${method} ${upstreamPath}`);
        return c.json(
          {
            code: 504,
            error: 'UID_UPSTREAM_TIMEOUT',
            message: 'uid upstream request timed out',
          },
          504,
        );
      }
      if (
        errorName === 'UidBodyTooLargeError' ||
        causeName === 'UidBodyTooLargeError'
      ) {
        return c.json(
          {
            code: 413,
            error: 'PAYLOAD_TOO_LARGE',
            message: 'Request body exceeds 8MB limit',
          },
          413,
        );
      }
      console.error(
        `[uid] upstream error ${method} ${upstreamPath}: ${(err as Error).message}`,
      );
      return c.json(
        {
          code: 502,
          error: 'UID_UPSTREAM_ERROR',
          message: 'uid upstream request failed',
        },
        502,
      );
    }

    if (upstream.status >= 300 && upstream.status < 400) {
      console.error(
        `[uid] upstream redirect rejected ${method} ${upstreamPath}: status=${upstream.status}`,
      );
      return c.json(
        {
          code: 502,
          error: 'UID_UPSTREAM_REDIRECT',
          message: 'uid upstream redirect is not allowed',
        },
        502,
      );
    }

    return streamResponse(upstream, { stripHeaders: ['set-cookie'] });
  };

  routes.all('/uid/*', handler);
  routes.all('/api/bff/uid/*', handler);

  return routes;
}

/** 生产默认实例:配置/依赖均从 env 与现有服务读取。 */
export const uidRoutes = createUidRoutes();
