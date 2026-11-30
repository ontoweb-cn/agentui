/**
 * ONTOWEB-KG 同源代理路由（内置模块 kg，P2）。
 *
 * 前端 `/api/bff/kg/*`（Vite rewrite 后为 `/kg/*`）→ `${ONTOWEB_KG_BASE_URL}/*`。
 *
 * 安全与稳定性约束（集成方案 §3.5/§6）：
 * - 前缀白名单：仅 `/api/taskcenter/**`、`/api/kgmcp/**`（查询类）、`/api/auth/**`、
 *   `/api/spaces/**`，其余一律 404；拒绝 `..`/`\`/绝对 URL；
 * - 不转发浏览器 Cookie；身份由 BFF 注入 `X-Tenant-Id` / `X-User-Id`：
 *   `X-Backend-Id` 只作「租户选择」，必须是已注册租户（未注册 403），不得据其
 *   越权；企业版必须能解析出 member，否则 401，绝不伪造 `X-User-Id`；
 * - `X-Kg-Space` 必须是 `TYPE:id` 形态，否则 400（静默丢弃会让调用方误以为已限定
 *   作用域）；空间归属由 ONTOWEB 侧的 TaskAccessGuard 按 `X-User-Id` 判定；
 * - 连接 2s、读 30s；连续失败 3 次后 30s 内快速失败（503 + Retry-After），
 *   熔断按租户隔离，避免单租户故障放大到全部租户。
 *
 * 上游鉴权：ONTOWEB 生产形态由网关完成认证；BFF 只注入租户/用户头，
 * 不转发宿主 Cookie，也不把宿主 Authorization（RAG JWT / imt_token）泄露给上游。
 */

import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import type { KgConfigResult } from '../services/kg-config';
import { loadKgConfig } from '../services/kg-config';
import type { KgLogSink } from '../services/kg-telemetry';
import { kgPrefixBucket, logKgProxyError } from '../services/kg-telemetry';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import { streamResponse } from '../utils/response';

const PREFIXES = ['/api/bff/kg', '/kg'] as const;
const READ_METHODS = new Set(['GET', 'HEAD']);
const TASK_CENTER_PREFIX = '/api/taskcenter/';
// 与集成方案 §3.5 对齐：webhook 不走前端代理，因此 kgmcp 仅放行读方法。
const UPSTREAM_WHITELIST = [
  TASK_CENTER_PREFIX,
  '/api/kgmcp/',
  '/api/auth/',
  '/api/spaces/',
] as const;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
// ONTOWEB 契约：`X-Kg-Space: TYPE:id`（如 TEAM:team-01 / PERSONAL:<login>）。
// 无冒号的头会被上游忽略并退回默认空间，因此必须显式拒绝，不能静默丢弃。
const SPACE_PATTERN = /^[A-Za-z]{1,16}:[A-Za-z0-9._:-]{1,64}$/;
const CONNECT_TIMEOUT_MS = 2_000;
const READ_TIMEOUT_MS = 30_000;
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 30_000;
const RETRY_AFTER_SECONDS = '30';
const MAX_PROXY_BODY_BYTES = 1024 * 1024;

/** `/api/bff/kg/api/taskcenter/tasks` → `/api/taskcenter/tasks`。 */
export function resolveKgUpstreamPath(path: string): string | undefined {
  const prefix = PREFIXES.find(
    (item) => path === item || path.startsWith(`${item}/`),
  );
  if (!prefix) {
    return undefined;
  }
  return path.slice(prefix.length) || '/';
}

/** 白名单判定：前缀命中即放行（精确根路径也放行）。 */
export function isKgUpstreamAllowed(upstreamPath: string): boolean {
  return UPSTREAM_WHITELIST.some((prefix) => {
    const root = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    return upstreamPath === root || upstreamPath.startsWith(prefix);
  });
}

function isMethodAllowed(method: string, upstreamPath: string): boolean {
  if (READ_METHODS.has(method)) {
    return true;
  }
  // 任务中心操作（cancel/pause/resume/retry）为 POST；kgmcp 写路径不进前端代理。
  return method === 'POST' && upstreamPath.startsWith(TASK_CENTER_PREFIX);
}

