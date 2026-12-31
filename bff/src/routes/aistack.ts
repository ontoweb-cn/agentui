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
 * - 路径白名单：仅模型服务与 GPU 资源只读域（见 AISTACK_READ_POLICIES）；
 *   身份面、API Key、集群拓扑与 K8s proxy 不在 P0 白名单；SSH 公钥属敏感域，
 *   需显式 AISTACK_ALLOW_SENSITIVE=true；
 * - 鉴权：BFF 代持服务账号 API Key（`Authorization: Bearer sk-…`）注入上游；
 *   浏览器 Cookie / Authorization 不透传；终端用户身份以 `X-Aihub-User` 审计头
 *   记入 BFF 访问日志（上游不解析）。Key 按调用方全局角色分档：管理员/所有者
 *   使用 `AISTACK_ADMIN_API_KEY`（具备管理面权限），其余使用 `AISTACK_API_KEY`
 *   （只读）；未配置管理 Key 时回落到单一 Key，行为与此前一致。
 *   普通成员（member）仅可读，非 GET 写操作在 BFF 层直接 403。
 * - 连接 2s、普通读 60s、日志/导出 600s；连续失败 3 次后 30s 内快速失败
 *   （503 + Retry-After），熔断按租户隔离；请求体上限默认 10MB。
 * - P0 默认只读：除 `/v1/chat/completions` 推理 POST 外，写请求必须显式设置
 *   `AISTACK_ALLOW_WRITE=true`。
 */

import { Hono, type Context } from 'hono';
import { randomUUID } from 'node:crypto';

import { getAuthSession } from '../middleware/auth-session';
import type { AistackConfigResult } from '../services/aistack-config';
import {
  AISTACK_ADMIN_KEY_ROLES,
  loadAistackConfig,
  selectAistackApiKey,
} from '../services/aistack-config';
import {
  resolveMemberInfoFromContext,
  type MemberInfo,
} from '../services/member-id-resolver';
import { streamResponse } from '../utils/response';

const PREFIXES = ['/api/bff/aistack', '/aistack'] as const;
const READ_METHODS = new Set(['GET', 'HEAD']);
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const CONNECT_TIMEOUT_MS = 2_000;
const READ_TIMEOUT_MS = 60_000;
const LONG_READ_TIMEOUT_MS = 600_000;
const BREAKER_THRESHOLD = 3;
const BREAKER_COOLDOWN_MS = 30_000;
const RETRY_AFTER_SECONDS = '30';
const DEFAULT_MAX_BODY_BYTES = 10 * 1024 * 1024;
// 写操作与管理员 Key 同口径：仅全局 owner/admin 角色可修改 AIStack 资源。
// 普通成员（member/user）与只读角色（viewer/guest）一律 fail-closed 403。
const AISTACK_WRITE_ROLES = AISTACK_ADMIN_KEY_ROLES;
const SENSITIVE_PROVIDER_FIELD =
  /^(api[_-]?key|api[_-]?tokens?|token|password|secret|access[_-]?key|secret[_-]?key|credentials?)$/i;

interface AistackReadPolicy {
  prefix: string;
  sensitive?: boolean;
}

/**
 * P0a/P0b 只读策略。段边界匹配由 aistackPolicyForPath 保证，
 * 因此 `/v2/models-evil` 不会命中 `/v2/models`。
 */
const AISTACK_READ_POLICIES: readonly AistackReadPolicy[] = [
  { prefix: '/v1/models' },
  { prefix: '/v1/chat/completions' },
  { prefix: '/v2/dashboard' },
  { prefix: '/v2/usage' },
  { prefix: '/v2/models' },
  { prefix: '/v2/model-instances' },
  { prefix: '/v2/model-routes' },
  { prefix: '/v2/model-route-targets' },
  { prefix: '/v2/my-models' },
  { prefix: '/v2/draft-models' },
  { prefix: '/v2/model-files' },
  { prefix: '/v2/model-providers' },
  { prefix: '/v2/inference-backends' },
  { prefix: '/v2/pd-modes' },
  { prefix: '/v2/benchmarks' },
  { prefix: '/v2/benchmark-profiles' },
  { prefix: '/v2/cache-services' },
  { prefix: '/v2/cache-providers' },
  { prefix: '/v2/gpu-instances' },
  { prefix: '/v2/gpu-instance-types' },
  { prefix: '/v2/gpu-instance-type-flavors' },
  { prefix: '/v2/gpu-instance-templates' },
  { prefix: '/v2/gpu-instance-persistent-volumes' },
  { prefix: '/v2/gpu-instance-persistent-volume-types' },
  { prefix: '/v2/gpu-instance-ssh-public-keys', sensitive: true },
] as const;

