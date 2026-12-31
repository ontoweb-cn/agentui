// uid 能力/会话门控（门户布局与开发专区「项目管理」共用）的状态矩阵，
// 以及门户布局重构后仍经 Outlet context 下发 me 的回归。

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockFeatures = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

import PortalLayout from '@/pages/portal';
import { UidScope } from '@/pages/portal/components/uid-scope';
import { useMe } from '@/pages/portal/hooks';
import portalEn from '@/pages/portal/locales/en';
import { UNAUTHORIZED_EVENT } from '@/services/uid/api';
import i18n from 'i18next';

// I1：门户页面词条在 feature manifest 懒加载，jest 环境手动并入（lng=en）
i18n.addResourceBundle('en', 'translation', portalEn, true, true);

const ADMIN = {
  person: { id: 1, name: '张三', person_no: '1001' },
  org_code: 'ROOT',
  permissions: ['*'],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

const MEMBER = {
  ...ADMIN,
  person: { id: 2, name: '李四', person_no: '2002' },
  permissions: ['project:read:member'],
  scopes: [],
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

/** BFF 自身会话拒绝（imt_token 缺失/失效）的 401 响应体（bff/src/routes/uid.ts reject）。 */
const SESSION_REJECT = {
  code: 401,
  error: 'UID_AUTH_REJECTED',
  reason: 'missing_session',
  message: 'Unauthorized: missing imt_token session cookie',
};

function mockMe(body: unknown = ADMIN, status = 200) {
  fetchMock.mockImplementation(() => Promise.resolve(respond(body, status)));
}

/**
 * /api/me 持续 401，超过 max 次后改回成功：若出现「401 → 重查」循环，
 * 调用次数会越过上限而快速断言失败，而不是把进程拖到内存耗尽。
 */
function mockMeExpiring(max = 10) {
  let calls = 0;
  fetchMock.mockImplementation(() => {
    calls += 1;
    const lost = calls <= max;
    return Promise.resolve(
      respond(lost ? SESSION_REJECT : ADMIN, lost ? 401 : 200),
    );
  });
}

/** 留出若干宏任务，让潜在的后续请求（如有）有机会发出。 */
function settle() {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

function renderNode(node: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/uid/x']}>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

function Scope({ name = 'child' }: { name?: string }) {
  return <UidScope>{(me) => <p>{`${name}:${me.person.name}`}</p>}</UidScope>;
}

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  mockFeatures.mockReturnValue({
    features: { 'intellect-uid': true },
    isLoading: false,
  });
});

describe('UidScope', () => {
  it('能力检查中显示占位，不渲染子内容也不请求 /api/me', () => {
    mockFeatures.mockReturnValue({ features: undefined, isLoading: true });
    renderNode(<Scope />);

    expect(screen.getByText('Querying portal capability…')).toBeInTheDocument();
    expect(screen.queryByText('child:张三')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('intellect-uid 未开启时阻断，不发起任何 uid 请求', () => {
    mockFeatures.mockReturnValue({
      features: { 'intellect-uid': false },
      isLoading: false,
    });
    renderNode(<Scope />);

    expect(
      screen.getByText('Portal capability is not enabled'),
    ).toBeInTheDocument();
    expect(screen.queryByText('child:张三')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('会话校验中显示占位，通过后才把 me 交给子内容', async () => {
    mockMe();
    renderNode(<Scope />);

    expect(await screen.findByText('child:张三')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/bff/uid/api/me',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('/api/me 返回 BFF 会话拒绝 401 时提示重新登录', async () => {
    mockMe(SESSION_REJECT, 401);
    renderNode(<Scope />);

    expect(
      await screen.findByText('Not signed in or session expired'),
    ).toBeInTheDocument();
    expect(screen.getByText('Go to sign-in')).toBeInTheDocument();
    expect(screen.queryByText('child:张三')).not.toBeInTheDocument();
  });

  it('/api/me 返回上游 401（断言验签失败）时显示门户校验异常，不引导重新登录，可重试', async () => {
    mockMe(
      {
        error: 'unauthenticated: unknown assertion key',
        code: 'unauthenticated',
      },
      401,
    );
    renderNode(<Scope />);

    expect(
      await screen.findByText('Portal verification error'),
    ).toBeInTheDocument();
    expect(screen.getByText(/no need to sign in again/i)).toBeInTheDocument();
    // 会话可能仍有效：不出现「前往登录」按钮，避免误导用户反复重登
    expect(screen.queryByText('Go to sign-in')).not.toBeInTheDocument();
    expect(screen.queryByText('child:张三')).not.toBeInTheDocument();

    mockMe();
    await act(async () => {
      screen.getByText('Retry').click();
    });
    expect(await screen.findByText('child:张三')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('/api/me 返回 403 时显示「未开通门户身份」友好态（门户工作台重构 R1）', async () => {
    mockMe({ error: 'forbidden' }, 403);
    renderNode(<Scope />);

    expect(
      await screen.findByText('Portal identity not provisioned'),
    ).toBeInTheDocument();
  });

  it('/api/me 其他失败显示错误并可重试', async () => {
    mockMe({ error: 'boom' }, 500);
    renderNode(<Scope />);
    expect(await screen.findByText('boom')).toBeInTheDocument();

    mockMe();
    await act(async () => {
      screen.getByText('重试').click();
    });

    expect(await screen.findByText('child:张三')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('首次校验即 401：只请求一次 /api/me，不自我重查', async () => {
    mockMeExpiring();
    renderNode(<Scope />);

    expect(
      await screen.findByText('Not signed in or session expired'),
    ).toBeInTheDocument();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('会话中途失效：业务请求的 401 只触发一次重查，重查仍 401 不再循环', async () => {
    // 回归：refetch 默认 cancelRefetch，缓存有数据时 /api/me 自身的 401 会再次触发
    // 重查，旧实现在此场景下无限重发 /api/me。
    mockMe();
    renderNode(<Scope />);
    await screen.findByText('child:张三');

    let sessionLost = false;
    fetchMock.mockImplementation(() =>
      Promise.resolve(
        respond(sessionLost ? SESSION_REJECT : ADMIN, sessionLost ? 401 : 200),
      ),
    );
    sessionLost = true;
    await act(async () => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });

    expect(
      await screen.findByText('Not signed in or session expired'),
    ).toBeInTheDocument();
    expect(screen.queryByText('child:张三')).not.toBeInTheDocument();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('多条业务请求同时 401：只重查一次', async () => {
    mockMe();
    renderNode(<Scope />);
    await screen.findByText('child:张三');
    mockMe(SESSION_REJECT, 401);

    await act(async () => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });

    expect(
      await screen.findByText('Not signed in or session expired'),
    ).toBeInTheDocument();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('业务请求 401 但会话仍有效：重查后以最新 me 重新渲染', async () => {
    mockMe();
    renderNode(<Scope />);
    await screen.findByText('child:张三');
    mockMe(MEMBER);

    await act(async () => {
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    });

    expect(await screen.findByText('child:李四')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe('PortalLayout', () => {
  function MeReader() {
    const me = useMe();
    return <p>{`page:${me.person.name}`}</p>;
  }

  function renderPortal() {
    return renderNode(
      <Routes>
        <Route path="/uid" element={<PortalLayout />}>
          <Route path="x" element={<MeReader />} />
        </Route>
      </Routes>,
    );
  }

  it('能力与 /api/me 校验通过后，页面经 useMe() 读到 me', async () => {
    mockMe(MEMBER);
    renderPortal();

    expect(await screen.findByText('page:李四')).toBeInTheDocument();
  });

  it('普通用户（仅基线权限）只出现 工作台+我的工作台（门户工作台重构 R2/R3）', async () => {
    mockMe(MEMBER);
    renderPortal();
    await screen.findByText('page:李四');

    // 我的工作台：第 2 位、零权限点门槛；按 DOM 顺序断言前两项
    const menuList = screen
      .getByTestId('portal-submenu-dashboard')
      .closest('ul');
    const menuIds = menuList
      ? [...menuList.querySelectorAll('[data-testid^="portal-submenu-"]')].map(
          (el) =>
            el.getAttribute('data-testid')?.replace('portal-submenu-', ''),
        )
      : [];
    expect(menuIds.slice(0, 2)).toEqual(['dashboard', 'my']);
    // 我的成员/我的邀请/个人资料已并入 TAB，不再出现在左侧菜单
    for (const id of ['memberships', 'invitations', 'profile']) {
      expect(
        screen.queryByTestId(`portal-submenu-${id}`),
      ).not.toBeInTheDocument();
    }
    // 需管理权限点的入口按 permissions 过滤；三个分组项亦全部隐藏（分组可见=任一子 TAB 可见）
    for (const id of [
      'units',
      'roles',
      'apps',
      'persons',
      'jobs',
      'settings',
      'org',
      'ops',
    ]) {
      expect(
        screen.queryByTestId(`portal-submenu-${id}`),
      ).not.toBeInTheDocument();
    }
  });

  it('管理员菜单：三个分组按序出现，旧管理项不再单列（门户 D5 后续；导入导出并入运行维护）', async () => {
    mockMe(ADMIN);
    renderPortal();
    await screen.findByText('page:张三');

    const menuList = screen
      .getByTestId('portal-submenu-dashboard')
      .closest('ul');
    const menuIds = menuList
      ? [...menuList.querySelectorAll('[data-testid^="portal-submenu-"]')].map(
          (el) =>
            el.getAttribute('data-testid')?.replace('portal-submenu-', ''),
        )
      : [];
    expect(menuIds).toEqual(['dashboard', 'my', 'settings', 'org', 'ops']);
  });

  it('分组项可见性=任一子 TAB 可见：仅 dict:read 只见系统设置组', async () => {
    mockMe({ ...MEMBER, permissions: ['dict:read'] });
    renderPortal();
    await screen.findByText('page:李四');

    const menuList = screen
      .getByTestId('portal-submenu-dashboard')
      .closest('ul');
    const menuIds = menuList
      ? [...menuList.querySelectorAll('[data-testid^="portal-submenu-"]')].map(
          (el) =>
            el.getAttribute('data-testid')?.replace('portal-submenu-', ''),
        )
      : [];
    expect(menuIds).toEqual(['dashboard', 'my', 'settings']);
    expect(screen.queryByTestId('portal-submenu-org')).not.toBeInTheDocument();
    expect(screen.queryByTestId('portal-submenu-ops')).not.toBeInTheDocument();
  });

  it('能力未开启时整页阻断，页面不发请求', () => {
    mockFeatures.mockReturnValue({
      features: { 'intellect-uid': false },
      isLoading: false,
    });
    renderPortal();

    expect(
      screen.getByText('Portal capability is not enabled'),
    ).toBeInTheDocument();
    expect(screen.queryByText('page:李四')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
