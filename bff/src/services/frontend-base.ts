/**
 * 前端基址 / BFF 公开基址解析（auth 路由与 wizard 联合验证共用）。
 *
 * 背景（2026-12-04 评审 N3）：wizard 保存后的「联合验证」原先按
 * `${publicOrigin}/api/bff/auth/...` 探测自身 BFF。子路径实例（`/tgc`）的真实
 * BFF 挂在 `${publicOrigin}/tgc/api/bff/...`，于是联检打到的是**根门户**的 BFF：
 * 渠道恒空 → 误判 fail；而根门户返回 `ssoError=sso_disabled` 的 302 又被判 pass。
 *
 * 这里把「前缀怎么来」收敛到一处，auth 路由与联检都调用它，避免两边各推一遍漂移。
 */

/** BFF 在容器/反向代理下的固定挂载前缀（构建期前端 bffBase 的缺省值）。 */
export const BFF_API_BASE_PATH = '/api/bff';

/** BFF 公开 OAuth 回调路径(F-CB-01;与 IdP redirectUris 白名单登记值一一对应) */
export const BFF_OAUTH_CALLBACK_PATH = `${BFF_API_BASE_PATH}/auth/oauth/callback`;

/**
 * 子路径部署的前端基址前缀（如 `/tgc`），来自 `BFF_FRONTEND_BASE_PATH`。
 * 未设置时尝试从 `BFF_OAUTH_REDIRECT_URI` 去掉回调路径推导；都为根路径时返回空串。
 */
export function resolveFrontendBasePath(): string {
  const raw = (process.env.BFF_FRONTEND_BASE_PATH ?? '').trim();
  if (raw && raw !== '/' && raw.startsWith('/') && !raw.includes('\n') && !raw.includes('\r')) {
    return raw.replace(/\/+$/, '');
  }
  const configuredCallback = process.env.BFF_OAUTH_REDIRECT_URI?.trim();
  if (configuredCallback) {
    try {
      const parsed = new URL(configuredCallback);
      if (parsed.pathname.endsWith(BFF_OAUTH_CALLBACK_PATH)) {
        const prefix = parsed.pathname.slice(0, -BFF_OAUTH_CALLBACK_PATH.length);
        return prefix.replace(/\/+$/, '');
      }
    } catch {
      // 非法 URL 忽略，按根路径处理（启动期另有配置告警）
    }
  }
  return '';
}

/**
 * 解析本 BFF 的公开 origin（SSO 登出回跳/错误回跳共用；多级代理取第一跳）。
 *
 * 信任边界:X-Forwarded-Host 不在 nginx proxy.conf 的注入清单内,客户端可注入
 * 任意值 —— 伪造回调会被 IdP 应用 redirectUris 白名单拒绝(fail-closed),不会产生
 * 授权码。
 */
export function resolvePublicOrigin(c: {
  req: { header(name: string): string | undefined; url: string };
}): string {
  // 多级代理链:X-Forwarded-* 形如 "a,b" — 取第一跳,避免拼出 "https,http://..." 非法 URL
  const firstForwarded = (v: string | undefined) => v?.split(',')[0]?.trim() || undefined;
  const proto =
    firstForwarded(c.req.header('X-Forwarded-Proto')) ||
    new URL(c.req.url).protocol.replace(/:$/, '');
  const host =
    firstForwarded(c.req.header('X-Forwarded-Host')) ||
    c.req.header('Host') ||
    new URL(c.req.url).host;
  return `${proto}://${host}`;
}

/**
 * 前端基址 = origin + 子路径前缀。SSO 错误回跳与登出回跳共用。
 *
 * origin 优先取 `BFF_OAUTH_REDIRECT_URI`（dev 代理链下请求 Host 是 BFF 端口
 * 9390，与浏览器可达的 9391 不一致）；否则按请求头推导。
 *
 * 修复（gap-audit P0-5）：原实现拼 `origin + /login-next`，子路径实例会跳到
 * 根门户的登录页，所以这里必须带上前缀。
 */
