/**
 * 管理面集中角色校验中间件（渗透整改 4.4.22）。
 *
 * 背景：`/api/bff/admin/*`（BFF 收到 `/admin/*`）此前只挂 authMiddleware +
 * requireValidImtSession（仅验证会话有效，不判角色），普通 member 可读
 * harness-backends / teams 等管理配置（含内部地址与环境变量名）。
 *
 * 本中间件集中收口所有 `/admin/*` 与 `/api/bff/admin/*`：
 * - 匿名 / 无 Cookie → 401
 * - 有效 member 会话但 role ∉ {admin, owner} → 403
 * - 有效 admin/owner 会话 → 放行（注入 adminMemberInfo）
 * - 认证源不可达 → 502（fail-closed）；无企业后端 → 503
 *
 * 例外：
 * - `/admin/wizard/setup`：始终交给 wizardSetupAuth（admin / bootstrap token / 首装）。
 * - 首次安装（尚未配置任何后端且 BOOTSTRAP_ENABLED !== 'false'）：
 *   wizard 的 status / backend-types / probe / sso/providers 保持匿名可用
 *   （向导页在登录前运行；已配置实例一律走上面的 admin 门）。
 * - 社区模式（BFF_ENABLE_IMT_CANVAS_AGENTS=false）：沿用历史契约
 *   （Authorization 头或 Cookie 存在即可，由上游/部署面裁决）。
 */
import type { Context, Next } from 'hono';
import { getCookie } from 'hono/cookie';

import { resolveAuthMode } from '../services/auth-mode';
import { resolveMemberInfo } from '../services/member-id-resolver';
import type { BackendStore, HarnessStore } from '../types';
import { AUTH_COOKIE_NAME } from '../types/auth';
import { isImtCanvasAgentsEnabled } from '../utils/feature-flags';

export interface AdminMemberInfo {
  memberId: string;
  role: string;
}

/** Hono context key：requireAdminRole 注入的管理员身份。 */
export const ADMIN_MEMBER_INFO_KEY = 'adminMemberInfo';

const ADMIN_ROLES = new Set(['admin', 'owner']);

const FIRST_INSTALL_WIZARD_PATHS = new Set([
  '/admin/wizard/status',
  '/admin/wizard/backend-types',
  '/admin/wizard/probe',
  '/admin/wizard/sso/providers',
]);

interface StoreWithConfigs {
  list?: () => Array<{ id?: string; type?: string; endpoint?: string }>;
  listConfigs?: () => Array<{ id?: string; type?: string; endpoint?: string }>;
}

/**
 * 首次安装态：尚未配置任何后端，且未显式禁用 bootstrap。
 * 只看配置列表（token 未就绪的配置也算已配置），避免生产已配置实例被
 * 误判为首装而匿名放行。
 */
export function isFirstInstallBootstrap(c: Context): boolean {
  if (process.env.BOOTSTRAP_ENABLED === 'false') return false;
  const store = c.get('harnessStore') as
    | (HarnessStore & StoreWithConfigs)
    | undefined;
  if (!store) return false;
  const configs =
    typeof store.listConfigs === 'function' ? store.listConfigs() : undefined;
  if (configs !== undefined) return configs.length === 0;
  return (store.list?.() ?? []).length === 0;
}

/**
 * 集中 admin 角色校验中间件。
 *
 * 依赖 index.ts 在路由注册前注入的 backendStore / harnessStore（app.use('*')）。
 */
export async function requireAdminRole(
  c: Context,
  next: Next,
): Promise<Response | void> {
  const path = c.req.path;

  // 1. setup 始终由 wizardSetupAuth 自行裁决（admin / bootstrap / 首装）。
  if (path === '/admin/wizard/setup') {
    await next();
    return;
  }

  // 2. 首次安装态：向导页在登录前需要 status / backend-types / probe / sso/providers。
  if (FIRST_INSTALL_WIZARD_PATHS.has(path) && isFirstInstallBootstrap(c)) {
    await next();
    return;
  }

  // 3. 社区模式历史契约（flag 默认开；社区部署显式关闭）。
  if (!isImtCanvasAgentsEnabled()) {
    if (c.req.header('Authorization') || getCookie(c, AUTH_COOKIE_NAME)) {
      await next();
      return;
    }
    return c.json(
      { code: 401, message: 'Unauthorized: missing credentials' },
      401,
    );
  }

  // 4. 企业模式：必须带 imt_token Cookie。
  const token = getCookie(c, AUTH_COOKIE_NAME);
  if (!token) {
    return c.json(
      { code: 401, message: 'Unauthorized: missing session cookie' },
      401,
    );
  }

  const backendStore = c.get('backendStore') as BackendStore | undefined;
  const harnessStore = c.get('harnessStore') as HarnessStore | undefined;
  const backendId = c.req.header('X-Backend-Id') || '0';

  // 5. 认证模式一致性：仅 enterprise 主后端接受 imt 会话（community 下 cookie 失效）。
  if (backendStore && harnessStore) {
    const tenant = backendStore.getBackend(backendId);
    if (
      tenant &&
      resolveAuthMode(tenant, harnessStore) !== 'intellect-enterprise'
    ) {
      return c.json(
        {
          code: 401,
          message: 'Unauthorized: session invalid for current auth mode',
        },
        401,
      );
    }
  }

  // 6. 解析企业网关 endpoint（与 imt-session-guard 同源）。
  const store = harnessStore as (HarnessStore & StoreWithConfigs) | undefined;
  const ready = store?.list?.().find((b) => b.type === 'intellect-enterprise');
  const cfg = store
    ?.listConfigs?.()
    .find((b) => b.type === 'intellect-enterprise');
  const endpoint = ready?.endpoint || cfg?.endpoint;
  if (!endpoint) {
    return c.json(
      {
        code: 503,
        message:
          'No intellect-enterprise backend configured for admin authorization',
      },
      503,
    );
  }

  // 7. 解析 token → memberId + role（60s 缓存，与 llm-auth 共享）。
  let info;
  try {
    info = await resolveMemberInfo(backendId, token, endpoint);
  } catch (err) {
    console.error(
      '[admin-role] resolveMemberInfo error:',
      (err as Error).message,
    );
    return c.json({ code: 502, message: 'intellect-team unreachable' }, 502);
  }
  if (!info) {
    return c.json(
      { code: 401, message: 'Unauthorized: invalid session token' },
      401,
    );
  }

  // 8. 角色闸：owner 与 admin 均视为管理员。
  if (!ADMIN_ROLES.has(info.role)) {
    return c.json(
      { code: 403, message: 'Forbidden: admin role required' },
      403,
    );
  }

  const adminInfo: AdminMemberInfo = {
    memberId: info.memberId,
    role: info.role,
  };
  (c as unknown as { set: (k: string, v: unknown) => void }).set(
    ADMIN_MEMBER_INFO_KEY,
    adminInfo,
  );
  await next();
}