const STREAMING_INFERENCE_PATHS = new Set(['/v1/chat/completions']);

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

function decodeAistackPath(path: string): string | undefined {
  try {
    const decoded = decodeURIComponent(path);
    if (
      decoded.includes('..') ||
      decoded.includes('\\') ||
      decoded.includes('//') ||
      /%(?:2e|2f|5c)/i.test(decoded)
    ) {
      return undefined;
    }
    return decoded;
  } catch {
    return undefined;
  }
}

function aistackPolicyForPath(
  upstreamPath: string,
): AistackReadPolicy | undefined {
  const decoded = decodeAistackPath(upstreamPath);
  if (!decoded) return undefined;
  return AISTACK_READ_POLICIES.find(({ prefix }) => {
    const root = prefix.replace(/\/+$/, '');
    return decoded === root || decoded.startsWith(`${root}/`);
  });
}

/** 白名单判定：段边界命中；敏感域默认关闭。 */
export function isAistackUpstreamAllowed(
  upstreamPath: string,
  options: { allowSensitive?: boolean } = {},
): boolean {
  const policy = aistackPolicyForPath(upstreamPath);
  return Boolean(policy && (!policy.sensitive || options.allowSensitive));
}

export function resolveAistackMaxBodyBytes(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = Number((env.AISTACK_MAX_BODY_BYTES ?? '').trim());
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_MAX_BODY_BYTES;
}

export function resolveAistackAllowWrite(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (env.AISTACK_ALLOW_WRITE ?? '').trim().toLowerCase() === 'true';
}

export function resolveAistackAllowSensitive(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return (env.AISTACK_ALLOW_SENSITIVE ?? '').trim().toLowerCase() === 'true';
}

/** 日志 follow 与模型导出允许最长 10 分钟，普通管理 API 仍为 60s。 */
export function resolveAistackReadTimeoutMs(upstreamPath: string): number {
  const decoded = decodeAistackPath(upstreamPath) ?? upstreamPath;
  return decoded.includes('/logs') || decoded.endsWith('/export')
    ? LONG_READ_TIMEOUT_MS
    : READ_TIMEOUT_MS;
}

/** 请求体超限（在访问上游之前抛出，413 可确定性返回）。 */
class BodyTooLargeError extends Error {
  constructor() {
    super('request body exceeds limit');
    this.name = 'BodyTooLargeError';
  }
}

type JsonRecord = Record<string, unknown>;

function asJsonRecord(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;
}

function managementResourceKind(
  method: string,
  upstreamPath: string,
): 'provider' | 'cache' | undefined {
  if (method !== 'PUT') return undefined;
  if (/^\/v2\/model-providers\/[^/]+$/.test(upstreamPath)) return 'provider';
  if (/^\/v2\/cache-services\/[^/]+$/.test(upstreamPath)) return 'cache';
  return undefined;
}

function isSensitiveManagementRead(
  method: string,
  upstreamPath: string,
): 'provider' | 'cache' | undefined {
  if (!READ_METHODS.has(method)) return undefined;
  const policy = aistackPolicyForPath(upstreamPath);
  if (!policy) return undefined;
  if (policy.prefix === '/v2/model-providers') return 'provider';
  if (policy.prefix === '/v2/cache-services') return 'cache';
  return undefined;
}

function findFirstResourceRecord(value: unknown): JsonRecord | undefined {
  if (Array.isArray(value)) {
    return value.map(asJsonRecord).find(Boolean);
  }
  const record = asJsonRecord(value);
  if (!record) return undefined;
  for (const key of ['data', 'item', 'result', 'record']) {
    const nested = record[key];
    if (Array.isArray(nested)) {
      const match = nested.map(asJsonRecord).find(Boolean);
      if (match) return match;
    }
    const nestedRecord = asJsonRecord(nested);
    if (nestedRecord) {
      const match = findFirstResourceRecord(nestedRecord);
      if (match) return match;
    }
  }
  return record;
}

function sanitizeProviderTree(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeProviderTree);
  const record = asJsonRecord(value);
  if (!record) return value;
  const result: JsonRecord = {};
  for (const [key, item] of Object.entries(record)) {
    if (SENSITIVE_PROVIDER_FIELD.test(key)) continue;
    result[key] = sanitizeProviderTree(item);
  }
  return result;
}

function sanitizeCacheTree(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeCacheTree);
  const record = asJsonRecord(value);
  if (!record) return value;
  const result: JsonRecord = {};
  for (const [key, item] of Object.entries(record)) {
    if (key === 'config') {
      const config = asJsonRecord(item);
      result[key] = config
        ? Object.fromEntries(
            Object.keys(config).map((name) => [name, '[redacted]']),
          )
        : {};
      continue;
    }
    result[key] = sanitizeCacheTree(item);
  }
  return result;
}

