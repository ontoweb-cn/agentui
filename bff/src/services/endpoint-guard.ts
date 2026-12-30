/**
 * 出站 endpoint 主机策略（渗透整改 4.4.19/4.4.29/4.4.20）。
 *
 * 单一真源，供三类入口复用：
 *   1) wizard probe / sso providers 的探测目标（4.4.19/4.4.29）；
 *   2) harness-backends 写入口的 endpoint / ragEndpoint（4.4.20）；
 *   3) proxy 出站前的二次复核（4.4.20）。
 *
 * 策略：
 * - 协议只允许 http/https；
 * - 元数据地址（169.254.169.254 等）永远拒绝；
 * - 配置了 BFF_ENDPOINT_ALLOWED_HOSTS（逗号分隔主机名；可带端口）时：
 *     仅白名单内主机允许（白名单内可含私网/集群内 svc 主机名，生产部署显式配置）；
 * - 未配置白名单时（dev/测试缺省）：
 *     拒绝私网/回环/链路本地/唯一本地地址（IP 字面量直接判，域名 DNS 解析后判）；
 *     DNS 解析失败时放行（避免离线/占位域名测试被误杀；生产以白名单为准）。
 */
import { promises as dns } from 'node:dns';

const ALLOWED_HOSTS_ENV = 'BFF_ENDPOINT_ALLOWED_HOSTS';

/** 永远拒绝的云元数据主机名/地址。 */
const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata',
  'instance-data',
]);

const PRIVATE_IPV4_PATTERNS = [
  /^127\./, // loopback
  /^10\./, // RFC1918
  /^172\.(1[6-9]|2[0-9]|3[01])\./, // RFC1918
  /^192\.168\./, // RFC1918
  /^169\.254\./, // link-local
  /^0\./, // 0.0.0.0/8
  /^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./, // CGNAT 100.64.0.0/10
];

const PRIVATE_IPV6_PATTERNS = [
  /^::1$/i,
  /^fc00:/i,
  /^fd[0-9a-f]{2}:/i,
  /^fe80:/i,
  /^::ffff:(127\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.|169\.254\.)/i,
];

function stripBrackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

export function isPrivateIP(ip: string): boolean {
  const bare = stripBrackets(ip);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(bare)) {
    return PRIVATE_IPV4_PATTERNS.some((p) => p.test(bare));
  }
  return PRIVATE_IPV6_PATTERNS.some((p) => p.test(bare));
}

function isIPLiteral(host: string): boolean {
  const bare = stripBrackets(host);
  return /^\d+\.\d+\.\d+\.\d+$/.test(bare) || bare.includes(':');
}

function isMetadataTarget(host: string): boolean {
  const bare = stripBrackets(host).toLowerCase();
  return METADATA_HOSTS.has(bare);
}

/** 解析 BFF_ENDPOINT_ALLOWED_HOSTS（小写；支持 `host` 与 `host:port`）。 */
export function getAllowedHosts(): string[] {
  const raw = process.env[ALLOWED_HOSTS_ENV] ?? '';
  return raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isHostAllowlisted(hostname: string, port?: string): boolean {
  const allowed = getAllowedHosts();
  if (allowed.length === 0) return false;
  const host = hostname.toLowerCase();
  const bare = stripBrackets(host);
  if (allowed.includes(host) || allowed.includes(bare)) return true;
  if (port) {
    const withPort = `${bare}:${port}`;
    if (allowed.includes(withPort)) return true;
  }
  return false;
}

const dnsCache = new Map<string, { ok: boolean; expiresAt: number }>();
const DNS_CACHE_TTL_MS = 60_000;

async function hostResolvesPrivate(hostname: string): Promise<boolean> {
  const cached = dnsCache.get(hostname);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.ok;
  }
  try {
    const results = await dns.lookup(hostname, { all: true });
    const resolvesPrivate = results.some((r) => isPrivateIP(r.address));
    dnsCache.set(hostname, {
      ok: resolvesPrivate,
      expiresAt: Date.now() + DNS_CACHE_TTL_MS,
    });
    return resolvesPrivate;
  } catch {
    // DNS 解析失败：放行（由后续网络层自然失败；生产由白名单兜底）。
    dnsCache.set(hostname, {
      ok: false,
      expiresAt: Date.now() + DNS_CACHE_TTL_MS,
    });
    return false;
  }
}

export interface EndpointCheck {
  ok: boolean;
  reason?: string;
}

/**
 * 判定一个出站 URL 是否被允许。
 * @param url 目标 URL
 */
export async function checkEndpointAllowed(
  url: string,
): Promise<EndpointCheck> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: 'invalid endpoint URL' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'endpoint must be http(s)' };
  }

  const hostname = parsed.hostname.toLowerCase();
  const bare = stripBrackets(hostname);

  if (isMetadataTarget(hostname)) {
    return { ok: false, reason: 'metadata endpoint is forbidden' };
  }

  const allowed = getAllowedHosts();
  if (allowed.length > 0) {
    if (isHostAllowlisted(hostname, parsed.port || undefined)) {
      return { ok: true };
    }
    return {
      ok: false,
      reason: `endpoint host "${bare}" is not in ${ALLOWED_HOSTS_ENV} allowlist`,
    };
  }

  // 白名单未配置（dev/测试缺省）：拒绝私网/回环/链路本地/元数据。
  if (isIPLiteral(hostname)) {
    if (isPrivateIP(bare)) {
      return {
        ok: false,
        reason: `endpoint host "${bare}" is a private/loopback/metadata address`,
      };
    }
    return { ok: true };
  }
  if (await hostResolvesPrivate(bare)) {
    return {
      ok: false,
      reason: `endpoint host "${bare}" resolves to a private address`,
    };
  }
  return { ok: true };
}

/** 允许则返回 null；不允许返回原因串。 */
export async function endpointRejectReason(
  url: string,
): Promise<string | null> {
  const check = await checkEndpointAllowed(url);
  return check.ok ? null : (check.reason ?? 'endpoint not allowed');
}

/** 强制断言：不允许时抛错（供 proxy 出站调用直接捕获）。 */
export async function assertEndpointAllowed(url: string): Promise<void> {
  const reason = await endpointRejectReason(url);
  if (reason) {
    throw new Error(`endpoint blocked: ${reason}`);
  }
}

/** 测试用：清空 DNS 缓存。 */
export function __clearEndpointGuardCache(): void {
  dnsCache.clear();
}
