/**
 * 分组注册表不变量（门户 D5 后续）：
 * - 旧路径重定向映射的落点 ?tab= 必须是目标分组已声明的 TAB；
 * - 旧路径与新分组路径互不重叠（详情路由沿用旧前缀，不受收敛影响）。
 */

import { Routes } from '@/constants/routes';
import { LEGACY_TAB_REDIRECTS, PORTAL_GROUPS } from '../nav-groups';

describe('LEGACY_TAB_REDIRECTS 不变量（门户 D5 后续）', () => {
  it('十一条旧路径全部映射，落点 tab 都是目标分组已声明的 TAB', () => {
    expect(LEGACY_TAB_REDIRECTS).toHaveLength(11);
    for (const { from, to } of LEGACY_TAB_REDIRECTS) {
      const url = new URL(to, 'http://localhost');
      const group = PORTAL_GROUPS.find((item) => item.to === url.pathname);
      if (!group) throw new Error(`重定向落点不是分组页: ${to}`);
      const tabKey = url.searchParams.get('tab');
      expect(group.tabs.some((tab) => tab.key === tabKey)).toBe(true);
      expect(from).not.toBe(group.to);
    }
  });

  it('旧路径与新分组路径互不重叠；新建/详情路由不在重定向映射里', () => {
    const groupPaths = PORTAL_GROUPS.map((group) => group.to);
    const froms = LEGACY_TAB_REDIRECTS.map((item) => item.from);

    for (const from of froms) {
      expect(groupPaths).not.toContain(from);
    }
    expect(froms).not.toContain(Routes.PortalPersonCreate);
    expect(froms).not.toContain(Routes.PortalRoleDetail);
  });
});
