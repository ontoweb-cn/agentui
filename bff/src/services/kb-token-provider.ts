// gkbt_ 短时 KB 令牌换取/缓存（C9，v2 §3.6 Step 2）。
//
// BFF 用成员的会话 token（imt_*，来自 AuthSession）向 gateway `POST /v1/kb/token`
// 换 gkbt_（scope 由 gateway 按角色封顶），缓存至过期前 60s。缓存键 = sha256(session
// token)+scopes（不存明文 token）。换取失败返回 null（短负缓存 5s 防打爆），调用方
// 回退 Step 1 的 header-trust 路径。
//
// 评审修复（P3-2/P3-3）：fetch 前走 endpoint-guard 出站主机白名单（与 RAG 代理同门）；
// 缓存有容量上限（超限清空）与负缓存；scheme 可用 INTELLECT_TEAM_SCHEME 覆盖（默认 http）。

import crypto from 'node:crypto';
import { assertEndpointAllowed } from './endpoint-guard';

interface CachedToken {
  token: string | null;
  expiresAt: number;
}

const CACHE_SKEW_MS = 60_000;
/** 失败（null）的短负缓存时长：gateway 抖动时避免每请求打一次 token 端点。 */
const NEGATIVE_TTL_MS = 5_000;
/** 缓存容量上限（超限整体清空，与 gateway 限速 map 同法）。 */
const CACHE_MAX = 10_000;

const cache = new Map<string, CachedToken>();
const inflight = new Map<string, Promise<string | null>>();

/** gateway 根地址（与 llm-proxy 同源：INTELLECT_TEAM_HOST/PORT/BASE_PATH + 可选 SCHEME）。 */
export function gatewayBaseUrl(): string {
  const scheme = (process.env.INTELLECT_TEAM_SCHEME ?? 'http').trim() || 'http';
  const host = process.env.INTELLECT_TEAM_HOST || 'localhost';
  const port = process.env.INTELLECT_TEAM_PORT || '9091';
  const bp = (process.env.INTELLECT_TEAM_BASE_PATH ?? '')
    .trim()
    .replace(/\/+$/, '');
  return `${scheme}://${host}:${port}${bp}`;
}

function cacheKey(sessionToken: string, scopes: string[]): string {
  return (
    crypto.createHash('sha256').update(sessionToken).digest('hex') +
    '|' +
    [...scopes].sort().join(',')
  );
}

function putCache(key: string, token: string | null, expiresAt: number): void {
  if (cache.size >= CACHE_MAX) {
    cache.clear();
  }
  cache.set(key, { token, expiresAt });
}

/**
 * 用成员会话 token 换取 gkbt_（带进程内缓存）。
 * 失败返回 null（调用方应回退 Step 1 的 header-trust 路径并打 warn）。
 */
export async function resolveKbToken(
  sessionToken: string,
  scopes: string[],
): Promise<string | null> {
  const token = (sessionToken || '').trim();
  if (!token) return null;
  if (scopes.length === 0) return null;
  const key = cacheKey(token, scopes);
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.token;
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending;
  }
  const p = (async (): Promise<string | null> => {
    try {
      const url = `${gatewayBaseUrl()}/v1/kb/token`;
      // 4.4.20 同门：出站主机白名单校验（未在 BFF_ENDPOINT_ALLOWED_HOSTS 的主机不连接）。
      try {
        await assertEndpointAllowed(url);
      } catch (err) {
        console.warn(`[kb-token] endpoint blocked: ${(err as Error).message}`);
        putCache(key, null, Date.now() + NEGATIVE_TTL_MS);
        return null;
      }
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ scopes }),
      });
      if (!resp.ok) {
        console.warn(`[kb-token] gateway /v1/kb/token HTTP ${resp.status}`);
        putCache(key, null, Date.now() + NEGATIVE_TTL_MS);
        return null;
      }
      const data = (await resp.json()) as {
        token?: string;
        expires_at?: number;
        expires_in?: number;
      };
      if (!data.token) {
        console.warn('[kb-token] gateway /v1/kb/token returned no token');
        putCache(key, null, Date.now() + NEGATIVE_TTL_MS);
        return null;
      }
      const expMs =
        typeof data.expires_at === 'number'
          ? data.expires_at * 1000
          : now + (data.expires_in ?? 300) * 1000;
      const expiresAt =
        expMs - CACHE_SKEW_MS > now ? expMs - CACHE_SKEW_MS : now + 5_000;
      putCache(key, data.token, expiresAt);
      return data.token;
    } catch (err) {
      console.warn(
        `[kb-token] gateway /v1/kb/token failed: ${(err as Error).message}`,
      );
      putCache(key, null, Date.now() + NEGATIVE_TTL_MS);
      return null;
    } finally {
      inflight.delete(key);
    }
  })();
  inflight.set(key, p);
  return p;
}

/** 测试用：清空缓存。 */
export function clearKbTokenCache(): void {
  cache.clear();
  inflight.clear();
}
