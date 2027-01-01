// @see specs/005-bff-auth-default-tenant/contracts/auth-api.ts (authority source)
/**
 * BFF 统一认证路由 — Multi-Harness P4b。
 *
 * Constitution references (v1.2.0):
 * - Principle I (BFF-Mediated Frontend): 前端认证经 BFF,不直连 intellect-team/intellect-rag
 * - Principle V (Tenant Isolation): 缺省 TenantID=0 不注入 X-Intellect-Team 头
 * - Principle VIII: 企业版认证用 member token(imt_*),BFF 管理操作用 API_SERVER_KEY
 * - Principle VII (YAGNI + Test-First): 路由必有单元测试,不实现 token 刷新
 *
 * 路径映射(按租户有效认证模式分发;认证模式由主后端类型推导,见 services/auth-mode.ts):
 * - intellect-community(默认)/intellect-rag:透传到 intellect-rag /api/v1/auth/* + /api/v1/users/*
 * - intellect-enterprise:调 intellect-team /api/members/* + /api/oauth/*
 *
 * Cookie 规则(企业版):
 * - 登录成功:setCookie(imt_token, token, {httpOnly, sameSite:'lax', path:'/', maxAge:86400})
 * - 登出:setCookie(imt_token, '', {maxAge:0}) 清除
 */

import type { Context } from 'hono';
import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createHash, randomBytes } from 'node:crypto';
import { AUTH_SESSION_KEY, getAuthSession } from '../middleware/auth-session';
import {
  invalidateImtSessionToken,
  isImtSessionRevoked,
  revokeImtSessionLocally,
} from '../middleware/imt-session-guard';
import { resolveAuthMode } from '../services/auth-mode';
import { verifyLogoutToken } from '../services/backchannel-logout';
import {
  BFF_OAUTH_CALLBACK_PATH,
  resolveFrontendBasePath,
  resolveFrontendBaseUrl,
  resolveFrontendHomePath,
  resolvePublicOrigin,
  resolveRouterHomePath,
  shouldUseSecureCookie,
} from '../services/frontend-base';
import {
  buildIdpTokenSetFromGatewayCallback,
  exchangeCodeForIdpTokens,
} from '../services/idp-client';
import {
  isIdpPassthroughUsable,
  loadIdpPassthroughConfig,
} from '../services/idp-config';
import {
  deleteIdpTokens,
  idpSessionKey,
  putIdpTokens,
} from '../services/idp-token-store';
import {
  lookupImtSessions,
  recordImtSession,
  removeImtSessions,
} from '../services/imt-session-map';
import { memberIdCache } from '../services/member-id-cache';
import { resolveRagBackendId } from '../services/rag-plugin-backend';
import { loadSsoConfig } from '../services/sso-config';
import {
  buildIdpChainLoginUrl,
  hasUsableIdpSession,
  IDP_RETURN_TO_COOKIE,
  shouldChainIdpAfterSso,
} from '../services/sso-idp-chain';
import { getLoginProviders } from '../services/sso-providers';
import { clearSsoProviderCookie } from '../services/sso-state';
import {
  IDP_SESSION_COOKIE,
  invalidateUidAssertions,
} from '../services/uid-assertion-exchange';
import type { AuthSession } from '../types/auth';
import {
  AUTH_COOKIE_MAX_AGE,
  AUTH_COOKIE_NAME,
  AUTH_COOKIE_PATH,
} from '../types/auth';
import type { BackendStore, HarnessStore } from '../types/stores';
import type { AuthMode } from '../types/tenant';
import { getKbPlatformBaseUrl } from '../utils/kb-platform-base-url';
import { resolveRagBaseUrl } from '../utils/rag-base-url';

// 兼容：历史上这些 helper 定义在本文件并被外部 import；现真源在 services/frontend-base。
export {
  resolveFrontendBasePath,
  resolveFrontendBaseUrl,
  resolveFrontendHomePath,
  resolvePublicOrigin,
  resolveRouterHomePath,
};

/**
 * OAuth state cookie 名(用于 CSRF 防护,在 /auth/login/:channel 时写入,
 * /auth/oauth/callback 时校验)。
 */
const OAUTH_STATE_COOKIE_NAME = 'oauth_state';

/** B1：BFF 自有 OIDC 登录的一次性 state / PKCE verifier cookie。 */
const IDP_STATE_COOKIE = 'bff_idp_state';
const IDP_VERIFIER_COOKIE = 'bff_idp_verifier';
const IDP_SESSION_MAX_AGE = 8 * 60 * 60;
/** OAuth state cookie 有效期(10 分钟,覆盖 OAuth 跳转时间) */
const OAUTH_STATE_COOKIE_MAX_AGE = 600;

/** 登出后一次性强制重新认证（prompt=login）标记。 */
const SSO_FORCE_PROMPT_COOKIE = 'sso_force_prompt';
const SSO_FORCE_PROMPT_MAX_AGE = 300;
/** 登录深链回跳，值与 state 绑定，防多标签页串用。 */
const OAUTH_RETURN_TO_COOKIE = 'oauth_return_to';
const OAUTH_RETURN_TO_MAX_AGE = 600;

// ---------------------------------------------------------------------------
// intellect-team API 响应类型(企业版模式用)
// ---------------------------------------------------------------------------

interface MemberLoginResponse {
  // intellect-team /api/members/login 返回嵌套 member 对象
  // (不是扁平的 member_id/display_name/role)
  token: string;
  member: {
    id: string;
    display_name: string;
    enabled: number;
    role: string;
  };
  email?: string | null;
}

interface MemberInfoResponse {
  // intellect-team /api/members/me 返回扁平字段,id 即 member id
  id: string;
  display_name: string;
  role: string;
  enabled?: number;
  email?: string | null;
}

// ---------------------------------------------------------------------------
// intellect-rag 透传类型(社区版模式用)
// ---------------------------------------------------------------------------

interface RagLoginResponse {
  access_token?: string;
  email?: string;
  nickname?: string;
  avatar?: string;
  role?: string;
}

// ---------------------------------------------------------------------------
// 路由定义
// ---------------------------------------------------------------------------

interface AuthVariables {
  backendStore: BackendStore;
  harnessStore: HarnessStore;
  [AUTH_SESSION_KEY]?: AuthSession;
}

export const authRoutes = new Hono<{ Variables: AuthVariables }>();

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ok<T>(data: T, message = 'success') {
  return { code: 0, message, data };
}

function fail(code: number, message: string) {
  return { code, message, data: null };
}

/**
 * 获取 tenant 的有效认证模式:由主后端类型推导(services/auth-mode),不再读取存储字段。
 * 租户或主后端解析不到时默认 intellect-community(向后兼容)。
 */
export function getAuthMode(
  backendStore: BackendStore | undefined,
  harnessStore: HarnessStore | undefined,
  tenantId: string,
): AuthMode {
  return resolveAuthMode(backendStore?.getBackend(tenantId), harnessStore);
}

/**
 * D-04: resolve the tenant for a login request.
 *
 * - Explicit `X-Backend-Id` wins.
 * - Without it, a single configured tenant is used explicitly.
 * - Multiple tenants are ambiguous: return `tenant_required` instead of
 *   silently authenticating against tenant '0'.
 * - No tenants configured (community first run) keeps the '0' default.
 */
function resolveLoginTenant(
  headerValue: string | undefined,
  backendStore: BackendStore | undefined,
): { tenantId: string } | { error: 'tenant_required' } {
  const header = (headerValue || '').trim();
  const tenants = backendStore?.listBackends() ?? [];
  if (header) {
    // 只要存在已注册租户，显式选择就必须命中，否则会回落 community
    // 认证模式，绕过企业登录（单租户部署同样适用）。
    if (tenants.length > 0 && !tenants.some((t) => t.id === header)) {
      return { error: 'tenant_required' };
    }
    return { tenantId: header };
  }
  if (tenants.length === 1) return { tenantId: tenants[0].id };
  if (tenants.length > 1) return { error: 'tenant_required' };
  return { tenantId: '0' };
}

/**
 * 获取企业版后端 baseUrl + apiServerKey。
 * 从 HarnessStore 按 tenant.intellectBackendId 读取对应 intellect-team 实例的 endpoint。
 * 多租户隔离:不同 BffTenant 绑定不同 intellectBackendId,即不同 intellect-team 实例。
 * Constitution Principle V (Tenant Isolation via multi-instance)。
 *
 * @returns null 表示 tenant 不存在或 backend 未配置(调用方应返回 502)
 */
export function getEnterpriseBackend(
  backendStore: BackendStore | undefined,
  harnessStore: HarnessStore | undefined,
  tenantId: string,
): { baseUrl: string; apiServerKey: string } | null {
  if (!backendStore || !harnessStore) return null;
  const tenant = backendStore.getBackend(tenantId);
  if (!tenant) return null;
  const backend = harnessStore.get(tenant.intellectBackendId);
  if (!backend) return null;
  return {
    baseUrl: backend.endpoint,
    apiServerKey: backend.adminToken,
  };
}

// ---------------------------------------------------------------------------
// Enterprise /auth/me profile merge (F-PROFILE-01 / kbapp-profile Phase 1)
// ---------------------------------------------------------------------------
// The enterprise session identity (member_id/display_name/role/email) comes
// from the gateway, while application-level preferences (avatar / timezone /
// language / color_schema) live in kb-app's kb_user_preferences table (new
// source, BFF_PROFILE_SOURCE=kbapp) or the legacy rag-go user row (rollback
// default). Any failure degrades to the gateway fields so session probing and
// login never break because a profile is unavailable.

interface EnterpriseProfileRow {
  id?: string;
  nickname?: string | null;
  email?: string | null;
  avatar?: string | null;
  timezone?: string | null;
  language?: string | null;
  color_schema?: string | null;
}

export type ProfileSource = 'kbapp' | 'rag';

/** Read-source switch for /auth/me profile fields (default rag = rollback). */
export function resolveProfileSource(
  env: NodeJS.ProcessEnv = process.env,
): ProfileSource {
  return (env.BFF_PROFILE_SOURCE ?? '').trim().toLowerCase() === 'kbapp'
    ? 'kbapp'
    : 'rag';
}

/** Write-source switch; unset follows BFF_PROFILE_SOURCE, default rag. */
export function resolveProfileWriteSource(
  env: NodeJS.ProcessEnv = process.env,
): ProfileSource {
  const raw = (env.BFF_PROFILE_WRITE ?? '').trim().toLowerCase();
  if (raw) return raw === 'kbapp' ? 'kbapp' : 'rag';
  return resolveProfileSource(env);
}

