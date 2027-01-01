/** kb-platform (Go) 上游 origin。未设置时默认本地 9381。尾部斜杠会被去掉。 */
const DEFAULT_KB_PLATFORM_URL = 'http://127.0.0.1:9381';

export function getKbPlatformBaseUrl(): string {
  const raw = process.env.KB_PLATFORM_URL?.trim() || DEFAULT_KB_PLATFORM_URL;
  return raw.replace(/\/+$/, '');
}

/**
 * C10（v2 §3.6 B2 / D-KBC-13）：`KB_PLATFORM_URL` 指向门面 `/kb/admin/` 腿时，
 * `_legacy_auth` 要求 X-Intellect-Service-Token（与 KB_PLATFORM_RAG_SERVICE_TOKEN
 * 同值）。BFF 的同一把令牌在 `BFF_RAG_SERVICE_TOKEN`；未配置返回空串（不带头，
 * 保持历史行为）。仅用于管理面/平台面请求，普通用户面由 kbgate/gkbt 裁决。
 */
export function getKbPlatformServiceToken(): string {
  return (process.env.BFF_RAG_SERVICE_TOKEN ?? '').trim();
}

/**
 * kb-platform 自身的地址，只服务平台自述能力（`version` / `log_levels`）。
 *
 * `KB_PLATFORM_URL` 会跟着 `KB_PLATFORM_ADMIN_UPSTREAM` 指向 rag-server，那时它就
 * 不再是 kb-platform 的地址；这两条路径没有 rag-server 实现，必须用独立变量。
 * 未设置时回落到 `KB_PLATFORM_URL`（platform 模式下两者本来就是同一个地址）。
 */
export function getKbPlatformSelfUrl(): string {
  const raw =
    process.env.KB_PLATFORM_SELF_URL?.trim() || getKbPlatformBaseUrl();
  return raw.replace(/\/+$/, '');
}

/**
 * 将 BFF 剥前缀后的 platform 相对路径拼成上游 `/api/v1/platform/...`。
 * @returns 合法路径，或空串表示拒绝（路径含非法字符）
 */
export function joinKbPlatformApiPath(platformSuffix: string): string {
  const suffix =
    platformSuffix === '' || platformSuffix === '/'
      ? ''
      : platformSuffix.startsWith('/')
        ? platformSuffix
        : `/${platformSuffix}`;
  if (suffix.includes('..')) {
    return '';
  }
  if (suffix !== '' && !/^\/[A-Za-z0-9_./-]*$/.test(suffix)) {
    return '';
  }
  return `/api/v1/platform${suffix}`;
}

/** 完整上游 URL（含 query）。platformSuffix 非法时返回空串。 */
export function buildKbPlatformUpstreamUrl(
  platformSuffix: string,
  search: string,
): string {
  const apiPath = joinKbPlatformApiPath(platformSuffix);
  if (!apiPath) {
    return '';
  }
  const query =
    search === '' ? '' : search.startsWith('?') ? search : `?${search}`;
  return `${getKbPlatformBaseUrl()}${apiPath}${query}`;
}
