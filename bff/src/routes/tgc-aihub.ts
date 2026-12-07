/**
 * tgc-aihub（AI 中台）同源代理路由（内置模块 tgc-aihub，P1 管道）。
 *
 * 前端 `/api/bff/tgc-aihub/*`（Vite rewrite 后为 `/tgc-aihub/*`）
 * → `${TGC_AIHUB_BASE_URL}/*`（上游 = tgc-aihub-backend Go 工程，P2b 起建设）。
 *
 * 安全与稳定性约束（对齐 kg 代理 §3.5/§6 模式）：
 * - 路径白名单：仅 `/api/v1/**`（tgc-aihub-backend 版本化 API），其余一律 404；
 *   拒绝 `..`/`\`/绝对 URL；
 * - 不转发浏览器 Cookie；身份由 BFF 注入 `X-Tenant-Id` / `X-User-Id`：
 *   `X-Backend-Id` 只作「租户选择」，必须是已注册租户（未注册 403），不得据其越权；
 *   企业版必须能解析出 member，否则 401，绝不伪造 `X-User-Id`；
 * - 连接 2s、读 60s；连续失败 3 次后 30s 内快速失败（503 + Retry-After），
 *   熔断按租户隔离，避免单租户故障放大到全部租户；
 * - 请求体上限默认 10MB（`TGC_AIHUB_MAX_BODY_BYTES` 可调），超限在访问上游前 413。
 *
 * 上游鉴权：tgc-aihub-backend 部署在集群内网，只信任 BFF 注入的租户/用户头；
 * BFF 不把宿主 Authorization（RAG JWT / imt_token）泄露给上游。
 */

import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import type { TgcAihubConfigResult } from '../services/tgc-aihub-config';
import { loadTgcAihubConfig } from '../services/tgc-aihub-config';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import { streamResponse } from '../utils/response';

const PREFIXES = ['/api/bff/tgc-aihub', '/tgc-aihub'] as const;
const READ_METHODS = new Set(['GET', 'HEAD']);
// tgc-aihub-backend 全部业务 API 固定挂载在 /api/v1 前缀下（Go 侧路由契约）
const API_PREFIX = '/api/v1/';
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const CONNECT_TIMEOUT_MS = 2_000;
const READ_TIMEOUT_MS = 60_000;
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 30_000;
const RETRY_AFTER_SECONDS = '30';
const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024;

/** `/api/bff/tgc-aihub/api/v1/datasets` → `/api/v1/datasets`。 */
export function resolveTgcAihubUpstreamPath(path: string): string | undefined {
  const prefix = PREFIXES.find(
    (item) => path === item || path.startsWith(`${item}/`),
  );
  if (!prefix) {
    return undefined;
  }
  return path.slice(prefix.length) || '/';
}

/** 白名单判定：仅版本化 API 前缀（精确根也放行）。 */
export function isTgcAihubUpstreamAllowed(upstreamPath: string): boolean {
  const root = API_PREFIX.slice(0, -1);
  return upstreamPath === root || upstreamPath.startsWith(API_PREFIX);
}