/** True for the synthetic placeholders EnsureUserShell writes on projection. */
function isSyntheticProfileField(
  value: string,
  memberId: string,
  profileId?: string,
): boolean {
  if (!value) return true;
  const bare = memberId.startsWith('mem_') ? memberId.slice(4) : memberId;
  if (value === memberId || value === bare) return true;
  if (profileId && value === profileId) return true;
  return /^mem_[0-9a-f]+$/i.test(value);
}

/**
 * Identity headers injected into downstream profile calls. Uses the same
 * tenant-header source as proxy.ts: the instance-level
 * HarnessBackend.intellectTenantId (not BffTenant.intellectTenantId, which is
 * the legacy team id). Returns null when the tenant/backend is incomplete.
 */
function enterpriseIdentityHeaders(
  c: Context<{ Variables: AuthVariables }>,
  tenantId: string,
  memberId: string,
  role: string | undefined,
): Record<string, string> | null {
  const backendStore = c.get('backendStore');
  const harnessStore = c.get('harnessStore');
  if (!backendStore || !harnessStore) return null;
  const tenant = backendStore.getBackend(tenantId);
  const mainBackend = tenant
    ? harnessStore.get(tenant.intellectBackendId)
    : undefined;
  const intellectTenantId = mainBackend?.intellectTenantId?.trim() ?? '';
  if (!intellectTenantId) return null;

  const headers: Record<string, string> = {
    'X-Intellect-User': memberId,
    'X-Intellect-Tenant': intellectTenantId,
  };
  if (role) headers['X-Intellect-Role'] = role;
  const serviceToken = process.env.BFF_RAG_SERVICE_TOKEN?.trim();
  if (serviceToken) headers['X-Intellect-Service-Token'] = serviceToken;
  return headers;
}

function enterpriseRagProfileBase(
  c: Context<{ Variables: AuthVariables }>,
  tenantId: string,
): string | null {
  const backendStore = c.get('backendStore');
  const harnessStore = c.get('harnessStore');
  if (!backendStore || !harnessStore) return null;
  const tenant = backendStore.getBackend(tenantId);
  const ragBackendId = resolveRagBackendId(tenant, tenantId, harnessStore);
  if (!ragBackendId) return null;
  const ragBackend = harnessStore.get(ragBackendId);
  if (!ragBackend?.endpoint) return null;
  return resolveRagBaseUrl('/api/v1/users/me', ragBackend.endpoint);
}

async function fetchEnterpriseProfile(
  url: string,
  headers: Record<string, string>,
  logLabel: string,
): Promise<EnterpriseProfileRow | null> {
  try {
    const resp = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(3000),
    });
    if (!resp.ok) return null;
    const body = (await resp.json()) as {
      code?: number;
      data?: EnterpriseProfileRow;
    };
    if (body?.code !== 0 || !body.data) return null;
    return body.data;
  } catch (err) {
    console.warn(
      `[auth] ${logLabel} profile merge skipped:`,
      (err as Error).message,
    );
    return null;
  }
}

async function fetchEnterpriseRagProfile(
  c: Context<{ Variables: AuthVariables }>,
  tenantId: string,
  memberId: string,
  role: string | undefined,
): Promise<EnterpriseProfileRow | null> {
  const headers = enterpriseIdentityHeaders(c, tenantId, memberId, role);
  const baseUrl = enterpriseRagProfileBase(c, tenantId);
  if (!headers || !baseUrl) return null;
  return fetchEnterpriseProfile(
    `${baseUrl}/api/v1/users/me`,
    headers,
    'enterprise /auth/me',
  );
}

async function fetchEnterpriseKbAppProfile(
  c: Context<{ Variables: AuthVariables }>,
  tenantId: string,
  memberId: string,
  role: string | undefined,
): Promise<EnterpriseProfileRow | null> {
  const headers = enterpriseIdentityHeaders(c, tenantId, memberId, role);
  if (!headers) return null;
  return fetchEnterpriseProfile(
    `${getKbPlatformBaseUrl()}/api/v1/users/me`,
    headers,
    'enterprise /auth/me kb-app',
  );
}

// BFF_OAUTH_CALLBACK_PATH 由 services/frontend-base.ts 定义并在此 re-export，
// 保持既有 import 路径（routes/auth）不破坏；唯一真源在共享模块。
export { BFF_OAUTH_CALLBACK_PATH };

/** 配置告警只发一次(env 读取发生在每请求,避免刷屏;测试可经 resetOAuthConfigWarning 重置) */
let oauthConfigWarned = false;

/** 重置配置告警状态(单测用) */
export function resetOAuthConfigWarning(): void {
  oauthConfigWarned = false;
}

/**
 * 解析本 BFF 的公开 OAuth 回调 URL(F-CB-01 修复)。
 *
 * intellect-team 的 GET /api/oauth/login/{provider} 仅在显式携带 `?redirect_uri=`
 * 时使用传入值,否则按请求 Host 推导为 intellect-team 自身回调 —— 导致 IdP 回调
 * 落不到 BFF,/auth/oauth/callback 处理器永不触发。因此 BFF 发起时必须显式传。
 *
 * 取值顺序:
 * 1. env `BFF_OAUTH_REDIRECT_URI`(完整回调 URL;生产推荐,防 Host 伪造);
 * 2. 转发头(X-Forwarded-Proto/X-Forwarded-Host)或请求自身 proto/Host 推导。
 */
export function resolveOAuthRedirectUri(c: {
  req: { header(name: string): string | undefined; url: string };
}): string {
  const configured = process.env.BFF_OAUTH_REDIRECT_URI?.trim();
  if (configured) {
    // 配置形态自检(评审 F-Q4):env 应是本 BFF 的完整回调 URL;形态不符大概率是
    // 配置错误(如填成了站点根或别的服务回调),告警提示 —— 最终仍由 IdP 白名单
    // fail-closed,这里只做可观测性提示,不改变行为。
    if (!configured.endsWith(BFF_OAUTH_CALLBACK_PATH) && !oauthConfigWarned) {
      oauthConfigWarned = true;
      console.warn(
        `[auth] BFF_OAUTH_REDIRECT_URI 未以 ${BFF_OAUTH_CALLBACK_PATH} 结尾,请确认是否为本 BFF 公开回调: ${configured}`,
      );
    }
    return configured;
  }
  return `${resolvePublicOrigin(c)}${BFF_OAUTH_CALLBACK_PATH}`;
}

/** 登出链 IdP（A2）/back-channel 接收端（A1）的 env 读取。 */
const getIdpLogoutUrl = () =>
  process.env.BFF_OAUTH_IDP_LOGOUT_URL?.trim() || '';
const getIdpIssuer = () => process.env.BFF_OAUTH_IDP_ISSUER?.trim() || '';
const getExpectedAud = () =>
  process.env.BFF_OAUTH_EXPECTED_AUD?.trim() || 'ia-intellect-team';

/**
 * 登录流程失败回登录页+错误参数（B1）：浏览器导航 302，前端 login-next 读取
 * ssoError 展示提示——替换原 502 裸 JSON（UX-01）。
 */
function ssoErrorRedirect(
  // 评审修复(L-RP1-03):结构桩类型缺 redirect——改用既有 Hono Context 泛型
  // (与 L269/L290/L325 的既有口径一致)。
  c: Context<{ Variables: AuthVariables }>,
  code: string,
) {
  const base = resolveFrontendBaseUrl(c);
  return c.redirect(
    `${base}/login-next?ssoError=${encodeURIComponent(code)}`,
    302,
  );
}

/**
 * 回调失败回登录页并强制展示本地入口（B1）。`ssoFallback=1` 让前端停止自动跳转，
 * 避免「失败 → 自动再跳」循环。
 */
function ssoFallbackRedirect(
  c: Context<{ Variables: AuthVariables }>,
  code: string,
) {
  const base = resolveFrontendBaseUrl(c);
  return c.redirect(
    `${base}/login-next?ssoError=${encodeURIComponent(code)}&ssoFallback=1`,
    302,
  );
}

/** return_to 只允许同源相对路径；拒绝跳回登录页自身（防开放重定向与循环）。 */
function sanitizeReturnTo(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value || !value.startsWith('/')) return '';
  if (value.startsWith('//') || value.startsWith('/\\')) return '';
  // 控制字符检查用码点判断（no-control-regex 规则禁止 \x00-\x1f 字面量）。
  const hasControlChar = [...value].some((ch) => {
    const code = ch.charCodeAt(0);
    return code < 0x20 || code === 0x7f || ch === '\\';
  });
  if (hasControlChar) return '';
  const path = value.split('?')[0];
  if (path === '/login' || path === '/login-next') return '';
  // 只允许回到页面路径：禁止跳回 API/网关端点，避免登录后被诱导触发同源 GET。
  if (path === '/api' || path.startsWith('/api/')) return '';
  if (path === '/intellect-gateway' || path.startsWith('/intellect-gateway/'))
    return '';
  return value;
}

function encodeReturnTo(state: string, returnTo: string): string {
  return Buffer.from(
    JSON.stringify({ s: state, r: returnTo }),
    'utf-8',
  ).toString('base64url');
}

function decodeReturnTo(raw: string | undefined, state: string): string {
  if (!raw) return '';
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf-8'),
    ) as {
      s?: string;
      r?: string;
    };
    if (parsed.s !== state) return '';
    return sanitizeReturnTo(parsed.r);
  } catch {
    return '';
  }
}

const ALLOWED_PROMPTS = new Set(['login', 'none', 'consent', 'select_account']);

/**
 * 向 intellect-team 后端发起请求,自动注入 Authorization header。
 * 消除各路由中重复的 header 构造和 URL 拼接。
 */
