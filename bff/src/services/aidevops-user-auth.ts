/**
 * AI DevOps 用户级认证解析（Path-2）。
 *
 * 模式（env `AIDEVOPS_AUTH_MODE`）：
 * - service（缺省）：保持旧通道，不换取用户断言；
 * - auto：优先按当前登录用户换取 uid 断言，仅完全无用户 cookie/Authorization 凭据时
 *   回落旧通道并输出 fallback 告警；
 * - user：严格模式，无可用断言直接 401（fail-closed，不回落共享服务账号）。
 *
 * 断言的 sessionKey 来自 BFF 的 `bff_idp_session` cookie，经
 * `resolveUidAssertion(sessionKey, aud)` 换取；默认 aud=aidevops，可用
 * `BFF_UID_ASSERTION_AUD_AIDEVOPS` 覆盖（须与 aidevops 后端
 * `AIDEVOPS_UID_ASSERT_AUD` 及 uid-signer 白名单一致）。
 */
import type { Context } from 'hono';
import { getCookie } from 'hono/cookie';
import { AUTH_COOKIE_NAME } from '../types/auth';
import {
  IDP_SESSION_COOKIE,
  invalidateUidAssertions,
  resolveUidAssertion,
} from './uid-assertion-exchange';

export type AidevopsAuthMode = 'service' | 'auto' | 'user';

export interface AidevopsUserAuthOptions {
  env?: Record<string, string | undefined>;
  mode?: string;
  aud?: string;
  sessionKey?: string | null;
  userSessionPresent?: boolean;
  resolveAssertion?: (
    sessionKey: string,
    aud: string,
  ) => Promise<string | null>;
}

export interface AidevopsUserAuthResult {
  mode: AidevopsAuthMode;
  assertion: string | null;
  sessionKey: string | null;
  fallback: boolean;
  /** 已登录用户但无可用断言：调用方必须 401，不得回落共享服务账号。 */
  requiresUserAuth: boolean;
}

export function normalizeAidevopsAuthMode(
  raw: string | undefined,
): AidevopsAuthMode {
  const value = (raw ?? '').trim().toLowerCase();
  if (!value) return 'service';
  if (value === 'service' || value === 'auto' || value === 'user') return value;
  // 非空非法值按 fail-closed 处理，避免拼写错误静默回落共享服务账号
  console.warn(
    `[aidevops] invalid AIDEVOPS_AUTH_MODE=${value}, treating as user (fail-closed)`,
  );
  return 'user';
}

export function getAidevopsAuthMode(
  env: Record<string, string | undefined> = process.env,
): AidevopsAuthMode {
  return normalizeAidevopsAuthMode(env.AIDEVOPS_AUTH_MODE);
}

export function getAidevopsAssertionAud(
  env: Record<string, string | undefined> = process.env,
): string {
  return (env.BFF_UID_ASSERTION_AUD_AIDEVOPS ?? '').trim() || 'aidevops';
}

export async function resolveAidevopsUserAuth(
  c: Context | null,
  options: AidevopsUserAuthOptions = {},
): Promise<AidevopsUserAuthResult> {
  const env = options.env ?? process.env;
  const mode =
    options.mode === undefined
      ? getAidevopsAuthMode(env)
      : normalizeAidevopsAuthMode(options.mode);
  if (mode === 'service') {
    return {
      mode,
      assertion: null,
      sessionKey: null,
      fallback: false,
      requiresUserAuth: false,
    };
  }

  const sessionKey =
    options.sessionKey !== undefined
      ? options.sessionKey
      : c
        ? (getCookie(c, IDP_SESSION_COOKIE) ?? null)
        : null;
  const key = sessionKey || null;
  // Authorization 头也可能代表社区模式的用户凭据；auto 模式下不能仅凭
  // “没有 cookie”就当作服务级调用回落共享服务账号（fail-closed）。
  const authorizationPresent = Boolean(c?.req.header('authorization')?.trim());
  const userSessionPresent =
    options.userSessionPresent !== undefined
      ? options.userSessionPresent
      : Boolean(
          c &&
          (getCookie(c, IDP_SESSION_COOKIE) || getCookie(c, AUTH_COOKIE_NAME)),
        ) ||
        Boolean(key) ||
        authorizationPresent;
  const aud = options.aud ?? getAidevopsAssertionAud(env);
  const resolve = options.resolveAssertion ?? resolveUidAssertion;
  let assertion: string | null = null;
  if (key) {
    assertion = (await resolve(key, aud)) || null;
  }
  // auto 仅对「无用户会话的服务级调用」回落旧通道；已登录用户缺断言必须
  // fail-closed，防止客户端删除 cookie 迫使系统降级到共享服务账号。
  const fallback = !assertion && mode === 'auto' && !userSessionPresent;
  const requiresUserAuth =
    mode === 'user' || (mode === 'auto' && !assertion && userSessionPresent);
  if (fallback) {
    console.warn(
      '[aidevops] user-assertion fallback: no usable uid assertion, keeping legacy identity channel',
    );
  }
  return { mode, assertion, sessionKey: key, fallback, requiresUserAuth };
}

export function invalidateAidevopsUserAssertion(
  result: Pick<AidevopsUserAuthResult, 'sessionKey' | 'assertion'>,
  options: { env?: Record<string, string | undefined>; aud?: string } = {},
): void {
  if (!result.sessionKey) return;
  invalidateUidAssertions(
    result.sessionKey,
    options.aud ?? getAidevopsAssertionAud(options.env ?? process.env),
    result.assertion ?? undefined,
  );
}