/** 请求体超限（在访问上游之前抛出，413 可确定性返回）。 */
class BodyTooLargeError extends Error {
  constructor() {
    super('request body exceeds limit');
    this.name = 'BodyTooLargeError';
  }
}

/**
 * 带上限读取请求体：超限立即中断并在**调用上游之前**抛错，使 413 可确定性返回。
 * 上限 1MB，整段缓冲的内存占用有界；流式转发在上游已返回响应头后无法补发 413。
 */
async function readBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array | undefined> {
  const body = request.body;
  if (!body) {
    return undefined;
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new BodyTooLargeError();
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * 透传上游响应并在流结束/客户端断开时清理定时器与监听。
 * 读超时依赖 AbortController：30s 到点后上游流被中断。
 */
function streamWithCleanup(
  upstream: Response,
  controller: AbortController,
  cleanup: () => void,
): Response {
  const passthrough = streamResponse(upstream, {
    stripHeaders: ['set-cookie', 'set-cookie2'],
  });
  const source = passthrough.body;
  if (!source) {
    cleanup();
    return passthrough;
  }
  const body = new ReadableStream<Uint8Array>({
    async start(target) {
      const reader = source.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          target.enqueue(value);
        }
        target.close();
      } catch (err) {
        target.error(err);
      } finally {
        cleanup();
      }
    },
    cancel() {
      controller.abort();
      cleanup();
    },
  });
  return new Response(body, {
    status: passthrough.status,
    statusText: passthrough.statusText,
    headers: passthrough.headers,
  });
}

export interface KgRouteDeps {
  configLoader?: () => KgConfigResult;
  resolveMemberId?: (c: Context) => Promise<string | undefined>;
  /** 租户是否已在 BackendStore 注册（默认为读取 context 中的 backendStore）。 */
  isTenantRegistered?: (tenantId: string) => boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
  requestIdFactory?: () => string;
  /** 埋点日志出口（测试注入）。 */
  sink?: KgLogSink;
}

let cachedConfig: KgConfigResult | undefined;

function defaultConfigLoader(): KgConfigResult {
  cachedConfig ??= loadKgConfig();
  return cachedConfig;
}

interface BreakerState {
  failures: number;
  openUntil: number;
}