export async function enterpriseFetch(
  backend: { baseUrl: string; apiServerKey: string },
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${backend.baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${backend.apiServerKey}`,
      ...init?.headers,
    },
  });
}

// ---------------------------------------------------------------------------
// GET /api/bff/auth/config — 认证配置(公开,无需登录)
// ---------------------------------------------------------------------------

authRoutes.get('/auth/config', (c) => {
  // 公开端点:缺省 TenantID="0"(向后兼容,未传 header 时返回 intellect-rag 默认模式)
  const tenantId = c.req.header('X-Backend-Id') || '0';
  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);
  // gap-audit P0-6：前端拿到 postLoginPath 后密码登录/已登录跳转不再写死 '/'，
  // 子路径实例可直接落门户（BFF_OAUTH_FRONTEND_HOME=/tgc/aihub/dev）。
  const ssoConfig = loadSsoConfig();
  return c.json(
    ok({
      authMode,
      postLoginPath: resolveRouterHomePath(),
      // 自动跳转只在企业版且统一认证开启时生效；默认关闭，灰度后开启。
      sso: {
        enabled: ssoConfig.enabled,
        autoRedirect:
          authMode === 'intellect-enterprise' &&
          ssoConfig.enabled &&
          ssoConfig.autoRedirect,
        defaultProvider: ssoConfig.defaultProvider,
      },
    }),
  );
});

// ---------------------------------------------------------------------------
// POST /api/bff/auth/login — 登录
// ---------------------------------------------------------------------------

authRoutes.post('/auth/login', async (c) => {
  const backendStore = c.get('backendStore');
  const tenantResolution = resolveLoginTenant(
    c.req.header('X-Backend-Id'),
    backendStore,
  );
  if ('error' in tenantResolution) {
    return c.json(
      fail(400, 'Tenant is unavailable; select a valid tenant before login'),
      400,
    );
  }
  const tenantId = tenantResolution.tenantId;

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json(fail(400, 'Request body must be JSON'), 400);
  }

  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  if (authMode === 'intellect-enterprise') {
    // 企业版:调 intellect-team POST /api/members/login
    const { login_name, email, password } = body as {
      login_name?: string;
      email?: string;
      password?: string;
    };
    // email → login_name 映射(前端社区版字段兼容)
    const resolvedLoginName = login_name ?? email;
    if (!resolvedLoginName || !password) {
      return c.json(
        fail(400, 'login_name (or email) and password are required'),
        400,
      );
    }

    const backend = getEnterpriseBackend(
      backendStore,
      c.get('harnessStore'),
      tenantId,
    );
    if (!backend) {
      return c.json(
        fail(502, 'Enterprise backend not configured for tenant'),
        502,
      );
    }
    let resp: Response;
    try {
      resp = await enterpriseFetch(backend, '/api/members/login', {
        method: 'POST',
        body: JSON.stringify({ login_name: resolvedLoginName, password }),
      });
    } catch (err) {
      console.error(
        '[auth] intellect-team login fetch error:',
        (err as Error).message,
      );
      return c.json(fail(502, 'intellect-team unreachable'), 502);
    }

    if (resp.status === 401) {
      return c.json(fail(401, 'Invalid credentials'), 401);
    }
    if (resp.status === 429) {
      // gateway brute-force 锁定:透传上游错误信息,避免前端误判为凭证错误
      const body = (await resp.json().catch(() => ({
        message: 'Too many failed attempts. Try again later.',
      }))) as { message?: string };
      return c.json(
        fail(429, body.message ?? 'Too many failed attempts. Try again later.'),
        429,
      );
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(`[auth] intellect-team login failed: ${resp.status}`, text);
      return c.json(
        fail(resp.status, 'intellect-team login failed'),
        resp.status as 400 | 403 | 423 | 500 | 502 | 503,
      );
    }

    const data = (await resp.json()) as MemberLoginResponse;

    // 设置 HttpOnly cookie(Principle I:token 不暴露给前端 JS)
    setCookie(c, AUTH_COOKIE_NAME, data.token, {
      httpOnly: true,
      sameSite: 'Lax',
      path: AUTH_COOKIE_PATH,
      maxAge: AUTH_COOKIE_MAX_AGE,
      secure: shouldUseSecureCookie(),
    });

    // 返回不含 token 的 body(token 只在 cookie)
    // intellect-team /api/members/login 响应格式:{token, member:{id,...}, email}
    // 扁平化为前端期望的 {member_id, display_name, role, email} 结构。
    return c.json(
      ok({
        member_id: data.member?.id,
        display_name: data.member?.display_name,
        role: data.member?.role,
        email: data.email ?? null,
        // D-04: echo the tenant the BFF actually authenticated against.
        tenant_id: tenantId,
      }),
    );
  }

  // 社区版:透传到 intellect-rag /api/v1/auth/login
  // D-PYF-07 (pyexit-final 2026-12-12): 社区腿改 RULES 感知——RAG_GO_RULES 的
  // /api/v1/auth 条目把登录链切 rag-go（withIdentity 含 itsdangerous 通道，
  // 同钥同列，Python 签发的旧会话令牌同样可解析）；未配置规则时回落
  // INTELLECT_RAG_URL（旧行为）。原「刻意不走 RULES」注释的前提
  // （rag-go 只认身份头）已随 api-token 通道与其 dangerous 通道收编失效。
  const ragBaseUrl = resolveRagBaseUrl('/api/v1/auth/login');

  let resp: Response;
  try {
    resp = await fetch(`${ragBaseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(
      '[auth] intellect-rag login fetch error:',
      (err as Error).message,
    );
    return c.json(fail(502, 'intellect-rag unreachable'), 502);
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(`[auth] intellect-rag login failed: ${resp.status}`, text);
    return c.json(
      fail(resp.status, 'intellect-rag login failed'),
      resp.status as 400 | 401 | 500 | 502,
    );
  }

  // Intellect-RAG 响应已是 {code, data, message} 格式,直接透传,不再用 ok() 包装
  // (避免双层嵌套 {code:0, data:{code:0, data:{...}}})
  const data = (await resp.json()) as RagLoginResponse & {
    code?: number;
    data?: unknown;
    message?: string;
  };
  const authorizationHeader = resp.headers.get('Authorization');

  // 若 Intellect-RAG 响应已是 {code:0, data:{...}} 格式,补充 access_token 到 data
  if (authorizationHeader && data.data && typeof data.data === 'object') {
    (data.data as Record<string, unknown>).access_token = authorizationHeader;
  } else if (authorizationHeader) {
    (data as RagLoginResponse).access_token = authorizationHeader;
  }

  const response = c.json(data);
  if (authorizationHeader) {
    response.headers.set('Authorization', authorizationHeader);
  }
  return response;
});

// ---------------------------------------------------------------------------
// GET /api/bff/auth/me — 获取当前用户信息
// ---------------------------------------------------------------------------