function sanitizeManagementResponse(
  kind: 'provider' | 'cache',
  body: unknown,
): unknown {
  return kind === 'provider'
    ? sanitizeProviderTree(body)
    : sanitizeCacheTree(body);
}

function responseHeadersWithoutBodyMetadata(headers: Headers): Headers {
  const sanitized = new Headers(headers);
  sanitized.delete('content-length');
  sanitized.delete('content-encoding');
  sanitized.delete('set-cookie');
  sanitized.delete('set-cookie2');
  return sanitized;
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
  resolveMemberInfo?: (c: Context) => Promise<MemberInfo | undefined>;
  /** 租户是否已在 BackendStore 注册（默认为读取 context 中的 backendStore）。 */
  isTenantRegistered?: (tenantId: string) => boolean;
  fetchImpl?: typeof fetch;
  now?: () => number;
  requestIdFactory?: () => string;
  maxBodyBytes?: number;
  allowWrite?: boolean;
  allowSensitive?: boolean;
  /** 访问日志出口（默认 console 结构化行；测试注入）。 */
  accessLog?: (line: string) => void;
}

let cachedConfig: AistackConfigResult | undefined;

function defaultConfigLoader(): AistackConfigResult {
  cachedConfig ??= loadAistackConfig();
  return cachedConfig;
}

/**
 * 配置中心 P1：系统服务页保存 aistack 配置后调用，使代理下次请求重读解析层。
 * 只失效进程内缓存；vault/注册表是唯一持久层（评审 R6 连带失效的一部分）。
 */
export function invalidateAistackRouteConfigCache(): void {
  cachedConfig = undefined;
}

interface BreakerState {
  failures: number;
  openUntil: number;
}

