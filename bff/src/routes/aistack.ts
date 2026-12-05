/**
 * AIStack（GPUStack 内部 fork）同源代理路由（内置模块 aistack）。
 *
 * 前端 `/api/bff/aistack/*`（Vite rewrite 后为 `/aistack/*`）
 * → `${AISTACK_BASE_URL}/v2/*`（管理面）与 `/v1/*`（推理面；
 * baseUrl 可含子路径 base_path）。
 *
 * 覆盖需求表「模型中心/我的模型/外部模型」域：模型部署/目录/路由(上下架)/
 * 实例(日志)/文件/提供商(外部模型+test 调试)/评测(部署预检)/基准(性能)/用量。
 *
 * 安全与稳定性约束（对齐 kg/tgc-aihub 代理模式）：
 * - 路径白名单：仅模型管理域前缀（见 UPSTREAM_WHITELIST）；资源面（clusters/
 *   workers/gpu-devices/cloud-credentials）、身份面（users/organizations/auth）
 *   与 API Key 管理一律不在白名单——服务账号 Key 不暴露给前端，用户级 Key
 *   代发属演进路径（专用端点），不透传；
 * - 鉴权：BFF 代持服务账号 API Key（`Authorization: Bearer sk-…`）注入上游；
 *   浏览器 Cookie / Authorization 不透传；终端用户身份以 `X-Aihub-User` 审计头
 *   记入 BFF 访问日志（上游不解析）；
 * - 连接 2s、读 60s；连续失败 3 次后 30s 内快速失败（503 + Retry-After），
 *   熔断按租户隔离；请求体上限默认 10MB（`AISTACK_MAX_BODY_BYTES` 可调）。
 */

import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import type { AistackConfigResult } from '../services/aistack-config';
import { loadAistackConfig } from '../services/aistack-config';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import { streamResponse } from '../utils/response';

const PREFIXES = ['/api/bff/aistack', '/aistack'] as const;
const READ_METHODS = new Set(['GET', 'HEAD']);
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const CONNECT_TIMEOUT_MS = 2_000;
const READ_TIMEOUT_MS = 60_000;
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 30_000;
const RETRY_AFTER_SECONDS = '30';
const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024;

/**
 * 模型管理域白名单（需求对照：tgc-aihub-web 仓 docs/aistack-integration.md §3）。
 * 资源面/身份面/api-keys 不开放（服务账号模式下 api-keys 透传=泄露服务账号）。
 */
const UPSTREAM_WHITELIST = [
  '/v1/models',
  '/v1/chat/completions',
  '/v2/models',
  '/v2/model-instances',
  '/v2/model-sets',
  '/v2/model-routes',
  '/v2/model-route-targets',
  '/v2/my-models',
  '/v2/model-files',
  '/v2/model-providers',
  '/v2/draft-models',
  '/v2/inference-backends',
  '/v2/pd-modes',
  '/v2/model-evaluations',
  '/v2/benchmarks',
  '/v2/benchmark-profiles',
  '/v2/usage',
] as const;

const STREAMING_INFERENCE_PATHS = new Set([
  '/v1/chat/completions',
]);

/** `/api/bff/aistack/v2/models` → `/v2/models`。 */
export function resolveAistackUpstreamPath(path: string): string | undefined {
  const prefix = PREFIXES.find(
    (item) => path === item || path.startsWith(`${item}/`),
  );
  if (!prefix) {
    return undefined;
  }
  return path.slice(prefix.length) || '/';
}

/** 白名单判定：前缀命中即放行（精确根也放行）。 */
export function isAistackUpstreamAllowed(upstreamPath: string): boolean {
  return UPSTREAM_WHITELIST.some((prefix) => {
    const root = prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
    return upstreamPath === root || upstreamPath.startsWith(prefix);
  });
}

