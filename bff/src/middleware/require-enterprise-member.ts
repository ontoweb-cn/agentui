/**
 * 企业版 /agents/* 成员身份 fail-closed 守卫(SEC-CSI-02)。
 *
 * 背景:
 * - 网关 Profile 模式下,只有当请求携带 X-Intellect-User 时才会设置 member_id;
 *   缺失该头时 member_id=None 且 bypass_member_filter=true,可读取同实例任意
 *   run 状态/事件。
 * - BFF 的 X-Intellect-User 来自 AuthSession → /api/members/me 解析。原实现
 *   (backendContextMiddleware)解析失败只记日志并继续,session 缺失/开关关闭时
 *   也不会强制拒绝,等价于把已认证请求降级为 profile 无身份调用。
 *
 * 行为(仅企业版后端生效,社区/普通后端直通):
 * - 无 AuthSession(无 token) → 401;
 * - member 解析失败(上游不可用/令牌无效/返回缺 id) → 503(认证源不可用 fail-closed);
 * - 通过后才放行后续 backendContextMiddleware / 路由。
 */
import type { MiddlewareHandler } from 'hono';
import { resolveAuthMode } from '../services/auth-mode';
import type { BackendStore, HarnessStore } from '../types/stores';
import { getAuthSession } from './auth-session';

export const requireEnterpriseMemberIdentity: MiddlewareHandler = async (
  c,
  next,
) => {
  const backendStore = c.get('backendStore') as BackendStore | undefined;
  const harnessStore = c.get('harnessStore') as HarnessStore | undefined;
  const backendId = c.req.header('X-Backend-Id') || '0';
  const session = getAuthSession(c);
  const authMode =
    session?.authMode ??
    resolveAuthMode(backendStore?.getBackend(backendId), harnessStore);

  if (authMode !== 'intellect-enterprise') {
    await next();
    return;
  }

  if (!session?.token) {
    return c.json(
      { code: 401, message: 'Unauthorized: missing member session' },
      401,
    );
  }

  try {
    const { resolveMemberInfoFromContext } =
      await import('../services/member-id-resolver');
    const info = await resolveMemberInfoFromContext(c);
    if (!info?.memberId) {
      return c.json({ code: 503, message: 'Member identity unavailable' }, 503);
    }
  } catch (err) {
    console.error(
      '[require-enterprise-member] member resolve failed:',
      (err as Error).message,
    );
    return c.json({ code: 503, message: 'Member identity unavailable' }, 503);
  }

  await next();
};
