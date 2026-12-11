/**
 * 门户路由表行为回归（门户 D5 后续）。
 *
 * routes.tsx 的 loader 302 无法单测到（路由表含全量 lazy 页面），本文件用
 * **真实路径常量 + 共享的 LEGACY_TAB_REDIRECTS 映射**复刻门户 children 的
 * 路由形状（面板用桩元素，不拖入页面组件），验证：
 * 1. 十条旧列表路径经 loader 重定向精确落到分组页对应 ?tab=；
 * 2. react-router 静态段排名不误吞：/uid/persons/new、/uid/persons/:id、
 *    /uid/roles/:code、/uid/apps/:code、/uid/imports 仍命中各自路由。
 */

import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, redirect, RouterProvider } from 'react-router';

import { Routes } from '@/constants/routes';
import { LEGACY_TAB_REDIRECTS, PORTAL_GROUPS } from '../nav-groups';

// 本 jest 的 jsdom 无 fetch 家族全局（uid-scope.test 同款前提）：
// createMemoryRouter 初始化会构造 loader Request，这里给最小桩（重定向 loader 不读请求体）。
class MinimalRequest {
  url: string;
  method = 'GET';
  signal = new AbortController().signal;
  constructor(input: string | URL | MinimalRequest) {
    this.url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
  }
}
if (typeof globalThis.Request === 'undefined') {
  globalThis.Request = MinimalRequest as unknown as typeof Request;
}
// redirect() 会 new Headers() 构造头再传入 Response；此环境 Headers 可用而 Response 缺位，
// MinimalResponse 需兼容 Headers 实例（forEach 迭代）与普通对象，并暴露 get/has。
class MinimalResponse {
  status: number;
  statusText = '';
  // isResponse 的鸭子判定要求 typeof body !== 'undefined'（真实 Response.body 为流或 null）。
  body = null;
  headers: {
    get: (name: string) => string | null;
    has: (name: string) => boolean;
    set: (name: string, value: string) => void;
  };
  constructor(_body?: unknown, init?: { status?: number; headers?: unknown }) {
    this.status = init?.status ?? 200;
    const map = new Map<string, string>();
    const incoming = init?.headers as
      | { forEach?: (cb: (value: string, key: string) => void) => void }
      | Record<string, string>
      | undefined;
    if (incoming) {
      if (typeof incoming.forEach === 'function') {
        incoming.forEach((value, key) => map.set(key.toLowerCase(), value));
      } else {
        for (const [key, value] of Object.entries(incoming)) {
          map.set(key.toLowerCase(), value);
        }
      }
    }
    this.headers = {
      get: (name: string) => map.get(name.toLowerCase()) ?? null,
      has: (name: string) => map.has(name.toLowerCase()),
      // 相对重定向会被 normalizeRelativeRoutingRedirectResponse 回写绝对 Location。
      set: (name: string, value: string) =>
        void map.set(name.toLowerCase(), value),
    };
  }
}
if (typeof globalThis.Response === 'undefined') {
  globalThis.Response = MinimalResponse as unknown as typeof Response;
}

function stub(label: string) {
  return function RouteStub() {
    return <p data-testid={label}>{label}</p>;
  };
}

function buildRouter(entry: string) {
  const routes = [
    // 与 routes.tsx 门户 children 同构：分组页 + 旧路径 loader 重定向 + 详情路由。
    ...PORTAL_GROUPS.map((group) => ({
      path: group.to,
      Component: stub(`group-${group.key}`),
    })),
    ...LEGACY_TAB_REDIRECTS.map(({ from, to }) => ({
      path: from,
      loader: () => redirect(to),
    })),
    { path: Routes.PortalRoleDetail, Component: stub('role-detail') },
    { path: `${Routes.PortalApps}/:code`, Component: stub('app-detail') },
    { path: Routes.PortalPersonCreate, Component: stub('person-create') },
    { path: `${Routes.PortalPersons}/:id`, Component: stub('person-detail') },
    { path: Routes.PortalImports, Component: stub('imports') },
  ];
  return createMemoryRouter(routes, { initialEntries: [entry] });
}

describe('旧管理列表路径 loader 302（门户 D5 后续）', () => {
  it.each(LEGACY_TAB_REDIRECTS.map(({ from, to }) => [from, to]))(
    '%s → %s',
    async (from, to) => {
      const router = buildRouter(from);
      render(<RouterProvider router={router} />);

      const url = new URL(to, 'http://localhost');
      const group = PORTAL_GROUPS.find((item) => item.to === url.pathname);
      if (!group) throw new Error(`重定向落点不是分组页: ${to}`);

      await screen.findByTestId(`group-${group.key}`);
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(url.pathname);
        expect(router.state.location.search).toBe(url.search);
      });
    },
  );

  it('静态段排名不误吞：详情/新建/独立路由不受重定向影响', async () => {
    const cases: Array<[string, string]> = [
      [`${Routes.PortalRoles}/admin`, 'role-detail'],
      [`${Routes.PortalApps}/app-x`, 'app-detail'],
      [Routes.PortalPersonCreate, 'person-create'],
      [`${Routes.PortalPersons}/42`, 'person-detail'],
      [Routes.PortalImports, 'imports'],
    ];
    for (const [entry, label] of cases) {
      const router = buildRouter(entry);
      render(<RouterProvider router={router} />);

      expect(await screen.findByTestId(label)).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(entry);
    }
  });
});