export function resolveAistackMaxBodyBytes(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = Number((env.AISTACK_MAX_BODY_BYTES ?? '').trim());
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

export interface AistackRouteDeps {
  configLoader?: () => AistackConfigResult;
  resolveMemberId?: (c: Context) => Promise<string | undefined>;
  /** 租户是否已在 BackendStore 注册（默认为读取 context 中的 backendStore）。 */
  isTenantRegistered?: (tenantId: string) => boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
  requestIdFactory?: () => string;
  maxBodyBytes?: number;
  /** 访问日志出口（默认 console 结构化行；测试注入）。 */
  accessLog?: (line: string) => void;
}

let cachedConfig: AistackConfigResult | undefined;

function defaultConfigLoader(): AistackConfigResult {
  cachedConfig ??= loadAistackConfig();
  return cachedConfig;
}

interface BreakerState {
  failures: number;
  openUntil: number;
}

export function createAistackRoutes(deps: AistackRouteDeps = {}): Hono {
  const configLoader = deps.configLoader ?? defaultConfigLoader;
  const resolveMemberId =
    deps.resolveMemberId ??
    (async (c) => (await resolveMemberInfoFromContext(c))?.memberId);
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const requestIdFactory = deps.requestIdFactory ?? randomUUID;
  const maxBodyBytes = deps.maxBodyBytes ?? resolveAistackMaxBodyBytes();
  const accessLog = deps.accessLog ?? ((line) => console.log(line));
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
    c.json({ code: 503, error: 'AISTACK_UNAVAILABLE', message }, 503, {
      'Retry-After': RETRY_AFTER_SECONDS,
    });

  const handler = async (c: Context) => {
    const upstreamPath = resolveAistackUpstreamPath(c.req.path);
    if (upstreamPath === undefined) {
      return c.json(
        { code: 404, error: 'NOT_FOUND', message: 'Unknown aistack path' },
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
    if (!isAistackUpstreamAllowed(upstreamPath)) {
      return c.json(
        {
          code: 404,
          error: 'NOT_FOUND',
          message: 'Path is not exposed by the aistack proxy',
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
          error: 'AISTACK_SESSION_REQUIRED',
          message: 'Unauthorized: missing host session',
        },
        401,
      );
    }

    // 租户：`X-Backend-Id` 只是「租户选择」，必须是已注册租户才可作为权威上下文，
    // 否则等于让浏览器指定任意租户访问上游（与 kg/tgc-aihub 代理口径一致）。
    const requestedTenant = c.req.header('X-Backend-Id')?.trim();
    const isTenantRegistered =
      deps.isTenantRegistered ?? ((id: string) => defaultTenantCheck(c, id));
    const tenantId = requestedTenant || session?.backendId || '0';
    if (requestedTenant && !isTenantRegistered(requestedTenant)) {
      return c.json(
        {
          code: 403,
          error: 'AISTACK_TENANT_INVALID',
          message: `Tenant is not available: ${requestedTenant}`,
        },
        403,
      );
    }

    const breaker = breakerFor(tenantId);
    if (breaker.openUntil > now()) {
      return unavailable(
        c,
        'aistack upstream is cooling down after repeated failures',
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
    if (Number.isFinite(declaredLength) && declaredLength > maxBodyBytes) {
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
          `[aistack] failed to read request body ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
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

    // 终端用户身份：仅用于 BFF 侧审计日志与追踪，不作为上游凭证。
    const memberId = (await resolveMemberId(c))?.trim() || undefined;
    if (session?.authMode === 'intellect-enterprise' && !memberId) {
      return c.json(
        {
          code: 401,
          error: 'AISTACK_SESSION_INVALID',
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
    // 宿主身份（Cookie / Authorization）一律不透传；上游鉴权 = 服务账号 API Key。
    headers.set('Authorization', `Bearer ${configResult.config.apiKey}`);
    headers.set('X-Request-Id', requestId);

    const query = c.req.url.includes('?') ? `?${c.req.url.split('?')[1]}` : '';
    const targetUrl = `${configResult.config.baseUrl}${upstreamPath}${query}`;

    const controller = new AbortController();
    const isStreamingInference = STREAMING_INFERENCE_PATHS.has(upstreamPath);
    let connectTimedOut = false;
    let readTimedOut = false;
    let clientAborted = false;
    const connectTimer = setTimeout(() => {
      connectTimedOut = true;
      controller.abort();
    }, CONNECT_TIMEOUT_MS);
    const readTimer = isStreamingInference
      ? undefined
      : setTimeout(() => {
          readTimedOut = true;
          controller.abort();
        }, READ_TIMEOUT_MS);
    connectTimer.unref?.();
    readTimer?.unref?.();
    const onClientAbort = () => {
      clientAborted = true;
      controller.abort();
    };
    c.req.raw.signal.addEventListener('abort', onClientAbort, { once: true });
    const cleanup = () => {
      clearTimeout(connectTimer);
      if (readTimer !== undefined) clearTimeout(readTimer);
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
          `[aistack] upstream error ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
        );
      }
      recordFailure(tenantId);
      return unavailable(c, 'aistack upstream is unreachable');
    } finally {
      clearTimeout(connectTimer);
    }

    if (upstream.status >= 500) {
      recordFailure(tenantId);
    } else {
      recordSuccess(tenantId);
    }

    // 访问审计（模型管理域写操作全量留痕；读操作低频记录）。
    // 上游计费/用量本体由 AIStack /v2/usage 承载，这里只补「谁在门户侧操作」。
    accessLog(
      JSON.stringify({
        event: 'aistack.proxy',
        method: c.req.method,
        path: upstreamPath,
        status: upstream.status,
        tenant: tenantId,
        user: memberId ?? 'anonymous',
        requestId,
      }),
    );

    return streamWithCleanup(upstream, controller, cleanup);
  };

  routes.all('/aistack/*', handler);
  routes.all('/api/bff/aistack/*', handler);
  return routes;
}

export const aistackRoutes = createAistackRoutes();
