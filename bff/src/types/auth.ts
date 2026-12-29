// @see specs/005-bff-auth-default-tenant/contracts/auth-api.ts (authority source)
/**
 * Contract: BFF Auth Session(P4b)
 *
 * Authority source: specs/005-bff-auth-default-tenant/contracts/auth-api.ts
 * Runtime copy: bff/src/types/auth.ts
 *
 * Constitution references (v1.2.0):
 * - Principle I (BFF-Mediated Frontend):前端认证经 BFF,token 存 HttpOnly cookie
 * - Principle V (Tenant Isolation):AuthSession 携带 backendId/authMode 用于路由
 * - Principle VIII:企业版认证用 member token(imt_*),非 API_SERVER_KEY
 */

import type { AuthMode } from './tenant';

// ---------------------------------------------------------------------------
// AuthSession(BFF 内存,不持久化)
// ---------------------------------------------------------------------------

/**
 * 认证会话,单次请求生命周期(cookie 提取 → 注入 context → 请求结束丢弃)。
 * 由 auth-session 中间件从 cookie 提取 token 后构造。
 *
 * 注:memberId 可选 — 中间件仅从 cookie 提取 token,无法解析 memberId。
 * 需 memberId 的路由(如 /auth/me)通过 token 调 intellect-team /api/members/me 解析。
 */
export interface AuthSession {
  /** intellect-team member ID(可选,路由按需解析) */
  memberId?: string;
  /** imt_* member token(从 cookie 提取) */
  token: string;
  /** 当前租户 ID(从 X-Backend-Id header) */
  backendId: string;
  /**
   * 认证模式(由租户主后端类型推导,见 services/auth-mode.ts;
   * 解析不到时默认 intellect-community)
   */
  authMode: AuthMode;
}

// ---------------------------------------------------------------------------
// Cookie 契约
// ---------------------------------------------------------------------------

/**
 * member token 存储的 cookie 名称。
 *
 * 同域多实例（如根路径门户 + `/tgc` 子路径实例）若共用同名 cookie，会互相覆盖
 * 会话。`BFF_COOKIE_NAME` 用于给各实例取不同名字；缺省保持 `imt_token`
 * 以兼容既有部署。
 */
const DEFAULT_AUTH_COOKIE_NAME = 'imt_token';
const COOKIE_NAME_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

function resolveAuthCookieName(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  return COOKIE_NAME_PATTERN.test(value) ? value : DEFAULT_AUTH_COOKIE_NAME;
}

export const AUTH_COOKIE_NAME = resolveAuthCookieName(process.env.BFF_COOKIE_NAME);

/**
 * cookie 生效路径。子路径实例设 `BFF_COOKIE_PATH=/tgc`，避免与根路径实例
 * 的同名 cookie 互相覆盖；缺省 `/`。
 */
function resolveCookiePath(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value || !value.startsWith('/')) return '/';
  if (value.includes('\n') || value.includes('\r')) return '/';
  // 去掉尾部斜杠（根路径除外）
  const trimmed = value.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

export const AUTH_COOKIE_PATH = resolveCookiePath(process.env.BFF_COOKIE_PATH);

/** cookie 默认有效期:1 天(86400 秒) */
export const AUTH_COOKIE_MAX_AGE = 86400;