authRoutes.get('/auth/me', async (c) => {
  // 缺省 X-Backend-Id 默认为 '0'(向后兼容,与其他端点一致)
  const tenantId = c.req.header('X-Backend-Id') || '0';

  // 4.4.27：本地已撤销标记的 token 一律 401（不依赖上游吊销是否成功）。
  const revokedCheck = getCookie(c, AUTH_COOKIE_NAME);
  if (revokedCheck && isImtSessionRevoked(revokedCheck)) {
    return c.json(fail(401, 'Unauthorized'), 401);
  }

  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  if (authMode !== 'intellect-enterprise') {
    // D-PYF-07 (pyexit-final 2026-12-12): 社区 /auth/me 改 RULES 感知——
    // rag-go withIdentity 含 itsdangerous 通道（同钥同列），Python 签发的
    // 旧会话令牌与 rag-go 新签发令牌均可解析；未配规则回落旧行为。
    const ragBaseUrl = resolveRagBaseUrl('/api/v1/users/me');
    const authHeader = c.req.header('Authorization');
    if (!authHeader) {
      return c.json(
        fail(401, 'Unauthorized: missing Authorization header'),
        401,
      );
    }

    let resp: Response;
    try {
      resp = await fetch(`${ragBaseUrl}/api/v1/users/me`, {
        method: 'GET',
        headers: {
          Authorization: authHeader,
        },
      });
    } catch (err) {
      console.error(
        '[auth] intellect-rag /me fetch error:',
        (err as Error).message,
      );
      return c.json(fail(502, 'intellect-rag unreachable'), 502);
    }

    if (resp.status === 401) {
      return c.json(fail(401, 'Unauthorized'), 401);
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(`[auth] intellect-rag /me failed: ${resp.status}`, text);
      return c.json(fail(502, 'intellect-rag /users/me failed'), 502);
    }

    // Intellect-RAG 响应已是 {code, data, message} 格式,直接透传
    const data = await resp.json().catch(() => ({}));
    return c.json(data);
  }

  const session = getAuthSession(c);
  if (!session) {
    return c.json(fail(401, 'Unauthorized: no valid session cookie'), 401);
  }

  // 企业版模式:调 intellect-team GET /api/members/me(用 member token 鉴权)
  const backend = getEnterpriseBackend(
    backendStore,
    c.get('harnessStore'),
    tenantId,
  );
  if (!backend) {
    return c.json(
      fail(502, 'Enterprise backend not configured for tenant'),
      502,
    );
  }
  const { baseUrl } = backend;

  let resp: Response;
  try {
    resp = await fetch(`${baseUrl}/api/members/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
    });
  } catch (err) {
    console.error(
      '[auth] intellect-team /me fetch error:',
      (err as Error).message,
    );
    return c.json(fail(502, 'intellect-team unreachable'), 502);
  }

  if (resp.status === 401) {
    // 4.4.27：上游明确判定会话已失效时，同步清理 BFF 侧会话/成员缓存，
    // 避免 proxy/v1 在 60s 正向缓存窗口内仍放行同一 token。
    invalidateImtSessionToken(session.token);
    memberIdCache.invalidate(session.backendId || tenantId, session.token);
    return c.json(fail(401, 'Unauthorized'), 401);
  }
  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(`[auth] intellect-team /me failed: ${resp.status}`, text);
    return c.json(fail(502, 'intellect-team /me failed'), 502);
  }

  const data = (await resp.json()) as MemberInfoResponse;
  // 企业版 /auth/me 返回 member 身份（member_id/display_name/role/email）+
  // rag profile 字段（nickname/avatar/timezone/language/color_schema）：
  // 资料页与顶栏/侧栏头像昵称都读 /auth/me，缺后者会让用户名/头像/时区恒空。
  const profile =
    resolveProfileSource() === 'kbapp'
      ? await fetchEnterpriseKbAppProfile(c, tenantId, data.id, data.role)
      : await fetchEnterpriseRagProfile(c, tenantId, data.id, data.role);
  const profileNickname =
    typeof profile?.nickname === 'string' ? profile.nickname.trim() : '';
  const nicknameIsSynthetic = isSyntheticProfileField(
    profileNickname,
    data.id,
    profile?.id,
  );
  const profileEmail =
    typeof profile?.email === 'string' ? profile.email.trim() : '';
  const emailIsSynthetic = !profileEmail || /@team\.local$/i.test(profileEmail);
  return c.json(
    ok({
      id: profile?.id ?? data.id,
      member_id: data.id,
      display_name: data.display_name,
      role: data.role,
      // gateway email is authoritative; fall back to a real profile email
      email: data.email ?? (emailIsSynthetic ? null : profileEmail),
      // a user-edited nickname wins; synthetic mem_<hex> placeholders fall back
      nickname: nicknameIsSynthetic ? data.display_name : profileNickname,
      avatar: profile?.avatar ?? null,
      timezone: profile?.timezone ?? null,
      language: profile?.language ?? null,
      color_schema: profile?.color_schema ?? null,
    }),
  );
});

// ---------------------------------------------------------------------------
// PATCH /api/bff/auth/me — 更新个人偏好（头像/时区/语言/配色）
// ---------------------------------------------------------------------------
// Enterprise mode: identity fields (display_name/nickname/email/password/role)
// are owned by the identity provider and rejected here (400). Only the four
// preference keys are accepted and forwarded to kb-app (BFF_PROFILE_WRITE=kbapp)
// or rag-go (rollback). Community mode forwards the legacy payload (nickname/
// password etc.) to rag /api/v1/users/me with the caller's Authorization.
const PROFILE_WRITABLE_FIELDS = new Set([
  'avatar',
  'timezone',
  'language',
  'color_schema',
]);
const MAX_PROFILE_BODY_BYTES = 512 * 1024;
const MAX_PROFILE_FIELDS = 8;
const MAX_PROFILE_FIELD_NAME = 64;

type ProfileBodyRead =
  | { kind: 'too-large' }
  | { kind: 'invalid' }
  | { kind: 'ok'; value: Record<string, unknown> };

/** Read and parse the profile body while enforcing the size cap during the
 * read (Content-Length alone is bypassable with chunked bodies). */
async function readProfileBody(req: Request): Promise<ProfileBodyRead> {
  const declared = req.headers.get('content-length');
  if (declared !== null) {
    const declaredBytes = Number(declared);
    if (
      Number.isFinite(declaredBytes) &&
      declaredBytes > MAX_PROFILE_BODY_BYTES
    ) {
      return { kind: 'too-large' };
    }
  }
  const stream = req.body;
  if (!stream) return { kind: 'invalid' };
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > MAX_PROFILE_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { kind: 'too-large' };
      }
      chunks.push(value);
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // already released by cancel()
    }
  }
  if (total === 0) return { kind: 'invalid' };
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(merged));
  } catch {
    return { kind: 'invalid' };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { kind: 'invalid' };
  }
  return { kind: 'ok', value: parsed as Record<string, unknown> };
}

// SEC-KBP-05（2027-01-01）：PATCH /auth/me 的轻量 CSRF 纵深防御。
// Cookie 通道（imt_token SameSite=Lax）本已阻止跨站请求携带 Cookie；这里再校验
// Origin/Referer 是否在允许来源内（无 Origin/Referer 的非浏览器客户端保持放行）。
// 允许来源 = CORS_ALLOWED_ORIGINS（与 bff/src/index.ts 的 CORS 配置同源），
// 未配置时回落本地开发默认值。
const DEFAULT_PROFILE_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:9391',
];

export function resolveAllowedProfileOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const configured = (env.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return configured.length > 0 ? configured : DEFAULT_PROFILE_ALLOWED_ORIGINS;
}

/** True when the request carries no Origin/Referer or its origin is allowed. */
export function isProfileRequestOriginAllowed(
  headers: { origin?: string; referer?: string },
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const allowed = resolveAllowedProfileOrigins(env);
  let origin = headers.origin?.trim();
  if (!origin && headers.referer) {
    try {
      origin = new URL(headers.referer.trim()).origin;
    } catch {
      origin = undefined;
    }
  }
  if (!origin) return true;
  return allowed.includes(origin);
}

authRoutes.patch('/auth/me', async (c) => {
  const tenantId = c.req.header('X-Backend-Id') || '0';
  if (
    !isProfileRequestOriginAllowed({
      origin: c.req.header('origin'),
      referer: c.req.header('referer'),
    })
  ) {
    return c.json(fail(403, 'Cross-site profile update is not allowed'), 403);
  }
  const revokedCheck = getCookie(c, AUTH_COOKIE_NAME);
  if (revokedCheck && isImtSessionRevoked(revokedCheck)) {
    return c.json(fail(401, 'Unauthorized'), 401);
  }

  const bodyRead = await readProfileBody(c.req.raw);
  if (bodyRead.kind === 'too-large') {
    return c.json(fail(413, 'Profile payload too large'), 413);
  }
  if (bodyRead.kind === 'invalid') {
    return c.json(fail(400, 'Request body must be a JSON object'), 400);
  }
  const body = bodyRead.value;

  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  if (authMode !== 'intellect-enterprise') {
    // Community mode: keep the legacy rag-go profile write path.
    const authHeader = c.req.header('Authorization');
    if (!authHeader) {
      return c.json(
        fail(401, 'Unauthorized: missing Authorization header'),
        401,
      );
    }
    const ragBaseUrl = resolveRagBaseUrl('/api/v1/users/me');
    let resp: Response;
    try {
      resp = await fetch(`${ragBaseUrl}/api/v1/users/me`, {
        method: 'PATCH',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      console.error(
        '[auth] intellect-rag profile patch fetch error:',
        (err as Error).message,
      );
      return c.json(fail(502, 'intellect-rag unreachable'), 502);
    }
    const text = await resp.text().catch(() => '');
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (resp.ok && parsed && typeof parsed === 'object') {
      return c.json(parsed as Record<string, unknown>, 200);
    }
    if (resp.status === 401) {
      return c.json(fail(401, 'Unauthorized'), 401);
    }
    return c.json(
      fail(resp.status || 502, 'intellect-rag profile update failed'),
      (resp.status || 502) as 400 | 401 | 403 | 502 | 503,
    );
  }

  const session = getAuthSession(c);
  if (!session) {
    return c.json(fail(401, 'Unauthorized: no valid session cookie'), 401);
  }

  const keys = Object.keys(body);
  if (keys.length === 0) {
    return c.json(fail(400, 'No profile fields to update'), 400);
  }
  if (keys.length > MAX_PROFILE_FIELDS) {
    return c.json(fail(400, 'Too many profile fields'), 400);
  }
  const rejected = keys.filter((k) => !PROFILE_WRITABLE_FIELDS.has(k));
  if (rejected.length > 0) {
    const shown = rejected
      .map((k) =>
        k.length > MAX_PROFILE_FIELD_NAME
          ? `${k.slice(0, MAX_PROFILE_FIELD_NAME)}…`
          : k,
      )
      .join(', ');
    return c.json(fail(400, `Field(s) not editable: ${shown}`), 400);
  }
  const payload: Record<string, unknown> = {};
  for (const key of keys) payload[key] = body[key];

  // Validate the session and resolve the member id/role from the gateway.
  const backend = getEnterpriseBackend(
    backendStore,
    c.get('harnessStore'),
    tenantId,
  );
  if (!backend) {
    return c.json(
      fail(502, 'Enterprise backend not configured for tenant'),
      502,
    );
  }
  let meResp: Response;
  try {
    meResp = await fetch(`${backend.baseUrl}/api/members/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${session.token}`,
        'Content-Type': 'application/json',
      },
    });
  } catch (err) {
    console.error(
      '[auth] intellect-team /me fetch error:',
      (err as Error).message,
    );
    return c.json(fail(502, 'intellect-team unreachable'), 502);
  }
  if (meResp.status === 401) {
    invalidateImtSessionToken(session.token);
    memberIdCache.invalidate(session.backendId || tenantId, session.token);
    return c.json(fail(401, 'Unauthorized'), 401);
  }
  if (!meResp.ok) {
    const text = await meResp.text().catch(() => '');
    console.error(`[auth] intellect-team /me failed: ${meResp.status}`, text);
    return c.json(fail(502, 'intellect-team /me failed'), 502);
  }
  let me: MemberInfoResponse;
  try {
    me = (await meResp.json()) as MemberInfoResponse;
  } catch (err) {
    console.error(
      '[auth] intellect-team /me JSON parse error:',
      (err as Error).message,
    );
    return c.json(fail(502, 'intellect-team /me invalid response'), 502);
  }
  const headers = enterpriseIdentityHeaders(c, tenantId, me.id, me.role);
  if (!headers) {
    return c.json(
      fail(502, 'Enterprise backend not configured for tenant'),
      502,
    );
  }

  const source = resolveProfileWriteSource();
  const url =
    source === 'kbapp'
      ? `${getKbPlatformBaseUrl()}/api/v1/users/me`
      : (() => {
          const base = enterpriseRagProfileBase(c, tenantId);
          return base ? `${base}/api/v1/users/me` : null;
        })();
  if (!url) {
    return c.json(fail(502, 'Enterprise profile backend not configured'), 502);
  }
  let upResp: Response;
  try {
    upResp = await fetch(url, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.error(
      `[auth] enterprise profile update (${source}) fetch error:`,
      (err as Error).message,
    );
    return c.json(fail(502, 'Profile update failed'), 502);
  }
  const upBody = (await upResp.json().catch(() => null)) as {
    code?: number;
    message?: string;
    data?: unknown;
  } | null;
  if (!upResp.ok) {
    // A 401 from kb-app means BFF's service token / identity headers were
    // rejected (configuration error), not that the user's session expired:
    // surface it as 502 so the enterprise frontend does not treat it as a
    // session failure and re-probe /auth/me (SEC-KBP-08).
    if (source === 'kbapp' && upResp.status === 401) {
      console.error(
        '[auth] enterprise profile update (kbapp) credential rejected (401) — check BFF_RAG_SERVICE_TOKEN and identity headers',
      );
      return c.json(fail(502, 'Profile service unavailable'), 502);
    }
    return c.json(
      fail(upResp.status, upBody?.message ?? 'Profile update failed'),
      upResp.status as 400 | 401 | 403 | 502,
    );
  }
  if (upBody && upBody.code === 0) {
    return c.json(ok(upBody.data ?? true));
  }
  if (upBody) {
    return c.json(upBody);
  }
  return c.json(fail(502, 'Profile update failed'), 502);
});

// ---------------------------------------------------------------------------
// POST /api/bff/auth/register — 注册
// ---------------------------------------------------------------------------

authRoutes.post('/auth/register', async (c) => {
  // 公开端点:缺省 TenantID="0"(向后兼容)
  const tenantId = c.req.header('X-Backend-Id') || '0';

  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return c.json(fail(400, 'Request body must be JSON'), 400);
  }

  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  // 渗透整改 4.18.1（2026-12-30）：注册门，缺省 fail-closed——
  // BFF_AUTH_REGISTER_ENABLED=true 才开放；企业模式还须携带非空邀请码
  // （有效性由 intellect-team 网关裁决）。社区模式开启后维持透传 RAG。
  if (process.env.BFF_AUTH_REGISTER_ENABLED !== 'true') {
    return c.json(
      fail(
        403,
        'Registration is disabled. Please use SSO login or contact the administrator.',
      ),
      403,
    );
  }

  if (authMode === 'intellect-enterprise') {
    // 企业版:调 intellect-team POST /api/members/register
    const { login_name, email, password, display_name, nickname, invite_code } =
      body as {
        login_name?: string;
        email?: string;
        password?: string;
        display_name?: string;
        nickname?: string;
        /** 邀请码(网关侧已实现该契约,生产部署要求时必填;是否必填由网关裁决) */
        invite_code?: string;
      };
    // 前端字段兼容:login_name 优先,其次 email;display_name 优先,其次 nickname
    const resolvedLoginName = login_name ?? email;
    const resolvedDisplayName = display_name ?? nickname;
    if (!resolvedLoginName || !password || !resolvedDisplayName) {
      return c.json(
        fail(
          400,
          'login_name (or email), password and display_name (or nickname) are required',
        ),
        400,
      );
    }
    // 企业模式强制邀请码（4.18.1）：无码一律 403，防匿名自注册。
    if (typeof invite_code !== 'string' || invite_code.trim() === '') {
      return c.json(
        fail(
          403,
          'Registration requires an invite code: 请向管理员获取邀请码后重试',
        ),
        403,
      );
    }

    const backend = getEnterpriseBackend(
      backendStore,
      c.get('harnessStore'),
      tenantId,
    );
    if (!backend) {
      return c.json(
        fail(502, 'Enterprise backend not configured for tenant'),
        502,
      );
    }
    let resp: Response;
    try {
      resp = await enterpriseFetch(backend, '/api/members/register', {
        method: 'POST',
        body: JSON.stringify({
          login_name: resolvedLoginName,
          password,
          display_name: resolvedDisplayName,
          email,
          // 邀请码透传:4.18.1 起企业模式强制携带(BFF 门校验非空),有效性由网关裁决
          ...(typeof invite_code === 'string' && invite_code.trim() !== ''
            ? { invite_code: invite_code.trim() }
            : {}),
        }),
      });
    } catch (err) {
      console.error(
        '[auth] intellect-team register fetch error:',
        (err as Error).message,
      );
      return c.json(fail(502, 'intellect-team unreachable'), 502);
    }

    if (resp.status === 409) {
      return c.json(
        fail(409, 'Registration conflict: login_name already exists'),
        409,
      );
    }
    if (resp.status === 400) {
      // 400 细分:网关(≥2026-10 邀请码版)返回结构化 code(D6 契约),按 code
      // 转译为可自助修复的文案;/invite/i 正则兜底兼容旧网关文案形态。
      const text = await resp.text().catch(() => '');
      console.error(`[auth] intellect-team register failed: 400`, text);
      let code: string | null = null;
      try {
        const parsed = JSON.parse(text) as { error?: { code?: string } };
        code = parsed?.error?.code ?? null;
      } catch {
        /* 非 JSON,走正则兜底 */
      }
      const inviteMessages: Record<string, string> = {
        invite_required: '注册需要邀请码,请向管理员获取后重试',
        invite_invalid: '邀请码无效(可能已撤销或填写有误)',
        invite_revoked: '邀请码已被管理员撤销,请向管理员重新获取',
        invite_used: '邀请码已被使用',
        invite_expired: '邀请码已过期,请向管理员重新获取',
        invite_email_mismatch: '注册邮箱与邀请码指定的邮箱不一致',
        display_name_taken: '显示名已被占用,请更换后重试',
      };
      if (code && inviteMessages[code]) {
        return c.json(fail(400, inviteMessages[code]), 400);
      }
      if (!code && /invite/i.test(text)) {
        // 旧网关兜底:文案提及 invite 时给出笼统邀请码指引。
        return c.json(
          fail(
            400,
            '邀请码缺失或无效(Registration requires a valid invite code)',
          ),
          400,
        );
      }
      return c.json(fail(400, 'intellect-team register failed'), 400);
    }
    if (resp.status === 403) {
      return c.json(fail(403, 'Registration disabled'), 403);
    }
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(
        `[auth] intellect-team register failed: ${resp.status}`,
        text,
      );
      return c.json(
        fail(resp.status, 'intellect-team register failed'),
        resp.status as 400 | 500 | 502 | 503,
      );
    }

    const data = (await resp.json()) as {
      member_id: string;
      registration_pending: number;
    };
    return c.json(ok(data), 201);
  }

  // 社区版:透传到 intellect-rag /api/v1/users（D-PYF-07: RULES 感知切 rag-go）
  const ragBaseUrl = resolveRagBaseUrl('/api/v1/users');

  let resp: Response;
  try {
    resp = await fetch(`${ragBaseUrl}/api/v1/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.error(
      '[auth] intellect-rag register fetch error:',
      (err as Error).message,
    );
    return c.json(fail(502, 'intellect-rag unreachable'), 502);
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(`[auth] intellect-rag register failed: ${resp.status}`, text);
    return c.json(
      fail(resp.status, 'intellect-rag register failed'),
      resp.status as 400 | 409 | 500 | 502,
    );
  }

  // Intellect-RAG 响应已是 {code, data, message} 格式,直接透传
  const data = await resp.json().catch(() => ({}));
  return c.json(data, 201);
});

// ---------------------------------------------------------------------------
// GET /api/bff/auth/idp/login — BFF 自有 OIDC 登录（授权码 + PKCE，B1）
// GET /api/bff/auth/idp/callback — 换取并持久化 IdP access/refresh token
//
// 默认关闭（BFF_IDP_PASSTHROUGH_ENABLED=false）。开启后 BFF 自己完成 code→token，
// 令牌只落服务端存储（idp-token-store），浏览器仅持会话键 cookie。
// ---------------------------------------------------------------------------

function idpRedirectUri(c: Context): string {
  return `${resolvePublicOrigin(c)}/api/bff/auth/idp/callback`;
}

authRoutes.get('/auth/idp/login', (c) => {
  const config = loadIdpPassthroughConfig();
  if (!isIdpPassthroughUsable(config)) {
    return c.json(fail(404, 'IdP passthrough is not enabled'), 404);
  }
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const state = randomBytes(16).toString('base64url');
  // uid-identity-gap Phase 2 §4.1（方案 B）：SSO 串接链携带的站内回跳。站内相对路径
  // 校验后落 cookie（10 分钟），回调成功据此回深链、失败据此降级；直接进入（无
  // return_to）保持原行为。
  const chainReturnTo = sanitizeReturnTo(c.req.query('return_to'));
  const authorizeUrl =
    (process.env.BFF_IDP_AUTHORIZE_URL ?? '').trim() ||
    `${config.issuer}/api/login/oauth/authorize`;
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: idpRedirectUri(c),
    response_type: 'code',
    scope: 'openid profile email',
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  // F-UAS-03：串接跳（带 return_to）用 prompt=none——SSO 第一跳刚建立 IdP 会话，
  // 登录页对已有会话静默发码（无感）；会话缺失时 IdP 回 login_required，
  // idp/callback 的 chainDegrade 据此回原深链（登录主链不被阻塞）。直接进入
  // （无 return_to）不带 prompt，保持展示登录页的原行为。
  if (chainReturnTo) {
    params.set('prompt', 'none');
  }
  const secure = shouldUseSecureCookie();
  setCookie(c, IDP_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 600,
    secure,
  });
  setCookie(c, IDP_VERIFIER_COOKIE, verifier, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: 600,
    secure,
  });
  if (chainReturnTo) {
    setCookie(c, IDP_RETURN_TO_COOKIE, chainReturnTo, {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: 600,
      secure,
    });
  }
  return c.redirect(`${authorizeUrl}?${params.toString()}`, 302);
});

