// 「项目管理」迁入开发专区后的回归：页面经 useMe() 读 Outlet context 里的 /api/me，
// 该 context 原先只由门户布局下发；在 DataLayout 下缺失时首次渲染即抛错（整页报错）。
// 用例渲染 manifest 的真实路由树（/dev 子树），不手抄路由配置。

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import type { ComponentType } from 'react';
import { MemoryRouter, useRoutes, type RouteObject } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));


const mockFeatures = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

import ProjectDetailPage from '@/pages/portal/project-detail';
import ProjectsPage from '@/pages/portal/projects';
import DataLayout from '../layout';
import definition from '../manifest';
import UidOutlet from '../uid-outlet';

const ME = {
  person: { id: 1, name: '张三', person_no: '1001' },
  org_code: 'ROOT',
  permissions: ['project:read', 'project:write'],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

const PROJECT = {
  id: 7,
  project_code: 'CS2026',
  name: '计算机网络',
  category_code: 'TEACHING',
  status: 'draft',
};

/** jsdom 环境没有全局 Response：按 uid 客户端实际用到的字段拼最小响应。 */
function respond(body: unknown, status = 200): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: () => null },
    text: () => Promise.resolve(text),
  } as unknown as Response;
}

const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL | undefined]>();

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((input) => {
    const url = String(input);
    // uid 接口的响应体即资源本身（列表为裸数组，总数走 X-Total-Count 头）。
    if (url.endsWith('/api/me')) return Promise.resolve(respond(ME));
    if (url.endsWith('/api/projects/7'))
      return Promise.resolve(respond(PROJECT));
    return Promise.resolve(respond([]));
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  mockFeatures.mockReturnValue({
    features: { 'intellect-uid': true },
    isLoading: false,
  });
});

const Stub: ComponentType = () => null;

/**
 * jest（CJS）不支持动态 import：从 importer 源码取出模块路径，命中表的取真实组件，
 * 其余页面一律占位。路径改动而未同步此表时，对应断言会失败而不是被静默跳过。
 */
const REAL_COMPONENTS: Record<string, ComponentType> = {
  './layout': DataLayout,
  './uid-outlet': UidOutlet,
  '@/pages/portal/projects': ProjectsPage,
  '@/pages/portal/project-detail': ProjectDetailPage,
};

type Loader = () => Promise<{ default: ComponentType }>;

function resolveComponent(loader: Loader): ComponentType {
  const path =
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/.exec(String(loader))?.[1] ?? '';
  return REAL_COMPONENTS[path] ?? Stub;
}

/** manifest 的 `() => import()` → 同步组件（仅取 `/dev` 子树，应用壳不在被测范围）。 */
function toRouteObjects(routes: Record<string, unknown>[]): RouteObject[] {
  return routes.map((route) => {
    const { Component, children, ...rest } = route;
    const next: RouteObject = { ...(rest as Omit<RouteObject, 'children'>) };
    if (Component) {
      // 必须作为组件类型挂载（而非直接调用），否则 Outlet 的层级嵌套会失效。
      const Resolved = resolveComponent(Component as Loader);
      next.element = <Resolved />;
    }
    if (Array.isArray(children)) {
      next.children = toRouteObjects(children as Record<string, unknown>[]);
    }
    return next;
  });
}

const uidCalls = () => fetchMock.mock.calls.map(([input]) => String(input));

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const DevRoutes = () =>
    useRoutes(
      toRouteObjects(
        definition.routes[0]?.children as Record<string, unknown>[],
      ),
    );
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <DevRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('开发专区「项目管理」uid 门控', () => {
  it('/dev/projects 渲染项目页而不抛错，并请求 /api/me', async () => {
    renderAt('/dev/projects');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'portal.projects.title' }),
    ).toBeInTheDocument();
    // 侧栏仍高亮「项目管理」
    expect(screen.getByTestId('data-submenu-projects')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await waitFor(() => expect(uidCalls()).toContain('/api/bff/uid/api/me'));
    expect(await screen.findByText('portal.projects.emptyTitle')).toBeInTheDocument();
  });

  it('/dev/projects/:id 渲染项目详情而不抛错', async () => {
    renderAt('/dev/projects/7');

    expect(
      await screen.findByRole('heading', { level: 1, name: '计算机网络' }),
    ).toBeInTheDocument();
    expect(uidCalls()).toContain('/api/bff/uid/api/projects/7');
  });

  it('intellect-uid 未开启时不发任何 uid 请求', async () => {
    mockFeatures.mockReturnValue({
      features: { 'intellect-uid': false },
      isLoading: false,
    });
    renderAt('/dev/projects');

    expect(screen.getByText('portal.scope.featureDisabledTitle')).toBeInTheDocument();
    expect(screen.getByTestId('data-submenu-projects')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('/api/me 返回 401 时提示重新登录，不渲染项目页', async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        respond(
          {
            code: 401,
            error: 'UID_AUTH_REJECTED',
            reason: 'missing_session',
            message: 'Unauthorized: missing imt_token session cookie',
          },
          String(input).endsWith('/api/me') ? 401 : 200,
        ),
      ),
    );
    renderAt('/dev/projects');

    expect(await screen.findByText('portal.scope.unauthorizedTitle')).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { level: 1, name: 'portal.projects.title' }),
    ).not.toBeInTheDocument();
  });
});