export function createKgRoutes(deps: KgRouteDeps = {}): Hono {
  const configLoader = deps.configLoader ?? defaultConfigLoader;
  const resolveMemberId =
    deps.resolveMemberId ??
    (async (c) => (await resolveMemberInfoFromContext(c))?.memberId);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const requestIdFactory = deps.requestIdFactory ?? randomUUID;
  const sink = deps.sink;
  const routes = new Hono();

  // 进程内熔断：连续失败达阈值后在冷却窗口内快速失败，避免放大上游故障。
  // 按租户隔离，避免单租户（或单个调用方）的故障扩散为全局不可用。
  const breakers = new Map<string, BreakerState>();
  const breakerFor = (tenantId: string): BreakerState => {
    let state = breakers.get(tenantId);
    if (!state) {
      state = { failures: 0, openUntil: 0 };
      breakers.set(tenantId, state);
    }
    return state;
  };
  const recordFailure = (tenantId: string) => {
    const state = breakerFor(tenantId);
    state.failures += 1;
    if (state.failures >= BREAKER_THRESHOLD) {
      state.failures = 0;
      state.openUntil = now() + BREAKER_COOLDOWN_MS;
    }
  };
  const recordSuccess = (tenantId: string) => {
    const state = breakerFor(tenantId);
    state.failures = 0;
    state.openUntil = 0;
  };

  const defaultTenantCheck = (c: Context, tenantId: string): boolean => {
    const backendStore = (
      c as unknown as {
        get: (key: string) => unknown;
      }
    ).get('backendStore') as
      | { getBackend?: (id: string) => unknown }
      | undefined;
    // 无 BackendStore（单测/精简部署）时不阻塞，保持与既有代理一致。
    if (!backendStore?.getBackend) {
      return true;
    }
    return Boolean(backendStore.getBackend(tenantId));
  };

  const unavailable = (c: Context, message: string) =>
    c.json({ code: 503, error: 'KG_UNAVAILABLE', message }, 503, {
      'Retry-After': RETRY_AFTER_SECONDS,
    });

  const handler = async (c: Context) => {
    const upstreamPath = resolveKgUpstreamPath(c.req.path);
    if (upstreamPath === undefined) {
      return c.json(
        { code: 404, error: 'NOT_FOUND', message: 'Unknown kg path' },
        404,
      );
    }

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
          message: 'Path traversal not allowed',
        },
        400,
      );
    }
    if (!isKgUpstreamAllowed(upstreamPath)) {
      return c.json(
        {
          code: 404,
          error: 'NOT_FOUND',
          message: 'Path is not exposed by the kg proxy',
        },
        404,
      );
    }
    if (!isMethodAllowed(c.req.method, upstreamPath)) {
      return c.json(
        {
          code: 405,
          error: 'METHOD_NOT_ALLOWED',
          message: 'Method not allowed',
        },
        405,
      );
    }

    // 埋点维度：按上游前缀聚合，避免路径/ID 造成高基数。
    const prefix = kgPrefixBucket(upstreamPath);

    const session = getAuthSession(c);
    // 仅作「已过宿主鉴权」的兜底判据（社区版 Authorization / 企业版 cookie），不外发。
    const hostAuthorization = c.req.header('Authorization')?.trim();
    if (!session?.token && !hostAuthorization) {
      return c.json(
        {
          code: 401,
          error: 'KG_SESSION_REQUIRED',
          message: 'Unauthorized: missing host session',
        },
        401,
      );
    }

    // 租户：`X-Backend-Id` 只是「租户选择」，必须是已注册租户才可作为权威头下发，
    // 否则等于让浏览器指定任意租户访问上游（与 kb-connection 的口径一致）。
    const requestedTenant = c.req.header('X-Backend-Id')?.trim();
    const isTenantRegistered =
      deps.isTenantRegistered ?? ((id: string) => defaultTenantCheck(c, id));
    const tenantId = requestedTenant || session?.backendId || '0';
    if (requestedTenant && !isTenantRegistered(requestedTenant)) {
      return c.json(
        {
          code: 403,
          error: 'KG_TENANT_INVALID',
          message: `Tenant is not available: ${requestedTenant}`,
        },
        403,
      );
    }

    // 空间：必须是 `TYPE:id`，非法值显式 400，避免静默丢弃后退回默认空间。
    const space = c.req.header('X-Kg-Space')?.trim();
    if (space && !SPACE_PATTERN.test(space)) {
      return c.json(
        {
          code: 400,
          error: 'KG_INVALID_SPACE',
          message: 'X-Kg-Space must look like TYPE:id',
        },
        400,
      );
    }

    const breaker = breakerFor(tenantId);
    if (breaker.openUntil > now()) {
      logKgProxyError(
        { reason: 'breaker_open', prefix, tenant: tenantId, status: 503 },
        sink,
      );
      return unavailable(
        c,
        'kg upstream is cooling down after repeated failures',
      );
    }

    const configResult = configLoader();
    if (!configResult.ok) {
      logKgProxyError(
        {
          reason: 'misconfigured',
          prefix,
          tenant: tenantId,
          status: configResult.statusCode,
        },
        sink,
      );
      return c.json(
        {
          code: configResult.statusCode,
          error: configResult.error,
          message: configResult.message,
        },
        configResult.statusCode,
      );
    }

    const declaredLength = Number(c.req.header('Content-Length') ?? '0');
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_PROXY_BODY_BYTES
    ) {
      return c.json(
        {
          code: 413,
          error: 'PAYLOAD_TOO_LARGE',
          message: 'Request body exceeds 1MB limit',
        },
        413,
      );
    }

    let bufferedBody: Uint8Array | undefined;
    if (!READ_METHODS.has(c.req.method)) {
      try {
        bufferedBody = await readBodyWithLimit(
          c.req.raw,
          MAX_PROXY_BODY_BYTES,
        );
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          return c.json(
            {
              code: 413,
              error: 'PAYLOAD_TOO_LARGE',
              message: 'Request body exceeds 1MB limit',
            },
            413,
          );
        }
        console.error(
          `[kg] failed to read request body ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
        );
        return c.json(
          { code: 400, error: 'INVALID_BODY', message: 'Unreadable body' },
          400,
        );
      }
    }

    const clientRequestId = c.req.header('X-Request-Id')?.trim();
    const requestId =
      clientRequestId && REQUEST_ID_PATTERN.test(clientRequestId)
        ? clientRequestId
        : requestIdFactory();

    // 企业版必须能解析出 member（token 在上游校验）：解析不到即 401，绝不伪造身份；
    // 社区版/RAG 版本就无 member 概念，此时不下发 X-User-Id。
    const memberId = (await resolveMemberId(c))?.trim() || undefined;
    if (session?.authMode === 'intellect-enterprise' && !memberId) {
      return c.json(
        {
          code: 401,
          error: 'KG_SESSION_INVALID',
          message: 'Unauthorized: member cannot be resolved',
        },
        401,
      );
    }

    const headers = new Headers();
    const contentType = c.req.header('Content-Type');
    if (contentType) headers.set('Content-Type', contentType);
    const accept = c.req.header('Accept');
    if (accept) headers.set('Accept', accept);
    // 宿主身份（Cookie / Authorization）一律不透传：ONTOWEB 只信任 BFF 注入的头。
    if (space) {
      headers.set('X-Kg-Space', space);
    }
    headers.set('X-Tenant-Id', tenantId);
    if (memberId) {
      headers.set('X-User-Id', memberId);
    }
    headers.set('X-Request-Id', requestId);

    const query = c.req.url.includes('?') ? `?${c.req.url.split('?')[1]}` : '';
    const targetUrl = `${configResult.config.baseUrl}${upstreamPath}${query}`;

    const controller = new AbortController();
    let connectTimedOut = false;
    let readTimedOut = false;
    let clientAborted = false;
    const connectTimer = setTimeout(() => {
      connectTimedOut = true;
      controller.abort();
    }, CONNECT_TIMEOUT_MS);
    const readTimer = setTimeout(() => {
      readTimedOut = true;
      controller.abort();
    }, READ_TIMEOUT_MS);
    connectTimer.unref?.();
    readTimer.unref?.();
    const onClientAbort = () => {
      clientAborted = true;
      controller.abort();
    };
    c.req.raw.signal.addEventListener('abort', onClientAbort, { once: true });
    const cleanup = () => {
      clearTimeout(connectTimer);
      clearTimeout(readTimer);
      c.req.raw.signal.removeEventListener('abort', onClientAbort);
    };

    const init: RequestInit = {
      method: c.req.method,
      headers,
      signal: controller.signal,
    };
    if (bufferedBody) {
      init.body = bufferedBody as BodyInit;
    }

    let upstream: Response;
    try {
      upstream = await fetchImpl(targetUrl, init);
    } catch (err) {
      cleanup();
      if (clientAborted) {
        return new Response(null, { status: 499 });
      }
      if (!connectTimedOut && !readTimedOut) {
        console.error(
          `[kg] upstream error ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
        );
      }
      logKgProxyError(
        {
          reason: connectTimedOut
            ? 'connect_timeout'
            : readTimedOut
              ? 'read_timeout'
              : 'upstream_unreachable',
          prefix,
          tenant: tenantId,
          status: 503,
        },
        sink,
      );
      recordFailure(tenantId);
      return unavailable(c, 'kg upstream is unreachable');
    } finally {
      clearTimeout(connectTimer);
    }

    if (upstream.status >= 500) {
      logKgProxyError(
        {
          reason: 'upstream_5xx',
          prefix,
          tenant: tenantId,
          status: upstream.status,
        },
        sink,
      );
      recordFailure(tenantId);
    } else {
      recordSuccess(tenantId);
    }
    return streamWithCleanup(upstream, controller, cleanup);
  };

  routes.all('/kg/*', handler);
  routes.all('/api/bff/kg/*', handler);
  return routes;
}

export const kgRoutes = createKgRoutes();