authRoutes.get('/auth/idp/callback', async (c) => {
  const config = loadIdpPassthroughConfig();
  if (!isIdpPassthroughUsable(config)) {
    return c.json(fail(404, 'IdP passthrough is not enabled'), 404);
  }
  const code = c.req.query('code');
  const state = c.req.query('state');
  const idpError = c.req.query('error');
  const savedState = getCookie(c, IDP_STATE_COOKIE);
  const verifier = getCookie(c, IDP_VERIFIER_COOKIE);
  deleteCookie(c, IDP_STATE_COOKIE, { path: '/' });
  deleteCookie(c, IDP_VERIFIER_COOKIE, { path: '/' });
  // 串接链降级：带 return_to 的会话在失败路径回原深链（登录主链不被 IdP 侧问题阻塞）。
  const chainDegrade = (): ReturnType<typeof c.redirect> | null => {
    const target = sanitizeReturnTo(getCookie(c, IDP_RETURN_TO_COOKIE));
    if (!target) return null;
    deleteCookie(c, IDP_RETURN_TO_COOKIE, { path: '/' });
    console.warn(`[auth] idp chain degraded, falling back to ${target}`);
    return c.redirect(target, 302);
  };
  if (idpError) {
    console.warn(`[auth] idp authorize denied: ${idpError}`);
    const degraded = chainDegrade();
    if (degraded) return degraded;
    return c.json(fail(400, 'IdP authorization was denied'), 400);
  }
  if (!code || !state || !savedState || state !== savedState || !verifier) {
    const degraded = chainDegrade();
    if (degraded) return degraded;
    return c.json(fail(400, 'Invalid IdP callback'), 400);
  }

  const result = await exchangeCodeForIdpTokens(config, {
    code,
    codeVerifier: verifier,
    redirectUri: idpRedirectUri(c),
  });
  if (!result.ok) {
    console.error(`[auth] idp token exchange failed: ${result.code}`);
    const degraded = chainDegrade();
    if (degraded) return degraded;
    return c.json(fail(502, 'IdP token exchange failed'), 502);
  }

  const tenantId = c.req.header('X-Backend-Id') || '0';
  const sessionKey = idpSessionKey(tenantId, result.tokens.subject);
  putIdpTokens(sessionKey, result.tokens);
  // 重新登录后旧断言一律作废。
  invalidateUidAssertions(sessionKey);
  setCookie(c, IDP_SESSION_COOKIE, sessionKey, {
    httpOnly: true,
    sameSite: 'Lax',
    path: '/',
    maxAge: IDP_SESSION_MAX_AGE,
    secure: shouldUseSecureCookie(),
  });
  // uid-identity-gap Phase 2 §4.1：串接链成功落地，回 SSO 登录的原深链。
  const chainReturnTo = sanitizeReturnTo(getCookie(c, IDP_RETURN_TO_COOKIE));
  if (chainReturnTo) {
    deleteCookie(c, IDP_RETURN_TO_COOKIE, { path: '/' });
    return c.redirect(chainReturnTo, 302);
  }
  return c.redirect(resolveFrontendHomePath(), 302);
});