export function resolveFrontendBaseUrl(c: {
  req: { header(name: string): string | undefined; url: string };
}): string {
  const configuredCallback = process.env.BFF_OAUTH_REDIRECT_URI?.trim();
  if (configuredCallback) {
    try {
      return new URL(configuredCallback).origin + resolveFrontendBasePath();
    } catch {
      // 非法 URL 继续走请求头推导（启动期另有配置告警）
    }
  }
  return `${resolvePublicOrigin(c)}${resolveFrontendBasePath()}`;
}

/**
 * 登录成功后的浏览器落点（绝对 URL 路径，含子路径前缀）。SSO 回调 302 用它。
 * 缺省 `<base>/`；子路径实例可配 `BFF_OAUTH_FRONTEND_HOME=/tgc/aihub/dev`。
 */
export function resolveFrontendHomePath(): string {
  const raw = (process.env.BFF_OAUTH_FRONTEND_HOME ?? '').trim();
  if (!raw || !raw.startsWith('/') || raw.includes('\n') || raw.includes('\r')) {
    return `${resolveFrontendBasePath()}/`.replace(/\/{2,}/g, '/');
  }
  return raw;
}

/**
 * 登录成功后的前端**路由内**落点（去掉子路径前缀，供 react-router navigate 使用）。
 *
 * 前端配了 basename（`VITE_BASE_URL=/tgc/`），`navigate('/tgc/aihub/dev')` 会变成
 * `/tgc/tgc/aihub/dev`。所以 `/auth/config` 下发的是去掉前缀的相对路由。
 */
export function resolveRouterHomePath(): string {
  const home = resolveFrontendHomePath();
  const base = resolveFrontendBasePath();
  if (!base) return home;
  if (home === base) return '/';
  if (home.startsWith(`${base}/`)) return home.slice(base.length);
  return home;
}

/**
 * 本 BFF 的**公开 API 基址**（含子路径前缀），供服务端回访自身端点用：
 * - 根路径实例：`https://host/api/bff`
 * - 子路径实例：`https://host/tgc/api/bff`
 *
 * 传入的 origin 是用户填的「BFF 对外来源」，可能是裸 origin（推荐）或带路径；
 * 带路径时只取 origin 部分，路径前缀统一由部署配置决定，避免双前缀。
 */
export function resolveBffPublicBase(publicOrigin: string): string {
  const raw = (publicOrigin ?? '').trim();
  if (!raw) return '';
  let origin = raw.replace(/\/+$/, '');
  try {
    origin = new URL(raw).origin;
  } catch {
    // 非绝对 URL：由调用方先做合法性校验；这里尽力而为
  }
  return `${origin}${resolveFrontendBasePath()}${BFF_API_BASE_PATH}`;
}

/**
 * 会话 Cookie 是否带 `Secure`（N1，2026-12-04）。
 *
 * 原先只判 `NODE_ENV === 'production'`，但镜像**没有设 NODE_ENV**（Dockerfile /
 * entrypoint / k8s manifest 都没有），于是生产也以非 Secure 下发会话 Cookie，
 * 与已开的 HSTS 不一致。
 *
 * 取值顺序（任一成立即 Secure）：
 * 1. `BFF_COOKIE_SECURE=true|false` 显式开关（运维兜底/本地调试）；
 * 2. `BFF_OAUTH_REDIRECT_URI` 是 https 绝对 URL（生产 tj 子路径实例已配）；
 * 3. `NODE_ENV=production`（保留旧口径，避免既有部署行为变化）。
 */
export function shouldUseSecureCookie(): boolean {
  const explicit = (process.env.BFF_COOKIE_SECURE ?? '').trim().toLowerCase();
  if (explicit === 'true' || explicit === '1') return true;
  if (explicit === 'false' || explicit === '0') return false;

  const redirectUri = process.env.BFF_OAUTH_REDIRECT_URI?.trim();
  if (redirectUri) {
    try {
      return new URL(redirectUri).protocol === 'https:';
    } catch {
      // 非法值忽略，继续走 NODE_ENV 兜底
    }
  }
  return process.env.NODE_ENV === 'production';
}
