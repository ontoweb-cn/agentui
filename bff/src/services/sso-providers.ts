/**
 * 公开 OAuth provider 元数据客户端（spec-014 FR-013/FR-023）。
 *
 * - 只调用网关公开端点 `/api/members/oauth/providers`，不携带 API_SERVER_KEY
 * - 字段缺失的 provider 视为 misconfigured，不进入渠道列表
 * - 按 tenant 维度做短 TTL 缓存；刷新失败时允许使用 ≤5 分钟的旧值
 * - 出站经 `safeFetch`（§9 S1：redirect:manual + 主机/DNS 私网校验）
 */
import type { SsoConfig } from './sso-config';
import { safeFetch } from './ssrf-guard';

export interface PublicOAuthProvider {
  id: string;
  name?: string;
  usage?: string;
  enabled?: boolean;
  logo_svg?: string;
  display_order?: number;
  client_id?: string;
  authorize_url?: string;
  /** 字符串或字符串数组（Rust flavor 返回数组，Python flavor 返回空白分隔串）。 */
  scopes?: string | string[];
  /** 兼容 boolean 或字符串（如 'S256'）；缺省视为支持。 */
  pkce?: boolean | string;
  /** 网关是否已注入客户端凭据；旧镜像可能不返回。 */
  has_token?: boolean;
}

export interface SsoProvider {
  id: string;
  displayName: string;
  icon: string;
  clientId: string;
  authorizeUrl: string;
  scopes: string;
  /** 是否可发起真实登录；`has_token === false` 时为 false。 */
  ready?: boolean;
}

export interface ProviderSelection {
  providers: SsoProvider[];
  /** 因字段缺失被排除的 provider id（用于 sso_misconfigured 日志）。 */
  misconfigured: string[];
}

interface CacheEntry {
  fetchedAt: number;
  raw: PublicOAuthProvider[];
}

const DEFAULT_SCOPES = 'openid profile email';
const STALE_MAX_MS = 5 * 60 * 1000;

const cache = new Map<string, CacheEntry>();

export function clearProviderCache(): void {
  cache.clear();
}

function isPkceSupported(pkce: boolean | string | undefined): boolean {
  if (pkce === undefined) return true;
  if (typeof pkce === 'boolean') return pkce;
  return pkce.toUpperCase().includes('S256');
}

/**
 * 网关公开端点两种 flavor 的字段差异归一化（契约见 tgc-aihub-web
 * docs/wizard-login-modules-gap-audit.md §2.2①）：
 *
 * - `enabled` / `usage`：Rust 与 Python 结构体都不返回。该端点的语义本就是
 *   「已启用 + usage=login 的公开列表」（Rust `list_enabled_login_providers`
 *   已在 DB 侧过滤），因此**缺失视为通过**；只有显式 `enabled === false` 或
 *   显式 usage 不含 login 才跳过，避免把上游的过滤结果再过滤一遍导致恒空。
 * - `client_id`：v0.7.2 起 Rust 才返回，旧镜像缺失；登录跳转不消费它
 *   （`GET /auth/login/:channel` 由网关按 DB 取 client_id），缺失不拦。
 * - `scopes`：Rust 返回 string[]，Python 返回空白分隔串，统一成串。
 * - `authorize_url` 仍为必需：缺失说明 provider 未配完整，暴露到登录页也无意义。
 */
function providerIsUsable(item: PublicOAuthProvider): boolean {
  if (!item?.id) return false;
  if (item.enabled === false) return false;
  const usages = (item.usage ?? '').split(/[\s,]+/).map((u) => u.trim()).filter(Boolean);
  if (usages.length > 0 && !usages.includes('login')) return false;
  return Boolean(item.authorize_url);
}

function normalizeScopes(scopes: string | string[] | undefined): string {
  if (Array.isArray(scopes)) {
    return scopes.map((s) => String(s).trim()).filter(Boolean).join(' ');
  }
  return (scopes ?? '').trim();
}

function extractArray(body: unknown): PublicOAuthProvider[] | null {
  if (Array.isArray(body)) return body as PublicOAuthProvider[];
  const data = (body as { data?: unknown } | null)?.data;
  return Array.isArray(data) ? (data as PublicOAuthProvider[]) : null;
}

async function fetchPublicProviders(baseUrl: string): Promise<PublicOAuthProvider[]> {
  const url = `${baseUrl.replace(/\/$/, '')}/api/members/oauth/providers`;
  // 与 wizard probe 对齐：安全出站（默认允许私网以适配内网网关；公网部署设 SSRF_ALLOW_PRIVATE_IP=false）
  const resp = await safeFetch(url, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
    timeoutMs: 5000,
  });

  if (!resp.ok) {
    throw new Error(`provider list returned ${resp.status}`);
  }

  const body = (await resp.json().catch(() => null)) as unknown;
  const providers = extractArray(body);
  if (!providers) throw new Error('provider list response is not an array');
  return providers;
}

async function loadRawProviders(
  baseUrl: string,
  tenantId: string,
  config: SsoConfig,
): Promise<PublicOAuthProvider[]> {
  const cacheKey = `${tenantId}@${baseUrl}`;
  const cached = cache.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.fetchedAt <= config.providerCacheMs) {
    return cached.raw;
  }

  try {
    const raw = await fetchPublicProviders(baseUrl);
    cache.set(cacheKey, { fetchedAt: now, raw });
    return raw;
  } catch (err) {
    if (cached && now - cached.fetchedAt <= Math.max(config.providerCacheMs, STALE_MAX_MS)) {
      console.warn(
        `[sso-providers] refresh failed for tenant ${tenantId}, using cached list:`,
        (err as Error).message,
      );
      return cached.raw;
    }
    throw err;
  }
}

/**
 * 选取可登录的渠道。字段缺失或 PKCE 不支持的 provider 进入 misconfigured。
 */
export async function getLoginProviders(
  baseUrl: string,
  tenantId: string,
  config: SsoConfig,
): Promise<ProviderSelection> {
  const raw = await loadRawProviders(baseUrl, tenantId, config);
  const providers: SsoProvider[] = [];
  const misconfigured: string[] = [];

  for (const item of raw) {
    if (!item?.id) continue;

    if (!providerIsUsable(item)) {
      // 显式禁用 / 显式非 login 用途 → 正常跳过，不算 misconfigured。
      const usages = (item.usage ?? '').split(/[\s,]+/).map((u) => u.trim()).filter(Boolean);
      if (item.enabled === false) continue;
      if (usages.length > 0 && !usages.includes('login')) continue;
      misconfigured.push(item.id);
      console.warn(
        `[sso-providers] provider ${item.id} missing authorize_url; hidden from channels`,
      );
      continue;
    }

    if (!isPkceSupported(item.pkce)) {
      misconfigured.push(item.id);
      console.warn(`[sso-providers] provider ${item.id} does not support PKCE S256; hidden from channels`);
      continue;
    }

    if (config.providers && !config.providers.includes(item.id)) continue;

    providers.push({
      id: item.id,
      displayName: item.name?.trim() || item.id,
      icon: item.logo_svg || 'sso',
      // 旧镜像不返回 client_id；登录链路由网关按 DB 取，这里仅作展示字段保留。
      clientId: item.client_id ?? '',
      authorizeUrl: item.authorize_url ?? '',
      scopes: normalizeScopes(item.scopes) || DEFAULT_SCOPES,
      // 旧镜像不返回 has_token：字段缺失按就绪兼容，显式 false 才算未就绪。
      ready: item.has_token !== false,
    });
  }

  providers.sort((a, b) => a.id.localeCompare(b.id));
  return { providers, misconfigured };
}