// ---------------------------------------------------------------------------
// POST /api/bff/auth/logout — 登出
// ---------------------------------------------------------------------------

authRoutes.post('/auth/logout', async (c) => {
  // 缺省 X-Backend-Id 默认为 '0'(向后兼容,与其他端点一致)
  const tenantId = c.req.header('X-Backend-Id') || '0';
  const cookieToken = getCookie(c, AUTH_COOKIE_NAME);

  // B1：登出同时丢弃 BFF 持有的 IdP 令牌，避免退出后仍能换出断言。
  const idpSession = getCookie(c, IDP_SESSION_COOKIE);
  if (idpSession) {
    deleteIdpTokens(idpSession);
    invalidateUidAssertions(idpSession);
    deleteCookie(c, IDP_SESSION_COOKIE, { path: '/' });
  }

  // spec-014 P2:清除最近登录渠道，抑制登出后的静默重登（无 SLO 时的登出语义保障）。
  clearSsoProviderCookie(c);

  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  // 企业版 token 在 HttpOnly cookie(由 authSessionMiddleware 注入 session);
  // 社区版 token 在前端 localStorage(由 Authorization header 传入)。
  // 不能只依赖 session:社区版无 cookie 时 session 为 undefined,会误判为未登录。
  const session = getAuthSession(c);
  const enterpriseToken = session?.token;
  const communityAuthHeader = c.req.header('Authorization');

  // 4.4.27：登出一律清 cookie + 本地撤销标记 + 会话/成员缓存（不分模式）。
  const retireSessionToken = (token: string | undefined): void => {
    if (!token) return;
    revokeImtSessionLocally(token);
    invalidateImtSessionToken(token);
    memberIdCache.invalidateByToken(token);
  };

  // 社区版模式:用前端 Authorization header 调 intellect-rag /api/v1/auth/logout
  if (authMode !== 'intellect-enterprise') {
    // 4.4.27 评审加固：社区模式下残留的 imt cookie 同样作废（清 Cookie + 本地撤销）。
    if (cookieToken) {
      deleteCookie(c, AUTH_COOKIE_NAME, { path: AUTH_COOKIE_PATH });
      retireSessionToken(cookieToken);
    }
    // 无 token 也清前端标记(防御性,允许登出已过期的会话)
    if (!communityAuthHeader) {
      return c.json(ok({ logged_out: true }));
    }

    // D-PYF-07: RULES 感知切 rag-go（同钥 itsdangerous 通道解析旧令牌）
    const ragBaseUrl = resolveRagBaseUrl('/api/v1/auth/logout');
    let resp: Response;
    try {
      resp = await fetch(`${ragBaseUrl}/api/v1/auth/logout`, {
        method: 'POST',
        headers: { Authorization: communityAuthHeader },
      });
    } catch (err) {
      // 网络错误仍返回成功(本地登出,用户视角已登出)
      console.error(
        '[auth] intellect-rag logout fetch error:',
        (err as Error).message,
      );
      return c.json(ok({ logged_out: true }));
    }

    if (!resp.ok) {
      // 上游登出失败(token 已过期等),返回成功(用户视角已登出)
      console.warn(
        `[auth] intellect-rag logout returned ${resp.status}, logged out locally anyway`,
      );
    }
    return c.json(ok({ logged_out: true }));
  }

  // 企业版模式:用 cookie 中的 token 调 intellect-team POST /api/members/logout
  if (!enterpriseToken) {
    // 无 session 也清 cookie(防御性,允许登出已过期的会话)
    deleteCookie(c, AUTH_COOKIE_NAME, { path: AUTH_COOKIE_PATH });
    retireSessionToken(cookieToken);
    return respondLogout(c);
  }

  const backend = getEnterpriseBackend(
    backendStore,
    c.get('harnessStore'),
    tenantId,
  );
  if (!backend) {
    // backend 未配置也清 cookie(本地登出)
    deleteCookie(c, AUTH_COOKIE_NAME, { path: AUTH_COOKIE_PATH });
    retireSessionToken(enterpriseToken);
    retireSessionToken(cookieToken);
    return respondLogout(c);
  }
  const { baseUrl } = backend;

  let resp: Response;
  try {
    resp = await fetch(`${baseUrl}/api/members/logout`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${enterpriseToken}`,
        'Content-Type': 'application/json',
      },
    });
  } catch (err) {
    // 网络错误仍清 cookie(本地登出,与社区版行为一致:用户视角已登出)
    deleteCookie(c, AUTH_COOKIE_NAME, { path: AUTH_COOKIE_PATH });
    retireSessionToken(enterpriseToken);
    retireSessionToken(cookieToken);
    console.error(
      '[auth] intellect-team logout fetch error:',
      (err as Error).message,
    );
    return c.json(ok({ logged_out: true }));
  }

  // 无论上游返回什么,都清 cookie(本地登出)
  deleteCookie(c, AUTH_COOKIE_NAME, { path: AUTH_COOKIE_PATH });
  // 4.4.27：登出后立即失效 BFF 会话校验/成员缓存 + 本地撤销标记，同 token
  // 再次访问 proxy/v1 或 auth/me 立即 401，不等 60s 正向缓存过期 / 上游结果。
  retireSessionToken(enterpriseToken);
  retireSessionToken(cookieToken);

  if (!resp.ok) {
    // 上游登出失败(token 已过期等),但本地 cookie 已清,返回成功(用户视角已登出)
    console.warn(
      `[auth] intellect-team logout returned ${resp.status}, cookie cleared anyway`,
    );
  }
  return respondLogout(c);
});

/**
 * 登出最终响应(A2)：配置 BFF_OAUTH_IDP_LOGOUT_URL 时在响应中附 `idp_logout_url`
 * （前端拿到后**顶层跳转** `window.location.href` —— 不能用 BFF 302：登出是 XHR，
 * fetch 会跟随 302 且不带 IdP cookie，IdP 会话清不掉。IdP 以 redirectUris 前缀
 * 白名单校验回跳，application_util.go:524）；未配置时维持旧行为（仅本地登出）。
 */
/**
 * 登出回跳目标（IdP 的 post_logout_redirect_uri）。
 *
 * IdP 以应用 redirectUris 白名单校验回跳地址，白名单没有 `<base>/login-next`
 * 时会在清完 IdP 会话后直接停在错误页（2026-12-08 事故）。因此支持显式覆盖：
 * - 缺省 `<base>/login-next`（IdP 白名单补齐后的推荐值）；
 * - `BFF_OAUTH_POST_LOGOUT_REDIRECT_URI` 可指向白名单内的回调
 *   （如 `<origin>/api/bff/auth/oauth/callback?logged_out=1`），由回调处理器
 *   再跳回登录页 —— 白名单只放行回调时无需再发版即可切换。
 *
 * 只接受与前端同源的绝对地址，避免把已登出用户带去任意外部站点。
 */
function resolvePostLogoutRedirect(
  c: Context<{ Variables: AuthVariables }>,
): string {
  const fallback = `${resolveFrontendBaseUrl(c)}/login-next`;
  const configured = process.env.BFF_OAUTH_POST_LOGOUT_REDIRECT_URI?.trim();
  if (!configured) return fallback;
  try {
    if (new URL(configured).origin !== new URL(fallback).origin) {
      console.warn(
        '[auth] BFF_OAUTH_POST_LOGOUT_REDIRECT_URI 与前端不同源,已忽略',
      );
      return fallback;
    }
    return configured;
  } catch {
    console.warn(
      '[auth] BFF_OAUTH_POST_LOGOUT_REDIRECT_URI 不是合法绝对 URL,已忽略',
    );
    return fallback;
  }
}

function respondLogout(c: Context<{ Variables: AuthVariables }>) {
  // §14:登出三项优先取运行时配置(sso-config.json),否则回落 env 兜底
  const ssoConfig = loadSsoConfig();
  // 登出后一次性强制重新认证：即使 IdP 会话未清，也不会被静默重登。
  if (ssoConfig.enabled) {
    setCookie(c, SSO_FORCE_PROMPT_COOKIE, '1', {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: SSO_FORCE_PROMPT_MAX_AGE,
      secure: shouldUseSecureCookie(),
    });
  }
  const idpLogoutUrl = ssoConfig.idpLogoutUrl || getIdpLogoutUrl();
  if (!idpLogoutUrl) {
    return c.json(ok({ logged_out: true }));
  }
  // 回跳 origin 优先取 BFF_OAUTH_REDIRECT_URI 的 origin（env 显式；dev 代理链下
  // 请求 Host 是 BFF 端口 9390，与浏览器可达的 9391 不一致——评审发现）。
  // gap-audit P0-5：子路径实例必须带上前缀，否则会回跳到根门户登录页。
  const redirectTarget = resolvePostLogoutRedirect(c);
  const sep = idpLogoutUrl.includes('?') ? '&' : '?';
  // §14:client_id 用独立的 BFF_OAUTH_CLIENT_ID(运行时优先),未配置回落 EXPECTED_AUD
  const clientId = ssoConfig.oauthClientId || getExpectedAud();
  const idpLogoutRedirect = `${idpLogoutUrl}${sep}post_logout_redirect_uri=${encodeURIComponent(redirectTarget)}&client_id=${encodeURIComponent(clientId)}`;
  return c.json(ok({ logged_out: true, idp_logout_url: idpLogoutRedirect }));
}

// ---------------------------------------------------------------------------
// POST /api/bff/auth/backchannel-logout — OIDC Back-Channel Logout 接收端(A1)
// ---------------------------------------------------------------------------

const backchannelLogoutHandler = async (
  // 评审修复(L-RP1-03):结构桩缺 req.get/json 与类型化 Variables——改用
  // Hono Context 泛型;双挂载路径(Context 默认 P=string)对具体路径参数可赋值。
  c: Context<{ Variables: AuthVariables }>,
) => {
  // §14:issuer 优先取运行时配置,否则回落 BFF_OAUTH_IDP_ISSUER
  const idpIssuer = loadSsoConfig().idpIssuer || getIdpIssuer();
  if (!idpIssuer) {
    // 未启用：503（IdP outbox 按退避重试；运维未配置时明确可见）
    return c.json(
      fail(
        503,
        'back-channel logout not configured (BFF_OAUTH_IDP_ISSUER missing)',
      ),
      503,
    );
  }

  const bodyText = await c.req.text().catch(() => '');
  const logoutToken = new URLSearchParams(bodyText).get('logout_token') || '';
  if (!logoutToken) {
    return c.json(fail(400, 'missing logout_token'), 400);
  }

  let sub: string;
  try {
    const claims = await verifyLogoutToken(logoutToken, {
      issuer: idpIssuer,
      audience: getExpectedAud(),
    });
    sub = typeof claims.sub === 'string' ? claims.sub : '';
  } catch (err) {
    console.error(
      '[auth] back-channel logout token rejected:',
      (err as Error).message,
    );
    return c.json(fail(400, 'invalid logout_token'), 400);
  }
  if (!sub) {
    return c.json(fail(400, 'logout_token missing sub'), 400);
  }

  // 撤销该用户全部 imt_token（经 intellect-team 幂等吊销）。
  // 评审 F-R1：先撤销、成功后才移除映射——撤销失败返回 503 让 IdP 重试，
  // 映射保留（原实现先清映射、失败即丢通知 → 会话残留至 TTL）。
  const tokens = lookupImtSessions(sub);
  console.error(
    `[auth] back-channel logout: sub=${sub} tokens=${tokens.length}`,
  );
  const backendStore = c.get('backendStore');
  const backend = getEnterpriseBackend(
    backendStore,
    c.get('harnessStore'),
    '0',
  );
  if (!backend) {
    console.error(
      '[auth] back-channel logout: enterprise backend not configured → 503 retryable',
    );
    return c.json(fail(503, 'enterprise backend not configured'), 503);
  }

  const failed: string[] = [];
  for (const token of tokens) {
    try {
      const resp = await fetch(`${backend.baseUrl}/api/members/logout`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      });
      // 401 = 令牌已失效（幂等成功）；其它失败进入 IdP 重试
      if (!resp.ok && resp.status !== 401) {
        failed.push(token);
        console.error(`[auth] back-channel revoke failed: ${resp.status}`);
      }
    } catch (err) {
      failed.push(token);
      console.error(
        '[auth] back-channel revoke fetch error:',
        (err as Error).message,
      );
    }
  }
  if (failed.length > 0) {
    removeImtSessions(
      sub,
      tokens.filter((t) => !failed.includes(t)),
    );
    return c.json(
      fail(503, `revocation failed for ${failed.length} token(s)`),
      503,
    );
  }
  removeImtSessions(sub, tokens);
  return c.json(ok({ revoked: tokens.length }));
};

// 双挂载：浏览器/代理后为 /auth/...；IdP 服务端直连 BFF 端口（不经 vite/nginx 剥
// /api/bff 前缀）为完整登记路径（两种形态均在 authMiddleware publicPaths 白名单）。
authRoutes.post('/auth/backchannel-logout', backchannelLogoutHandler);
authRoutes.post('/api/bff/auth/backchannel-logout', backchannelLogoutHandler);

// ---------------------------------------------------------------------------
// GET /api/bff/auth/login/channels — OAuth 渠道列表
// ---------------------------------------------------------------------------

authRoutes.get('/auth/login/channels', async (c) => {
  // 公开端点:缺省 TenantID="0"(向后兼容)
  const tenantId = c.req.header('X-Backend-Id') || '0';
  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  if (authMode === 'intellect-enterprise') {
    // V1:管理页「统一认证」开关关闭时渠道完全隐藏，不再回落到鉴权端点。
    const ssoConfig = loadSsoConfig();
    if (!ssoConfig.enabled) {
      return c.json(ok([]));
    }
    // spec-014 P2:开关开启时走公开 provider 端点（不携带 API_SERVER_KEY）。
    const backend = getEnterpriseBackend(
      backendStore,
      c.get('harnessStore'),
      tenantId,
    );
    if (!backend) {
      return c.json(
        fail(502, 'Enterprise backend not configured for tenant'),
        502,
      );
    }
    try {
      const { providers } = await getLoginProviders(
        backend.baseUrl,
        tenantId,
        ssoConfig,
      );
      return c.json(
        ok(
          providers.map((provider) => ({
            channel: provider.id,
            display_name: provider.displayName,
            icon: provider.icon,
            // has_token=false 的渠道仍展示（人工可点），但自动跳转只选 ready=true。
            ready: provider.ready,
          })),
        ),
      );
    } catch (err) {
      console.error(
        '[auth] sso provider list fetch error:',
        (err as Error).message,
      );
      return c.json(fail(502, 'SSO provider list unavailable'), 502);
    }
  }

  // 社区版:透传到 intellect-rag /api/v1/auth/login/channels（D-PYF-07: RULES 感知）
  const ragBaseUrl = resolveRagBaseUrl('/api/v1/auth/login/channels');

  let resp: Response;
  try {
    resp = await fetch(`${ragBaseUrl}/api/v1/auth/login/channels`, {
      method: 'GET',
    });
  } catch (err) {
    console.error(
      '[auth] intellect-rag /login/channels fetch error:',
      (err as Error).message,
    );
    return c.json(fail(502, 'intellect-rag unreachable'), 502);
  }

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(
      `[auth] intellect-rag /login/channels failed: ${resp.status}`,
      text,
    );
    return c.json(fail(502, 'intellect-rag /login/channels failed'), 502);
  }

  // Intellect-RAG 响应已是 {code, data, message} 格式,直接透传(不用 ok() 包装)
  const data = await resp
    .json()
    .catch(() => ({ code: 0, data: [], message: 'success' }));
  return c.json(data);
});

// ---------------------------------------------------------------------------
// GET /api/bff/auth/login/:channel — OAuth 授权重定向
// ---------------------------------------------------------------------------

authRoutes.get('/auth/login/:channel', async (c) => {
  // 公开端点:缺省 TenantID="0"(向后兼容)
  const tenantId = c.req.header('X-Backend-Id') || '0';

  const channel = c.req.param('channel');
  if (!channel) {
    return c.json(fail(400, 'Missing channel parameter'), 400);
  }

  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  if (authMode === 'intellect-enterprise') {
    // V1:统一认证关闭时拒绝发起登录（与 /auth/login/channels 隐藏口径一致）
    if (!loadSsoConfig().enabled) {
      return ssoErrorRedirect(c, 'sso_disabled');
    }
    // 企业版:调 intellect-team GET /api/oauth/login/{provider}(P4a-4,直接 302 重定向)
    // 比 POST /api/oauth/authorize 更简单:intellect-team 直接返回 302 + Location,
    // BFF 透传 302 即可,无需先 POST 拿 redirect_uri 再 302。
    const backend = getEnterpriseBackend(
      backendStore,
      c.get('harnessStore'),
      tenantId,
    );
    if (!backend) {
      return c.json(
        fail(502, 'Enterprise backend not configured for tenant'),
        502,
      );
    }
    let resp: Response;
    // M2:probe=1 为无副作用联检(AgentUI 向导/管理页的登录跳转校验),
    // 透传给网关后不写 pending state;真实登录不受影响。
    const isProbe =
      c.req.query('probe') === '1' || c.req.query('probe') === 'true';
    try {
      // D8:invite_code 透传(前端带 ?invite_code= 跳 OAuth 时随流携带,
      // 网关写入 state,callback 兑换注册;缺省不追加,保持 URL 干净)。
      const inviteCode = (c.req.query('invite_code') || '').trim();
      const inviteQuery = inviteCode
        ? `&invite_code=${encodeURIComponent(inviteCode)}`
        : '';
      const probeQuery = isProbe ? '&probe=1' : '';
      // 登出后的首次登录：读取一次性 Cookie 强制 prompt=login；
      // 也允许显式传 prompt（仅固定枚举），Cookie 优先。
      const forcePrompt = getCookie(c, SSO_FORCE_PROMPT_COOKIE) === '1';
      const requestedPrompt = (c.req.query('prompt') ?? '').trim();
      const prompt = forcePrompt
        ? 'login'
        : ALLOWED_PROMPTS.has(requestedPrompt)
          ? requestedPrompt
          : '';
      if (forcePrompt) deleteCookie(c, SSO_FORCE_PROMPT_COOKIE, { path: '/' });
      const promptQuery = prompt ? `&prompt=${encodeURIComponent(prompt)}` : '';
      // F-CB-01:显式声明 BFF 公开回调,使 IdP 回调落到本服务
      // (不传时 intellect-team 默认推导自身回调,SSO 无法闭环)。
      const redirectUri = resolveOAuthRedirectUri(c);
      resp = await enterpriseFetch(
        backend,
        `/api/oauth/login/${encodeURIComponent(channel)}?usage=login${inviteQuery}${probeQuery}${promptQuery}&redirect_uri=${encodeURIComponent(redirectUri)}`,
        { method: 'GET', redirect: 'manual' },
      );
    } catch (err) {
      console.error(
        '[auth] intellect-team /oauth/login fetch error:',
        (err as Error).message,
      );
      // agentui-sso-logout-loop(B1):浏览器导航失败回登录页+提示（原 502 裸 JSON）
      return ssoErrorRedirect(c, 'idp_unavailable');
    }

    // intellect-team 返回 302 + Location(BFF 透传)
    if (resp.status === 302 || resp.status === 301) {
      const location = resp.headers.get('location');
      if (!location) {
        return ssoErrorRedirect(c, 'idp_invalid_response');
      }

      // CSRF 防护:从 Location 中提取 state,存入短期 cookie,callback 时校验。
      // M2:probe 由服务端发起,不落 state cookie(避免探活写入无主 Cookie)。
      const stateMatch = location.match(/[?&]state=([^&]+)/);
      const oauthState = stateMatch?.[1];
      if (oauthState && !isProbe) {
        setCookie(c, OAUTH_STATE_COOKIE_NAME, oauthState, {
          httpOnly: true,
          sameSite: 'Lax',
          path: '/',
          maxAge: OAUTH_STATE_COOKIE_MAX_AGE,
          secure: shouldUseSecureCookie(),
        });
        // 深链回跳与 state 绑定，回调校验通过后才使用。
        const returnTo = sanitizeReturnTo(c.req.query('return_to'));
        if (returnTo) {
          setCookie(
            c,
            OAUTH_RETURN_TO_COOKIE,
            encodeReturnTo(oauthState, returnTo),
            {
              httpOnly: true,
              sameSite: 'Lax',
              path: '/',
              maxAge: OAUTH_RETURN_TO_MAX_AGE,
              secure: shouldUseSecureCookie(),
            },
          );
        }
      }

      return c.redirect(location, 302);
    }

    // 非 302 响应(intellect-team 返回错误 JSON,如 provider 禁用)
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      console.error(
        `[auth] intellect-team /oauth/login/${channel} failed: ${resp.status}`,
        text,
      );
      return ssoErrorRedirect(c, 'idp_error');
    }

    // 200 但非 302(异常,理论上不应发生)
    return ssoErrorRedirect(c, 'idp_invalid_response');
  }

  // 社区版:302 重定向（D-PYF-07: RULES 感知切 rag-go OAuth 起始腿）
  const ragBaseUrl = resolveRagBaseUrl(`/api/v1/auth/login/${channel}`);
  // 社区版直接 302 透传(前端跟随重定向到上游的 OAuth 流程)
  return c.redirect(`${ragBaseUrl}/api/v1/auth/login/${channel}`, 302);
});

// ---------------------------------------------------------------------------
// GET /api/bff/auth/oauth/callback — OAuth 回调 + token 签发
// ---------------------------------------------------------------------------

authRoutes.get('/auth/oauth/callback', async (c) => {
  // 公开端点:缺省 TenantID="0"(向后兼容)
  const tenantId = c.req.header('X-Backend-Id') || '0';

  // 登出兜底回跳：IdP 白名单只放行本回调时，登出后带 logged_out=1 落到这里，
  // 直接回登录页，不进入授权码流程（无 code/state 属预期）。
  if (c.req.query('logged_out')) {
    return c.redirect(
      `${resolveFrontendBaseUrl(c)}/login-next?signed_out=1`,
      302,
    );
  }

  const code = c.req.query('code');
  const state = c.req.query('state');

  if (!code || !state) {
    return c.json(fail(400, 'Missing code or state query parameter'), 400);
  }

  // CSRF 防护:校验 state 与 cookie 中保存的一致(仅企业版在 /auth/login/:channel 时写入)
  const savedState = getCookie(c, OAUTH_STATE_COOKIE_NAME);
  if (savedState && state !== savedState) {
    return ssoFallbackRedirect(c, 'sso_state_invalid');
  }
  // 校验后清除 state cookie(一次性使用)
  if (savedState) {
    deleteCookie(c, OAUTH_STATE_COOKIE_NAME, { path: '/' });
  }

  const backendStore = c.get('backendStore');
  const authMode = getAuthMode(backendStore, c.get('harnessStore'), tenantId);

  if (authMode === 'intellect-enterprise') {
    // 企业版:调 intellect-team callback + token 签发
    const backend = getEnterpriseBackend(
      backendStore,
      c.get('harnessStore'),
      tenantId,
    );
    if (!backend) {
      return c.json(
        fail(502, 'Enterprise backend not configured for tenant'),
        502,
      );
    }
    // gap-audit P0-6：子路径实例的落点由 resolveFrontendHomePath 统一给出（含前缀）
    const frontendHome = resolveFrontendHomePath();

    // Step 1: 调 intellect-team GET /api/oauth/callback?code=&state=
    // include_idp_tokens=1：取回 IdP 令牌，供解析 idp_sub(UUID)/idp_login 写入 uid 断言。
    let cbResp: Response;
    try {
      cbResp = await enterpriseFetch(
        backend,
        `/api/oauth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}&include_idp_tokens=1`,
        { method: 'GET' },
      );
    } catch (err) {
      console.error(
        '[auth] intellect-team callback fetch error:',
        (err as Error).message,
      );
      return ssoFallbackRedirect(c, 'idp_unavailable');
    }

    if (!cbResp.ok) {
      const text = await cbResp.text().catch(() => '');
      console.error(
        `[auth] intellect-team callback failed: ${cbResp.status}`,
        text,
      );
      // 403 member_disabled 单独提示，避免被禁用账号看到笼统的认证错误。
      let gatewayError = '';
      try {
        gatewayError = (JSON.parse(text) as { error?: string }).error ?? '';
      } catch {
        /* 非 JSON 响应按状态码归类 */
      }
      if (cbResp.status === 403 && gatewayError === 'member_disabled') {
        return ssoFallbackRedirect(c, 'account_disabled');
      }
      // 4xx 多为 code/state 失效（可重试登录）；5xx 归为认证服务错误。
      return ssoFallbackRedirect(
        c,
        cbResp.status === 400 || cbResp.status === 401
          ? 'sso_code_invalid'
          : 'idp_error',
      );
    }

    const cbData = (await cbResp.json()) as {
      ok: boolean;
      provider_id: string;
      member_id: string;
      /** 网关在 callback 内已签发 member token，BFF 直接使用。 */
      token?: string;
      claims?: Record<string, unknown>;
      /** 仅当向网关传 include_idp_tokens=1 时返回（IdP 令牌）。 */
      idp_tokens?: {
        access_token?: unknown;
        refresh_token?: unknown;
        expires_in?: unknown;
        id_token?: unknown;
      } | null;
    };
    if (!cbData.ok || !cbData.member_id) {
      return ssoFallbackRedirect(c, 'idp_invalid_response');
    }
    // 直接使用 callback 返回的 token：POST /api/members/{id}/token 要求 Member
    // 身份，API_SERVER_KEY(Profile 模式)会被 401 拒绝，且属多余往返。
    if (!cbData.token) {
      // 发布顺序：intellect-team 必须先于 agentui 升级（spec-014 P0）。
      console.error(
        '[auth] GATEWAY_INCOMPATIBLE: intellect-team did not return a member token from /api/oauth/callback — upgrade the gateway before agentui',
      );
      return ssoFallbackRedirect(c, 'idp_invalid_response');
    }
    // Step 2: Set-Cookie + 302 重定向前端首页
    setCookie(c, AUTH_COOKIE_NAME, cbData.token, {
      httpOnly: true,
      sameSite: 'Lax',
      path: AUTH_COOKIE_PATH,
      maxAge: AUTH_COOKIE_MAX_AGE,
      secure: shouldUseSecureCookie(),
    });

    // §14:与 back-channel 验签同源(运行时优先,env 兜底),避免只配管理页时漏记映射。
    const idpIssuer = loadSsoConfig().idpIssuer || getIdpIssuer();

    // 企业 SSO 登录同步保存 IdP 会话：/uid 代理据此携带 idp_sub(UUID)/idp_login，
    // uid 首次登录才能自动绑定本地人员。旧版网关不返回 idp_tokens 时保持既有行为。
    const gatewayIdpTokens = buildIdpTokenSetFromGatewayCallback(
      cbData.idp_tokens,
      idpIssuer || loadIdpPassthroughConfig().issuer,
    );
    if (gatewayIdpTokens) {
      const idpSession = idpSessionKey(tenantId, gatewayIdpTokens.subject);
      putIdpTokens(idpSession, gatewayIdpTokens);
      invalidateUidAssertions(idpSession);
      setCookie(c, IDP_SESSION_COOKIE, idpSession, {
        httpOnly: true,
        sameSite: 'Lax',
        path: '/',
        maxAge: AUTH_COOKIE_MAX_AGE,
        secure: shouldUseSecureCookie(),
      });
    }

    // agentui-sso-logout-loop(A1+A4)：记录 idpSub → imt_token 映射，
    // 供 back-channel 登出通知按 sub 撤销（issuer 未配置时不记录）。
    const idpSub =
      typeof cbData.claims?.sub === 'string' ? cbData.claims.sub : '';
    if (idpIssuer && idpSub) {
      recordImtSession(idpSub, cbData.token);
    }

    // 回调成功后优先回到登录前深链（与 state 绑定），否则回门户首页。
    const returnCookie = getCookie(c, OAUTH_RETURN_TO_COOKIE);
    const returnTo = decodeReturnTo(returnCookie, state);
    if (returnCookie) {
      deleteCookie(c, OAUTH_RETURN_TO_COOKIE, { path: '/' });
    }
    // uid-identity-gap Phase 2 §4.1（方案 B）：wust-sso 登录后串接 BFF 自有 OIDC 流，
    // 把 IdP 令牌落服务端 store（exchange 断言的米）。幂等：已有 IdP 会话不重复串接；
    // kill-switch BFF_SSO_IDP_CHAIN=false；串接/降级失败都落回原深链，登录主链不被阻塞。
    const chainTarget = returnTo || frontendHome;
    const idpChainCookie = getCookie(c, IDP_SESSION_COOKIE);
    const hasIdpSession = hasUsableIdpSession(idpChainCookie);
    if (idpChainCookie && !hasIdpSession) {
      // 升级前旧格式会话键或已失效会话：清 cookie 后重新串接，避免卡到过期。
      deleteCookie(c, IDP_SESSION_COOKIE, { path: '/' });
    }
    if (
      shouldChainIdpAfterSso(
        hasIdpSession,
        isIdpPassthroughUsable(loadIdpPassthroughConfig()),
      )
    ) {
      return c.redirect(
        buildIdpChainLoginUrl(resolvePublicOrigin(c), chainTarget),
        302,
      );
    }
    return c.redirect(chainTarget, 302);
  }

  // 社区版 OAuth callback 不走 BFF:
  // /auth/login/:channel 社区版分支直接 302 浏览器到 intellect-rag /api/v1/auth/login/<channel>,
  // OAuth Provider 回调 intellect-rag /api/v1/auth/oauth/<channel>/callback,
  // intellect-rag 处理后 302 到前端 /?auth=<token>,前端 useOAuthCallback hook 读取 query param。
  // BFF /auth/oauth/callback 仅企业版使用(需 BFF 主动调 intellect-team 交换 token + Set-Cookie)。
  // 社区版请求若到达此端点,说明 OAuth Provider redirect_uri 配置错误。
  console.error(
    '[auth] OAuth callback received in community mode — redirect_uri misconfigured',
  );
  return c.json(
    fail(
      400,
      'OAuth callback is only available for enterprise mode (community OAuth redirects go directly to intellect-rag)',
    ),
    400,
  );
});