export function createAistackRoutes(deps: AistackRouteDeps = {}): Hono {
  const configLoader = deps.configLoader ?? defaultConfigLoader;
  const resolveMemberInfo =
    deps.resolveMemberInfo ?? ((c: Context) => resolveMemberInfoFromContext(c));
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  const requestIdFactory = deps.requestIdFactory ?? randomUUID;
  const maxBodyBytes = deps.maxBodyBytes ?? resolveAistackMaxBodyBytes();
  const allowWrite = deps.allowWrite ?? resolveAistackAllowWrite();
  const allowSensitive = deps.allowSensitive ?? resolveAistackAllowSensitive();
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

    const decodedPath = decodeAistackPath(c.req.path);
    if (!decodedPath) {
      return c.json(
        {
          code: 400,
          error: 'INVALID_PATH',
          message: 'Path traversal not allowed',
        },
        400,
      );
    }
    if (!isAistackUpstreamAllowed(upstreamPath, { allowSensitive })) {
      const policy = aistackPolicyForPath(upstreamPath);
      if (policy?.sensitive && !allowSensitive) {
        accessLog(
          JSON.stringify({
            event: 'aistack.proxy.denied',
            method: c.req.method,
            path: upstreamPath,
            status: 403,
            reason: 'sensitive_disabled',
          }),
        );
        return c.json(
          {
            code: 403,
            error: 'AISTACK_SENSITIVE_DISABLED',
            message: 'Sensitive aistack APIs are disabled',
          },
          403,
        );
      }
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

    const memberInfo = await resolveMemberInfo(c);
    const memberId = memberInfo?.memberId?.trim() || undefined;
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

    const isInferencePost =
      c.req.method === 'POST' && upstreamPath === '/v1/chat/completions';
    if (!READ_METHODS.has(c.req.method) && !isInferencePost && !allowWrite) {
      accessLog(
        JSON.stringify({
          event: 'aistack.proxy.denied',
          method: c.req.method,
          path: upstreamPath,
          status: 403,
          tenant: tenantId,
          user: memberId ?? 'anonymous',
          reason: 'write_disabled',
        }),
      );
      return c.json(
        {
          code: 403,
          error: 'AISTACK_WRITE_DISABLED',
          message: 'Aistack write operations are disabled',
        },
        403,
      );
    }
    if (!READ_METHODS.has(c.req.method) && !isInferencePost && session) {
      const role = memberInfo?.role?.trim().toLowerCase();
      if (
        (role && !AISTACK_WRITE_ROLES.has(role)) ||
        (session.authMode === 'intellect-enterprise' && !role)
      ) {
        accessLog(
          JSON.stringify({
            event: 'aistack.proxy.denied',
            method: c.req.method,
            path: upstreamPath,
            status: 403,
            tenant: tenantId,
            user: memberId ?? 'anonymous',
            role: role ?? 'unknown',
            reason: 'write_role_denied',
          }),
        );
        return c.json(
          {
            code: 403,
            error: 'AISTACK_WRITE_FORBIDDEN',
            message: 'The current role cannot modify AIStack resources',
          },
          403,
        );
      }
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

    // 角色化 Key 池：管理员/所有者走管理面 Key，其余走只读 Key；
    // 未配置 AISTACK_ADMIN_API_KEY 时两者相同（保持单 Key 行为）。
    const { apiKey, tier: keyTier } = selectAistackApiKey(
      configResult.config,
      memberInfo?.role,
    );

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

    const preservationKind = managementResourceKind(c.req.method, upstreamPath);
    if (preservationKind && bufferedBody) {
      const decoder = new TextDecoder();
      const encoder = new TextEncoder();
      let payload: JsonRecord | undefined;
      try {
        payload = asJsonRecord(JSON.parse(decoder.decode(bufferedBody)));
      } catch {
        payload = undefined;
      }
      const needsPreservedProviderToken =
        preservationKind === 'provider' &&
        (!Array.isArray(payload?.api_tokens) ||
          payload.api_tokens.length === 0);
      const needsPreservedCacheConfig =
        preservationKind === 'cache' &&
        payload !== undefined &&
        !Object.prototype.hasOwnProperty.call(payload, 'config');

      if (
        payload &&
        (needsPreservedProviderToken || needsPreservedCacheConfig)
      ) {
        const readController = new AbortController();
        const readTimer = setTimeout(
          () => readController.abort(),
          READ_TIMEOUT_MS,
        );
        readTimer.unref?.();
        try {
          const readHeaders = new Headers({
            Accept: 'application/json',
            Authorization: `Bearer ${apiKey}`,
            'X-Request-Id': requestId,
          });
          const currentResponse = await fetchImpl(
            `${configResult.config.baseUrl}${upstreamPath}`,
            {
              method: 'GET',
              headers: readHeaders,
              signal: readController.signal,
            },
          );
          if (!currentResponse.ok) {
            throw new Error(
              `current resource read failed: ${currentResponse.status}`,
            );
          }
          const currentText = await currentResponse.text();
          const current = findFirstResourceRecord(JSON.parse(currentText));
          if (!current) {
            throw new Error('current resource payload is empty');
          }
          if (
            needsPreservedProviderToken &&
            Object.prototype.hasOwnProperty.call(current, 'api_tokens')
          ) {
            payload.api_tokens = current.api_tokens;
          }
          if (
            needsPreservedCacheConfig &&
            Object.prototype.hasOwnProperty.call(current, 'config')
          ) {
            payload.config = current.config;
          }
          bufferedBody = encoder.encode(JSON.stringify(payload));
        } catch (err) {
          console.error(
            `[aistack] failed to preserve credentials for ${c.req.method} ${upstreamPath}: ${(err as Error).message}`,
          );
          return c.json(
            {
              code: 502,
              error: 'AISTACK_PRESERVE_FAILED',
              message: 'Failed to preserve the current resource credentials',
            },
            502,
          );
        } finally {
          clearTimeout(readTimer);
        }
      }
    }

    const headers = new Headers();
    const contentType = c.req.header('Content-Type');
    if (contentType) headers.set('Content-Type', contentType);
    const accept = c.req.header('Accept');
    if (accept) headers.set('Accept', accept);
    // 宿主身份（Cookie / Authorization）一律不透传；上游鉴权 = 按角色选中的服务账号 Key。
    headers.set('Authorization', `Bearer ${apiKey}`);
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
        }, resolveAistackReadTimeoutMs(upstreamPath));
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
        role: memberInfo?.role ?? 'unknown',
        keyTier,
        requestId,
      }),
    );

    const sensitiveReadKind = isSensitiveManagementRead(
      c.req.method,
      upstreamPath,
    );
    if (sensitiveReadKind) {
      const headersWithoutBodyMetadata = responseHeadersWithoutBodyMetadata(
        upstream.headers,
      );
      try {
        const text = await upstream.text();
        const parsed = JSON.parse(text);
        cleanup();
        return new Response(
          JSON.stringify(sanitizeManagementResponse(sensitiveReadKind, parsed)),
          {
            status: upstream.status,
            statusText: upstream.statusText,
            headers: headersWithoutBodyMetadata,
          },
        );
      } catch {
        cleanup();
        return new Response(null, {
          status: 502,
          statusText: 'Invalid upstream JSON',
        });
      }
    }

    return streamWithCleanup(upstream, controller, cleanup);
  };

  routes.all('/aistack/*', handler);
  routes.all('/api/bff/aistack/*', handler);
  return routes;
}

export const aistackRoutes = createAistackRoutes();
