/**
 * intellect-uid 门户断言(JWS)签发。
 *
 * 背景:
 * - AgentUI 前端通过 HttpOnly cookie `imt_token` 登录 BFF;
 * - intellect-uid 只接受网关注入的 Ed25519 JWS 断言头 `X-UID-Assertion`;
 * - BFF 用本服务即时签发断言,claims 绑定 intellect member 身份。
 *
 * 设计:
 * - 不引第三方 JWT 库,直接用 Node 内置 crypto(`sign(null, ...)` for Ed25519);
 * - header `{alg:"EdDSA", kid}`,claims `{iss, aud, sub:"intellect:{memberId}", org, iat, exp, jti}`;
 * - `exp` 不超过 60 秒,`jti` 每请求唯一;
 * - 主密钥 + 可选次密钥(kid 轮换),按 kid 选择。
 *
 * 配置从 env 读取,缺省/不完整配置不抛进程级错误,由路由返回 503。
 */

import {
  randomUUID,
  type KeyObject,
} from 'node:crypto';

import {
  parseEd25519PrivateKey,
  signEd25519Jws,
} from './ed25519-jws';

/** 断言最大有效期(秒),需求硬上限 60 */
const MAX_EXP_SECONDS = 60;
/** 默认有效期(秒):低于硬上限,为 BFF 与 uid 的时钟偏差留余量 */
const DEFAULT_EXP_SECONDS = 30;

export const DEFAULT_UID_ASSERT_ISS = 'gateway';
export const DEFAULT_UID_ASSERT_AUD = 'intellect-uid';
export const DEFAULT_UID_ORG_CODE = 'wust';
/** 上游请求默认超时(毫秒) */
export const DEFAULT_UID_TIMEOUT_MS = 15_000;

export interface UidSigningKey {
  /** JWS header.kid */
  kid: string;
  /** PKCS#8 Ed25519 私钥 */
  privateKey: KeyObject;
}

export interface UidAssertionConfig {
  /** uid 服务基地址(已去掉尾部斜杠) */
  baseUrl: string;
  /** JWS claims.iss */
  iss: string;
  /** JWS claims.aud */
  aud: string;
  /** JWS claims.org(组织/高校编码) */
  org: string;
  /** 可用签名密钥:主密钥在首位,可选次密钥在后 */
  keys: UidSigningKey[];
  /** 上游请求超时(毫秒),缺省 15000 */
  timeoutMs?: number;
  /**
   * 租户(X-Backend-Id) → 组织编码映射。
   * 未配置时仅允许默认租户(空或 '0'),防止多租户共用同一 uid 组织。
   */
  tenantOrgMap?: Record<string, string>;
}

export interface UidAssertionClaims {
  iss: string;
  aud: string;
  sub: string;
  org: string;
  iat: number;
  exp: number;
  jti: string;
  /** IdP 用户唯一标识（OIDC id_token.sub）：uid 首次登录据此自动绑定成员键。 */
  idp_sub?: string;
  /** IdP 登录名（OIDC preferred_username）：自动绑定的兜底线索。 */
  idp_login?: string;
}

export interface SignedUidAssertion {
  /** 完整 JWS(header.payload.signature) */
  assertion: string;
  /** 实际使用的 kid */
  kid: string;
  /** 已签名的 claims(便于审计/测试) */
  claims: UidAssertionClaims;
}

export type UidConfigFailureCode =
  | 'UID_PROXY_DISABLED'
  | 'UID_PROXY_MISCONFIGURED';

export type UidConfigResult =
  | { ok: true; config: UidAssertionConfig }
  | {
      ok: false;
      statusCode: 503;
      error: UidConfigFailureCode;
      message: string;
    };

function misconfigured(message: string): UidConfigResult {
  return {
    ok: false,
    statusCode: 503,
    error: 'UID_PROXY_MISCONFIGURED',
    message,
  };
}

function readEnv(env: NodeJS.ProcessEnv, key: string): string {
  return (env[key] ?? '').trim();
}

