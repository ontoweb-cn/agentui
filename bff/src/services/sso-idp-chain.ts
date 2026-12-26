/**
 * uid-identity-gap Phase 2 §4.1（方案 B）：wust-sso 登录后串接 BFF 自有 OIDC 流。
 *
 * 背景：产线 wust-sso 登录走 intellect-team 网关 /api/oauth/*，只落 imt_token，
 * 不写 BFF 的 idp token store（#22 残余）——exchange 断言因此无 subject_token 可换。
 * 本模块把「SSO 回调成功」与「BFF 自有 /auth/idp/login」串成一条 302 链：IdP 全局
 * 会话（sid）已在网关流中建立，authorize 直接发 code，用户无感；令牌照常只落
 * 服务端 store。幂等：已有 bff_idp_session 会话不重复串接。降级：IdP 会话过期时
 * authorize 会真实弹出登录页，用户可中断——回调错误路径带 return_to 降级回原深链，
 * 登录主链路永不被阻塞。
 */
import { getIdpTokens, isValidIdpSessionKey } from './idp-token-store';

/** 串接开关：缺省开启；`BFF_SSO_IDP_CHAIN=false` 显式关闭（kill-switch）。 */
export function isSsoIdpChainEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = (env.BFF_SSO_IDP_CHAIN ?? '').trim().toLowerCase();
  return raw !== 'false' && raw !== '0';
}

/** 串接链站内回跳 cookie（httpOnly，10 分钟有效；成功与失败路径都据此降级回原深链）。 */
export const IDP_RETURN_TO_COOKIE = 'bff_idp_return_to';

/**
 * 是否应在 SSO 回调后串接 IdP 流：无既有 IdP 会话、passthrough 可用、开关未禁用。
 * 纯函数便于单测；调用方再按需加载真实 config。
 */
export function shouldChainIdpAfterSso(
  hasIdpSession: boolean,
  idpPassthroughUsable: boolean,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (hasIdpSession) return false;
  if (!idpPassthroughUsable) return false;
  return isSsoIdpChainEnabled(env);
}

/**
 * 是否持有可用的 IdP 会话：cookie 必须是新版随机键且服务端仍能命中令牌。
 * 旧版 `<tenant>:<subject>` cookie 或已被清理的会话视为不存在，调用方应
 * 清除该 cookie 并重新串接（升级迁移窗口避免卡死在旧键）。
 */
export function hasUsableIdpSession(
  raw: string | undefined | null,
  lookupTokens: (key: string) => unknown = getIdpTokens,
): boolean {
  return Boolean(raw && isValidIdpSessionKey(raw) && lookupTokens(raw));
}

/**
 * 只允许站内相对路径（以单斜杠开头、非协议相对 `//`、无控制字符）。
 * 其余（外站跳转、空值）一律拒绝——串接链的 return_to 是同源回跳，不是开放重定向。
 */
export function sanitizeReturnTo(
  raw: string | undefined | null,
): string | null {
  const value = (raw ?? '').trim();
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (/[\r\n\\]/.test(value)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  return value;
}

/**
 * 构造串接跳转 URL：/api/bff/auth/idp/login?return_to=<encoded>。
 * origin 由调用方给（与 idpRedirectUri 同一 resolvePublicOrigin 口径）。
 */
export function buildIdpChainLoginUrl(
  origin: string,
  returnTo: string | null,
): string {
  const base = `${origin.replace(/\/+$/, '')}/api/bff/auth/idp/login`;
  const safe = sanitizeReturnTo(returnTo);
  if (!safe) return base;
  return `${base}?${new URLSearchParams({ return_to: safe }).toString()}`;
}
