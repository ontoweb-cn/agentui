/**
 * IMT 会话验证中间件(审计缺陷 A 修复)。
 *
 * 背景:authMiddleware 企业模式只验证 imt_token cookie **存在性**;
 * 真实验证原先仅存在于 /auth/me(调 gateway /api/members/me)。数据与
 * 管理路由(/proxy /capabilities /admin/* /canvas /agents)可被任意
 * 伪造 cookie 旁路,而其上游调用携带服务端凭证,上游无法识别用户——
 * 实测垃圾 cookie 可达 capabilities 与后端管理面。
 *
 * 行为:
 * - 社区模式(flag 关闭)直通——社区版鉴权靠透传的用户 JWT 由 RAG 上游验证;
 * - 豁免路径:/admin/wizard/*(首次安装无会话)与 /proxy/v1/system/config
 *   (公开),与 authMiddleware 的公开清单对齐;
 * - 验证:调 enterprise backend 的 GET /api/members/me(Bearer member token),
 *   结果缓存 60s(有效)/10s(无效)——控制 gateway 往返频率;权限回收的
 *   生效窗口 ≤60s;
 * - gateway 不可达:fail-closed 502(与 /auth/me 行为一致——认证源不可用
 *   时拒绝,尤其保护 /admin/* 变更面)。
 */
import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';

import { resolveAuthMode } from '../services/auth-mode';
import { AUTH_COOKIE_NAME } from '../types/auth';
import { isImtCanvasAgentsEnabled } from '../utils/feature-flags';

/** 与 authMiddleware 的公开路径保持同步(此处只列需豁免本中间件的)。 */
const EXEMPT_PREFIXES = ['/admin/wizard'];
const EXEMPT_PATHS = new Set(['/proxy/v1/system/config']);

const VALID_TTL_MS = 60_000;
const INVALID_TTL_MS = 10_000;
const CACHE_MAX = 1_000;

interface CacheEntry {
  valid: boolean;
  expires: number;
}

const verdictCache = new Map<string, CacheEntry>();

/**
 * 本地撤销标记（4.4.27 评审加固）：登出时即使上游 logout 失败/网络异常，
 * 也把该 token 记入短时黑名单（24h，与 imt cookie maxAge 对齐），
 * 保证同一 token 在 BFF 侧立即 401 且不会因上游未吊销而复活。
 */
const revokedTokens = new Map<string, number>();
const REVOKED_TTL_MS = 24 * 60 * 60 * 1000;

/** 本地标记 token 已撤销。 */
export function revokeImtSessionLocally(token: string): void {
  if (!token) return;
  revokedTokens.set(token, Date.now() + REVOKED_TTL_MS);
}

/** 是否已被本地标记撤销。 */
export function isImtSessionRevoked(token: string): boolean {
  if (!token) return false;
  const expiresAt = revokedTokens.get(token);
  if (!expiresAt) return false;
  if (Date.now() >= expiresAt) {
    revokedTokens.delete(token);
    return false;
  }
  return true;
}

/** 测试辅助:清空验证缓存与本地撤销标记。 */
export function clearImtSessionCache(): void {
  verdictCache.clear();
  revokedTokens.clear();
}

/**
 * 按 token 失效会话校验缓存（4.4.27 会议撤销一致性）。
 * key 形如 `${baseUrl}|${token}`；登出 / auth/me 401 时调用，
 * 使已撤销 token 立即失效而不是等待 60s 正向缓存过期。
 */
export function invalidateImtSessionToken(token: string): void {
  if (!token) return;
  const suffix = `|${token}`;
  for (const key of Array.from(verdictCache.keys())) {
    if (key.endsWith(suffix)) {
      verdictCache.delete(key);
    }
  }
}

function cacheGet(key: string): boolean | undefined {
  const entry = verdictCache.get(key);
  if (!entry) {
    return undefined;
  }
  if (Date.now() > entry.expires) {
    verdictCache.delete(key);
    return undefined;
  }
  return entry.valid;
}

function cacheSet(key: string, valid: boolean): void {
  if (verdictCache.size >= CACHE_MAX) {
    const oldest = verdictCache.keys().next().value;
    if (oldest !== undefined) {
      verdictCache.delete(oldest);
    }
  }
  verdictCache.set(key, {
    valid,
    expires: Date.now() + (valid ? VALID_TTL_MS : INVALID_TTL_MS),
  });
}

export type ImtTokenVerdict = 'valid' | 'invalid' | 'unreachable';

/**
 * 调 enterprise backend 验证 member token。fetchImpl 可注入(单测)。
 * 非 401/403 的失败(5xx/网络)归为 unreachable——由调用方 fail-closed。
 */