/**
 * 从 env 解析 uid 断言配置。
 *
 * 启动安全:任何缺失/非法配置都返回结构化失败(不 throw),由路由返回 503。
 * 仅有 `UID_AUTH_MODE=gateway` 时才启用断言代理。
 */
export function loadUidConfig(
  env: NodeJS.ProcessEnv = process.env,
): UidConfigResult {
  const mode = readEnv(env, 'UID_AUTH_MODE').toLowerCase();
  if (mode !== 'gateway') {
    return {
      ok: false,
      statusCode: 503,
      error: 'UID_PROXY_DISABLED',
      message:
        `uid assertion proxy is disabled: UID_AUTH_MODE=${mode || '<unset>'} ` +
        '(set UID_AUTH_MODE=gateway to enable)',
    };
  }

  const rawBaseUrl = readEnv(env, 'UID_BASE_URL');
  if (!rawBaseUrl) {
    return misconfigured('UID_BASE_URL is required when UID_AUTH_MODE=gateway');
  }
  let baseUrl: string;
  try {
    const parsed = new URL(rawBaseUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error(`unsupported protocol ${parsed.protocol}`);
    }
    baseUrl = rawBaseUrl.replace(/\/+$/, '');
  } catch {
    return misconfigured('UID_BASE_URL must be a valid http(s) URL');
  }

  const kid = readEnv(env, 'UID_BFF_ASSERT_KID');
  const privateKeyPem = readEnv(env, 'UID_BFF_ASSERT_PRIVATE_KEY_PEM');
  if (!kid || !privateKeyPem) {
    return misconfigured(
      'UID_BFF_ASSERT_KID and UID_BFF_ASSERT_PRIVATE_KEY_PEM are required when UID_AUTH_MODE=gateway',
    );
  }

  const keys: UidSigningKey[] = [];
  const primaryKey = parseEd25519PrivateKey(privateKeyPem);
  if (!primaryKey) {
    return misconfigured(
      `failed to parse UID_BFF_ASSERT_PRIVATE_KEY_PEM for kid "${kid}" (expect PKCS#8 Ed25519 PEM)`,
    );
  }
  keys.push({ kid, privateKey: primaryKey });

  const nextKid = readEnv(env, 'UID_BFF_ASSERT_KID_NEXT');
  const nextPem = readEnv(env, 'UID_BFF_ASSERT_PRIVATE_KEY_PEM_NEXT');
  if (nextKid || nextPem) {
    if (!nextKid || !nextPem) {
      return misconfigured(
        'UID_BFF_ASSERT_KID_NEXT and UID_BFF_ASSERT_PRIVATE_KEY_PEM_NEXT must be set together',
      );
    }
    const nextKey = parseEd25519PrivateKey(nextPem);
    if (!nextKey) {
      return misconfigured(
        `failed to parse UID_BFF_ASSERT_PRIVATE_KEY_PEM_NEXT for kid "${nextKid}" (expect PKCS#8 Ed25519 PEM)`,
      );
    }
    keys.push({ kid: nextKid, privateKey: nextKey });
  }

  const rawTimeoutMs = readEnv(env, 'UID_TIMEOUT_MS');
  let timeoutMs = DEFAULT_UID_TIMEOUT_MS;
  if (rawTimeoutMs) {
    const parsed = Number(rawTimeoutMs);
    if (!Number.isInteger(parsed) || parsed < 1_000 || parsed > 120_000) {
      return misconfigured('UID_TIMEOUT_MS must be an integer between 1000 and 120000');
    }
    timeoutMs = parsed;
  }

  const tenantOrgMap: Record<string, string> = {};
  const rawTenantMap = readEnv(env, 'UID_TENANT_ORG_MAP');
  if (rawTenantMap) {
    for (const pair of rawTenantMap.split(',')) {
      const trimmed = pair.trim();
      if (!trimmed) {
        continue;
      }
      const separator = trimmed.indexOf('=');
      const tenant = separator > 0 ? trimmed.slice(0, separator).trim() : '';
      const org = separator > 0 ? trimmed.slice(separator + 1).trim() : '';
      if (!tenant || !org) {
        return misconfigured(
          'UID_TENANT_ORG_MAP must use tenant=org[,tenant=org] format',
        );
      }
      tenantOrgMap[tenant] = org;
    }
  }

  return {
    ok: true,
    config: {
      baseUrl,
      iss: readEnv(env, 'UID_BFF_ASSERT_ISS') || DEFAULT_UID_ASSERT_ISS,
      aud: readEnv(env, 'UID_BFF_ASSERT_AUD') || DEFAULT_UID_ASSERT_AUD,
      org: readEnv(env, 'UID_ASSERT_ORG_CODE') || DEFAULT_UID_ORG_CODE,
      keys,
      timeoutMs,
      tenantOrgMap,
    },
  };
}