export function resolveTgcAihubMaxBodyBytes(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = Number((env.TGC_AIHUB_MAX_BODY_BYTES ?? '').trim());
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_BODY_BYTES;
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
 * 上限整段缓冲的内存占用有界；流式转发在上游已返回响应头后无法补发 413。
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
 * 读超时依赖 AbortController：60s 到点后上游流被中断。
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

export interface TgcAihubRouteDeps {
  configLoader?: () => TgcAihubConfigResult;
  resolveMemberId?: (c: Context) => Promise<string | undefined>;
  /**
   * 解析当前 member 的 role（owner|admin|member），用于注入 X-User-Role。
   * X8：tgc-aihub-backend 的管理员判定依赖该头；缺失即视为普通用户（fail-closed）。
   */
  resolveMemberRole?: (c: Context) => Promise<string | undefined>;
  /** 租户是否已在 BackendStore 注册（默认为读取 context 中的 backendStore）。 */
  isTenantRegistered?: (tenantId: string) => boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
  requestIdFactory?: () => string;
  maxBodyBytes?: number;
}

/** intellect-team member role 白名单（与后端 middleware 的 admin/owner 判定对齐）。 */
const VALID_MEMBER_ROLES = new Set(['owner', 'admin', 'member', 'viewer']);
/** 任务写操作的服务端边界路径（前端 canCreateJobs 只是 UI 门控）。 */
const TASK_WRITE_PATH = /^\/api\/v1\/tasks(?:\/|$)/;

let cachedConfig: TgcAihubConfigResult | undefined;

function defaultConfigLoader(): TgcAihubConfigResult {
  cachedConfig ??= loadTgcAihubConfig();
  return cachedConfig;
}

interface BreakerState {
  failures: number;
  openUntil: number;
}

export function createTgcAihubRoutes(deps: TgcAihubRouteDeps = {}): Hono {
  const configLoader = deps.configLoader ?? defaultConfigLoader;
  const resolveMemberId =
    deps.resolveMemberId ??
    (async (c) => (await resolveMemberInfoFromContext(c))?.memberId);
  // X8：同一个 /api/members/me 调用（共享 60s 缓存）已带 role，无需额外请求。
  const resolveMemberRole =
    deps.resolveMemberRole ??
    (async (c) => (await resolveMemberInfoFromContext(c))?.role);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const requestIdFactory = deps.requestIdFactory ?? randomUUID;
  const maxBodyBytes = deps.maxBodyBytes ?? resolveTgcAihubMaxBodyBytes();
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
    c.json({ code: 503, error: 'TGC_AIHUB_UNAVAILABLE', message }, 503, {
      'Retry-After': RETRY_AFTER_SECONDS,
    });

  const handler = async (c: Context) => {
    const upstreamPath = resolveTgcAihubUpstreamPath(c.req.path);
    if (upstreamPath === undefined) {
      return c.json(
        { code: 404, error: 'NOT_FOUND', message: 'Unknown tgc-aihub path' },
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
    if (!isTgcAihubUpstreamAllowed(upstreamPath)) {
      return c.json(
        {
          code: 404,
          error: 'NOT_FOUND',
          message: 'Path is not exposed by the tgc-aihub proxy',
        },
        404,
      );
    }

    const session = getAuthSession(c);
    // 仅作「已过宿主鉴权」的兜底判据（社区版 Authorization / 企业版 cookie），不外发。
    const hostAuthorization = c.req.header('Authorization')?.trim();
    if (!session?.token && !hostAuthorization) {
      return c.json(
        {
          code: 401,
          error: 'TGC_AIHUB_SESSION_REQUIRED',
          message: 'Unauthorized: missing host session',
        },
        401,
      );
    }

    // 租户：`X-Backend-Id` 只是「租户选择」，必须是已注册租户才可作为权威头下发，
    // 否则等于让浏览器指定任意租户访问上游（与 kg 代理的口径一致）。
    const requestedTenant = c.req.header('X-Backend-Id')?.trim();
    const isTenantRegistered =
      deps.isTenantRegistered ?? ((id: string) => defaultTenantCheck(c, id));
    const tenantId = requestedTenant || session?.backendId || '0';
    if (requestedTenant && !isTenantRegistered(requestedTenant)) {
      return c.json(
        {
          code: 403,
          error: 'TGC_AIHUB_TENANT_INVALID',
          message: `Tenant is not available: ${requestedTenant}`,
        },
        403,
      );
    }

    const breaker = breakerFor(tenantId);
    if (breaker.openUntil > now()) {
      return unavailable(
        c,
        'tgc-aihub upstream is cooling down after repeated failures',
      );
    }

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

    const declaredLength = Number(c.req.header('Content-Length') ?? '0');
    if (
      Number.isFinite(declaredLength) &&
      declaredLength > maxBodyBytes
    ) {
      return c.json(
        {
          code: 413,
          error: 'PAYLOAD_TOO_LARGE',
          message: `Request body exceeds ${maxBodyBytes} bytes limit`,
        },
        413,
      );
    }

    let bufferedBody: Uint8Array | undefined;
    if (!READ_METHODS.has(c.req.method)) {
      try {
        bufferedBody = await readBodyWithLimit(c.req.raw, maxBodyBytes);
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          return c.json(
            {
              code: 413,
              error: 'PAYLOAD_TOO_LARGE',
              message: `Request body exceeds ${maxBodyBytes} bytes limit`,
            },
            413,
          );
        }
        console.error(
          `[tgc-aihub] failed to read request body ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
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
          error: 'TGC_AIHUB_SESSION_INVALID',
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
    // 宿主身份（Cookie / Authorization）一律不透传：tgc-aihub-backend 只信任 BFF 注入的头。
    headers.set('X-Tenant-Id', tenantId);
    if (memberId) {
      headers.set('X-User-Id', memberId);
    }
    // X8：管理员判定依赖该头。仅透传白名单值，避免把上游任意字符串带进后端；
    // 解析不到即不下发（后端按普通用户处理），绝不从客户端取。
    const memberRole = (await resolveMemberRole(c))?.trim().toLowerCase();
    if (memberRole && VALID_MEMBER_ROLES.has(memberRole)) {
      headers.set('X-User-Role', memberRole);
    }
    // 任务写操作仅 admin/owner 放行（企业版）。前端权限收紧可被绕过 UI 直调，
    // 服务端必须同样拦截；社区版无 member 概念，维持原有透传。
    if (
      session?.authMode === 'intellect-enterprise' &&
      !READ_METHODS.has(c.req.method) &&
      TASK_WRITE_PATH.test(upstreamPath) &&
      memberRole !== 'admin' &&
      memberRole !== 'owner'
    ) {
      return c.json(
        {
          code: 403,
          error: 'TGC_AIHUB_FORBIDDEN',
          message: '任务写操作需要管理员权限',
        },
        403,
      );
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
          `[tgc-aihub] upstream error ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
        );
      }
      recordFailure(tenantId);
      return unavailable(c, 'tgc-aihub upstream is unreachable');
    } finally {
      clearTimeout(connectTimer);
    }

    if (upstream.status >= 500) {
      recordFailure(tenantId);
    } else {
      recordSuccess(tenantId);
    }
    return streamWithCleanup(upstream, controller, cleanup);
  };

  routes.all('/tgc-aihub/*', handler);
  routes.all('/api/bff/tgc-aihub/*', handler);
  return routes;
}

export const tgcAihubRoutes = createTgcAihubRoutes();
