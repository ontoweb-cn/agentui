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
import { isIP } from 'node:net';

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

function stripBrackets(host: string): string {
  return host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
}

function isPrivateIPv4(ip: string): boolean {
  return PRIVATE_IPV4_PATTERNS.some((p) => p.test(ip));
}

/**
 * 解析 IPv6 文本为 16 字节（含 `::` 压缩与内嵌 IPv4 形式，如 `::ffff:7f00:1` /
 * `::ffff:127.0.0.1`）。解析失败返回 null。
 */
function parseIPv6ToBytes(input: string): number[] | null {
  let s = input.trim().toLowerCase();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  const zone = s.indexOf('%');
  if (zone >= 0) s = s.slice(0, zone);
  if (!s.includes(':')) return null;

  const dbl = s.indexOf('::');
  if (dbl >= 0 && s.indexOf('::', dbl + 2) >= 0) return null;

  const parseHextets = (
    parts: string[],
    allowIPv4: boolean,
  ): number[] | null => {
    const out: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part === '') return null;
      if (part.includes('.')) {
        if (!allowIPv4 || i !== parts.length - 1) return null;
        const v4 = part.split('.');
        if (v4.length !== 4) return null;
        const nums = v4.map((x) => Number(x));
        if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
          return null;
        }
        out.push((nums[0] << 8) | nums[1], (nums[2] << 8) | nums[3]);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
        out.push(parseInt(part, 16));
      }
    }
    return out;
  };

  let hextets: number[];
  if (dbl >= 0) {
    const headStr = s.slice(0, dbl);
    const tailStr = s.slice(dbl + 2);
    const head = headStr ? parseHextets(headStr.split(':'), false) : [];
    if (head === null) return null;
    const tail = tailStr ? parseHextets(tailStr.split(':'), true) : [];
    if (tail === null) return null;
    const total = head.length + tail.length;
    if (total > 8) return null;
    hextets = [...head, ...new Array(8 - total).fill(0), ...tail];
  } else {
    hextets = parseHextets(s.split(':'), true) ?? [];
    if (hextets.length !== 8) return null;
  }

  const bytes: number[] = [];
  for (const h of hextets) {
    bytes.push((h >> 8) & 0xff, h & 0xff);
  }
  return bytes;
}

function bytesToIPv4(b: number[]): string {
  return `${b[0]}.${b[1]}.${b[2]}.${b[3]}`;
}

export function isPrivateIP(ip: string): boolean {
  const bare = stripBrackets(ip.trim());
  const kind = isIP(bare);
  if (kind === 4) {
    return isPrivateIPv4(bare);
  }
  if (kind === 6) {
    const b = parseIPv6ToBytes(bare);
    if (!b) return true; // 解析失败 fail-closed
    // ::（全零/未指定）
    if (b.every((x) => x === 0)) return true;
    // ::1 loopback
    if (b.slice(0, 15).every((x) => x === 0) && b[15] === 1) return true;
    // IPv4-mapped ::ffff:a.b.c.d（URL 规范化后常见 ::ffff:7f00:1 形态）
    if (
      b.slice(0, 10).every((x) => x === 0) &&
      b[10] === 0xff &&
      b[11] === 0xff
    ) {
      return isPrivateIPv4(bytesToIPv4(b.slice(12, 16)));
    }
    // IPv4-compatible ::a.b.c.d（已废弃，仍按内嵌 IPv4 判定）
    if (b.slice(0, 12).every((x) => x === 0)) {
      return isPrivateIPv4(bytesToIPv4(b.slice(12, 16)));
    }
    // fc00::/7 unique local
    if ((b[0] & 0xfe) === 0xfc) return true;
    // fe80::/10 link-local
    if (b[0] === 0xfe && (b[1] & 0xc0) === 0x80) return true;
    // ff00::/8 multicast
    if (b[0] === 0xff) return true;
    return false;
  }
  return false;
}

function isIPLiteral(host: string): boolean {
  return isIP(stripBrackets(host.trim())) !== 0;
}

function isMetadataTarget(host: string): boolean {
  const bare = stripBrackets(host).trim().toLowerCase().replace(/\.+$/, '');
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
