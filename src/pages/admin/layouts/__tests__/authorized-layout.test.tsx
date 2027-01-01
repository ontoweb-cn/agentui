/**
 * Admin 控制台登录门（U18-b / QA-P4-01）：legacy 会话或 uid kb-app 权限点任一放行。
 */
import { render, screen, waitFor } from '@testing-library/react';

import AdminAuthorizedLayout from '../authorized-layout';
import { CurrentUserInfoContext } from '../root-layout';

jest.mock('@/utils/authorization-util', () => ({
  __esModule: true,
  default: {
    getAuthorization: jest.fn(() => ''),
    getUserInfoObject: jest.fn(() => null),
  },
}));

jest.mock('react-router', () => {
  const actual = jest.requireActual('react-router');
  return {
    ...actual,
    Outlet: () => <p>outlet</p>,
    Navigate: ({ to }: { to: string }) => <p>navigate:{to}</p>,
  };
});

function renderLayout() {
  return render(
    <CurrentUserInfoContext.Provider
      value={[{ userInfo: null, source: null }, () => {}]}
    >
      <AdminAuthorizedLayout />
    </CurrentUserInfoContext.Provider>,
  );
}

describe('AdminAuthorizedLayout uid 权限点会话（QA-P4-01）', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('无 legacy 会话但 /uid/api/me 持 app/kb-app:ops-read → 渲染 Outlet', async () => {
    const fetchMock = jest.fn(async () => ({
      ok: true,
      json: async () => ({ permissions: ['app/kb-app:ops-read'] }),
    }));
    (global as unknown as { fetch: typeof fetch }).fetch =
      fetchMock as unknown as typeof fetch;
    renderLayout();
    expect(await screen.findByText('outlet')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/bff/uid/api/me',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('uid 会话无 kb-app 权限点 → 跳回登录页', async () => {
    (global as unknown as { fetch: typeof fetch }).fetch = jest.fn(
      async () => ({
        ok: true,
        json: async () => ({ permissions: ['role:admin'] }),
      }),
    ) as unknown as typeof fetch;
    renderLayout();
    await waitFor(() =>
      expect(screen.getByText('navigate:/admin')).toBeInTheDocument(),
    );
  });

  it('无 uid 会话（401）→ 跳回登录页', async () => {
    (global as unknown as { fetch: typeof fetch }).fetch = jest.fn(
      async () => ({
        ok: false,
        status: 401,
        json: async () => ({}),
      }),
    ) as unknown as typeof fetch;
    renderLayout();
    await waitFor(() =>
      expect(screen.getByText('navigate:/admin')).toBeInTheDocument(),
    );
  });
});