export async function validateImtToken(
  token: string,
  baseUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ImtTokenVerdict> {
  try {
    const resp = await fetchImpl(
      `${baseUrl.replace(/\/$/, '')}/api/members/me`,
      {
        headers: { Authorization: `Bearer ${token}` },
        // 网关静默丢包(主机宕机不拒连)时 fetch 会无限悬挂,fail-closed
        // 退化为 fail-hang;5s 超时归入 unreachable(与 tenant-validator 对齐)
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (resp.ok) {
      return 'valid';
    }
    if (resp.status === 401 || resp.status === 403) {
      return 'invalid';
    }
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
}

/**
 * 解析用于会话校验的 enterprise 实例 endpoint。
 * 优选"就绪"(token 已加载)实例——listConfigs 含 token 未就绪的残留配置,
 * 对陈旧实例校验会把合法 admin 误判 401;无就绪实例时回退首个配置
 * (token 未就绪仍可reachable,只是没人用它的 admin token)。
 */
export function resolveEnterpriseBaseUrl(c: Context): string | null {
  const store = c.get('harnessStore') as
    | {
        list?: () => Array<{ type?: string; endpoint?: string }>;
        listConfigs?: () => Array<{ type?: string; endpoint?: string }>;
      }
    | undefined;
  const ready = store?.list?.().find((b) => b.type === 'intellect-enterprise');
  if (ready?.endpoint) {
    return ready.endpoint;
  }
  const cfg = store
    ?.listConfigs?.()
    .find((b) => b.type === 'intellect-enterprise');
  return cfg?.endpoint ?? null;
}

export type ImtSessionCheck =
  | { ok: true }
  | { ok: false; status: 401 | 502 | 503; message: string };

/**
 * 校验 imt_token(含 60s/10s 缓存与 fail-closed 语义)。
 * 供 requireValidImtSession 与 wizard setup 管理分支共用,拒绝时携带
 * 具体 status(401 无效 / 502 认证源不可达 / 503 无可用的 enterprise backend)。
 */
export async function checkImtSession(
  c: Context,
  token: string,
): Promise<ImtSessionCheck> {
  const baseUrl = resolveEnterpriseBaseUrl(c);
  if (!baseUrl) {
    return {
      ok: false,
      status: 503,
      message:
        'No intellect-enterprise backend configured for session validation',
    };
  }

  // 缓存按 baseUrl|token 键:重登记切换网关后,旧实例的判定不会跨实例命中
  const cacheKey = `${baseUrl}|${token}`;
  const cached = cacheGet(cacheKey);
  if (cached === true) {
    return { ok: true };
  }
  if (cached === false) {
    return {
      ok: false,
      status: 401,
      message: 'Unauthorized: invalid session token',
    };
  }

  const verdict = await validateImtToken(token, baseUrl);
  cacheSet(cacheKey, verdict === 'valid');
  if (verdict === 'valid') {
    return { ok: true };
  }
  if (verdict === 'invalid') {
    return {
      ok: false,
      status: 401,
      message: 'Unauthorized: invalid session token',
    };
  }
  return {
    ok: false,
    status: 502,
    message: 'Session validation backend unreachable (fail-closed)',
  };
}

export const requireValidImtSession = async (
  c: Context,
  next: Next,
): Promise<Response | void> => {
  if (!isImtCanvasAgentsEnabled()) {
    return next();
  }
  const path = c.req.path;
  if (
    EXEMPT_PATHS.has(path) ||
    EXEMPT_PREFIXES.some((p) => path.startsWith(p))
  ) {
    return next();
  }

  // 4.4.27：认证模式一致性——主后端类型推导为社区版时，imt_token Cookie 不再
  // 作为凭据（与 /auth/me 社区分支口径一致），否则会出现 auth/me 401 但
  // proxy/v1 仍 200 的撤销不一致。仅在 backendStore 存在且租户可解析时判定，
  // 保持既有最小上下文（单测）行为不变。
  const backendStore = c.get('backendStore') as
    | { getBackend?: (id: string) => unknown }
    | undefined;
  const harnessStoreForMode = c.get('harnessStore') as
    | Parameters<typeof resolveAuthMode>[1]
    | undefined;
  if (backendStore?.getBackend && harnessStoreForMode) {
    const backendId = c.req.header('X-Backend-Id') || '0';
    const tenant = backendStore.getBackend(backendId) as
      | Parameters<typeof resolveAuthMode>[0]
      | undefined;
    // 评审 P1-3：租户解析不到必须 fail-closed，否则未知 X-Backend-Id 会跳过
    // 认证模式判定、落到任意残留的 enterprise 后端上。
    if (!tenant) {
      return c.json(
        { code: 401, message: 'Unauthorized: unknown tenant' },
        401,
      );
    }
    if (
      resolveAuthMode(tenant, harnessStoreForMode) !== 'intellect-enterprise'
    ) {
      return c.json(
        {
          code: 401,
          message: 'Unauthorized: session invalid for current auth mode',
        },
        401,
      );
    }
  }

  const token = getCookie(c, AUTH_COOKIE_NAME);
  if (!token) {
    // 正常流程下 authMiddleware 已保证 cookie 存在;此处兜底
    return c.json(
      { code: 401, message: 'Unauthorized: missing session cookie' },
      401,
    );
  }

  // 本地撤销标记优先于一切缓存（登出后立即 401，不依赖上游是否成功吊销）。
  if (isImtSessionRevoked(token)) {
    return c.json({ code: 401, message: 'Unauthorized: session revoked' }, 401);
  }

  const check = await checkImtSession(c, token);
  if (check.ok) {
    return next();
  }
  return c.json({ code: check.status, message: check.message }, check.status);
};
