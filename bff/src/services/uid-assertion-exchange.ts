/**
 * B1：把 BFF 持有的 IdP access token 换成 uid 断言（unified-app-access §2.1）。
 *
 * 与 `uid-assertion.ts`（BFF 自签断言，供 /uid 代理）区分：本模块只在
 * `BFF_IDP_PASSTHROUGH_ENABLED` 打开时工作，令牌来自 BFF 自有 OIDC 登录
 * （`idp-token-store`），通过 `POST /api/token/exchange` 换成目标服务 audience
 * 的断言。断言按 `(sessionKey, aud)` 缓存到过期前 30s。
 *
 * 未启用/未配置/换取失败时一律返回 `null`：调用方保持原有身份头/服务令牌行为。
 */
import { refreshIdpTokens } from './idp-client';
import { isIdpPassthroughUsable, loadIdpPassthroughConfig } from './idp-config';
import { getIdpTokens, putIdpTokens } from './idp-token-store';
import {
  exchangeUidAssertion,
  isUidExchangeConfigured,
  UidExchangeError,
} from './uid-exchange';

/** IdP 会话键 cookie（值为随机不透明 `idpSessionKey(...)`，不含任何令牌）。 */
export const IDP_SESSION_COOKIE = 'bff_idp_session';

const ASSERTION_SKEW_MS = 30_000;
/** 换取失败后的短暂负缓存，避免 signer 故障时每次请求都重试。 */
const FAILURE_BACKOFF_MS = 30_000;

interface CachedAssertion {
  assertion: string;
  expiresAt: number;
}

const assertionCache = new Map<string, CachedAssertion>();
const failureBackoff = new Map<string, number>();
const CACHE_MAX_ENTRIES = 10_000;

/** 惰性清理过期断言/失败退避，并限制随机会话键带来的常驻条目上限。 */
function pruneCaches(nowMs: number): void {
  for (const [key, cached] of assertionCache) {
    if (cached.expiresAt - nowMs <= ASSERTION_SKEW_MS) {
      assertionCache.delete(key);
    }
  }
  for (const [key, retryAt] of failureBackoff) {
    if (retryAt <= nowMs) {
      failureBackoff.delete(key);
    }
  }
  while (assertionCache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = assertionCache.keys().next().value;
    if (oldestKey === undefined) break;
    assertionCache.delete(oldestKey);
  }
  while (failureBackoff.size > CACHE_MAX_ENTRIES) {
    const oldestKey = failureBackoff.keys().next().value;
    if (oldestKey === undefined) break;
    failureBackoff.delete(oldestKey);
  }
}

/** 单测用：查看缓存条目数。 */
export function __getUidAssertionCacheSizesForTest(): {
  assertions: number;
  backoffs: number;
} {
  return { assertions: assertionCache.size, backoffs: failureBackoff.size };
}

/** 单测用：清空断言缓存。 */
export function __resetUidAssertionCacheForTest(): void {
  assertionCache.clear();
  failureBackoff.clear();
}

/**
 * 丢弃某个会话（或该会话的某个 audience）的缓存断言。
 *
 * 登出、令牌刷新后必须调用：断言绑定的是旧 access token，继续复用会延长
 * 已撤销凭据的有效期。
 */
export function invalidateUidAssertions(
  sessionKey: string,
  aud?: string,
  expectedAssertion?: string,
): void {
  const exactKey = aud ? `${sessionKey}:${aud}` : null;
  const sessionPrefix = `${sessionKey}:`;
  const matches = (key: string): boolean =>
    exactKey ? key === exactKey : key.startsWith(sessionPrefix);
  for (const key of [...assertionCache.keys()]) {
    if (!matches(key)) continue;
    if (expectedAssertion !== undefined) {
      // 条件失效：仅清掉调用方实际使用且被上游拒绝的旧断言，
      // 不误删并发请求刚刷新的新断言。
      const cached = assertionCache.get(key);
      if (!cached || cached.assertion !== expectedAssertion) continue;
    }
    assertionCache.delete(key);
  }
  if (expectedAssertion !== undefined) return;
  for (const key of [...failureBackoff.keys()]) {
    if (matches(key)) failureBackoff.delete(key);
  }
}

/** 取当前会话可用的 IdP access token；必要时先刷新（失败返回 null）。 */
export async function currentIdpAccessToken(
  sessionKey: string,
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const config = loadIdpPassthroughConfig();
  if (!isIdpPassthroughUsable(config) || !sessionKey) return null;

  const tokens = getIdpTokens(sessionKey);
  if (!tokens) return null;
  if (tokens.expiresAt - nowMs > config.tokenSkewMs) {
    return tokens.accessToken;
  }
  if (!tokens.refreshToken) {
    console.warn(
      '[uid-assertion-exchange] access token expired without refresh token',
    );
    return null;
  }

  const refreshed = await refreshIdpTokens(
    config,
    tokens.refreshToken,
    fetchImpl,
    nowMs,
    tokens.loginName,
    tokens.idpUserId,
  );
  if (!refreshed.ok) {
    console.warn(`[uid-assertion-exchange] refresh failed (${refreshed.code})`);
    return null;
  }
  putIdpTokens(sessionKey, refreshed.tokens);
  // 新 access token 对应新断言，旧缓存立即作废。
  invalidateUidAssertions(sessionKey);
  return refreshed.tokens.accessToken;
}

/**
 * 解析目标服务 audience 的 uid 断言。返回 `null` 表示该会话当前不可用，
 * 调用方应回退原有通道（不是错误）。
 */
export async function resolveUidAssertion(
  sessionKey: string,
  aud: string,
  nowMs: number = Date.now(),
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  const config = loadIdpPassthroughConfig();
  if (!isIdpPassthroughUsable(config) || !isUidExchangeConfigured())
    return null;
  if (!sessionKey || !aud) return null;
  pruneCaches(nowMs);

  const cacheKey = `${sessionKey}:${aud}`;
  const hit = assertionCache.get(cacheKey);
  if (hit && hit.expiresAt - nowMs > ASSERTION_SKEW_MS) {
    return hit.assertion;
  }
  const retryAt = failureBackoff.get(cacheKey);
  if (retryAt && retryAt > nowMs) {
    return null;
  }

  const subjectToken = await currentIdpAccessToken(
    sessionKey,
    nowMs,
    fetchImpl,
  );
  if (!subjectToken) return null;

  try {
    const result = await exchangeUidAssertion(
      { subjectToken, aud },
      undefined,
      fetchImpl,
    );
    assertionCache.set(cacheKey, {
      assertion: result.assertion,
      expiresAt: nowMs + result.expiresIn * 1000,
    });
    failureBackoff.delete(cacheKey);
    return result.assertion;
  } catch (err) {
    const code = err instanceof UidExchangeError ? err.code : 'exchange_failed';
    console.warn(
      `[uid-assertion-exchange] exchange failed for aud=${aud}: ${code}`,
    );
    failureBackoff.set(cacheKey, nowMs + FAILURE_BACKOFF_MS);
    return null;
  }
}