/**
 * 按 kid 选择签名密钥;未指定时使用主密钥(keys[0])。
 * kid 不存在时抛错(配置期问题,不应静默降级到其它密钥)。
 */
export function selectUidSigningKey(
  config: UidAssertionConfig,
  kid?: string,
): UidSigningKey {
  const primary = config.keys[0];
  if (!primary) {
    throw new Error('no uid signing key configured');
  }
  if (!kid) {
    return primary;
  }
  const found = config.keys.find((key) => key.kid === kid);
  if (!found) {
    throw new Error(`unknown uid signing kid: ${kid}`);
  }
  return found;
}

export interface SignUidAssertionParams {
  config: UidAssertionConfig;
  /** intellect member id;claims.sub = `intellect:{memberId}` */
  memberId: string;
  /** 当前时间(毫秒),测试可注入 */
  nowMs?: number;
  /** 有效期(秒),会被 clamp 到 (0, 60] */
  ttlSeconds?: number;
  /** 指定签名 kid(轮换/测试),缺省主密钥 */
  kid?: string;
  /** 指定 jti(测试),缺省 randomUUID() */
  jti?: string;
  /** 覆盖 claims.org(租户映射),缺省使用 config.org */
  org?: string;
  /** IdP 用户唯一标识,写入 claims.idp_sub(uid 自动绑定用),缺省不写 */
  idpSubject?: string;
  /** IdP 登录名,写入 claims.idp_login,缺省不写 */
  idpLogin?: string;
}

/**
 * 即时签发 uid Ed25519 JWS 断言。
 *
 * header: `{alg:"EdDSA", kid}`
 * claims: `{iss, aud, sub:"intellect:{memberId}", org, iat, exp, jti}`
 */
export function signUidAssertion(
  params: SignUidAssertionParams,
): SignedUidAssertion {
  const {
    config,
    memberId,
    nowMs = Date.now(),
    ttlSeconds = DEFAULT_EXP_SECONDS,
    jti = randomUUID(),
  } = params;

  const key = selectUidSigningKey(config, params.kid);

  const iat = Math.floor(nowMs / 1000);
  const expSeconds = Math.min(
    Math.max(Math.floor(ttlSeconds), 1),
    MAX_EXP_SECONDS,
  );
  const claims: UidAssertionClaims = {
    iss: config.iss,
    aud: config.aud,
    sub: `intellect:${memberId}`,
    org: params.org?.trim() || config.org,
    iat,
    exp: iat + expSeconds,
    jti,
  };
  // IdP 线索仅在可用时写入:空串会让 uid 侧匹配逻辑多一次无意义查询。
  const idpSubject = params.idpSubject?.trim();
  if (idpSubject) claims.idp_sub = idpSubject;
  const idpLogin = params.idpLogin?.trim();
  if (idpLogin) claims.idp_login = idpLogin;

  return {
    assertion: signEd25519Jws({
      kid: key.kid,
      privateKey: key.privateKey,
      claims: { ...claims },
    }),
    kid: key.kid,
    claims,
  };
}
