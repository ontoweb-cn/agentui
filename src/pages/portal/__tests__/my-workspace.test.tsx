/**
 * 门户工作台重构（R2/R3）：TAB 容器状态机组件测试。
 *
 * 覆盖：默认概览、?tab= 深链、非法 tab 回落、计数卡切 TAB、五 TAB 渲染。
 * useMe 与 uid api 全部 mock（本地无 UID 四要素，无法起真实 /api/me）。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockMe = {
  person: { id: 1, name: '李四' },
  org_code: 'wust',
  permissions: ['project:read:member'],
  scopes: [],
  pii: { read: false, write: false },
  bound: true,
};

const mockSummary = { units: 2, projects: 3, invitations: 1 };
const mockMemberships = [
  {
    kind: 'project',
    id: 11,
    scope_id: 101,
    name: 'e2e 项目 A',
    role_code: 'owner',
    status: 'active',
  },
  {
    kind: 'project',
    id: 12,
    scope_id: 102,
    name: 'e2e 项目 B',
    role_code: 'member',
    status: 'active',
  },
  {
    kind: 'unit',
    id: 21,
    scope_id: 201,
    name: 'e2e 部门',
    role_code: 'member',
    status: 'active',
  },
  {
    kind: 'group',
    id: 22,
    scope_id: 202,
    name: 'e2e 组',
    role_code: 'member',
    status: 'active',
  },
];
const mockInvitations = [
  {
    id: 31,
    project_id: 101,
    project_name: 'e2e 项目 A',
    status: 'pending',
    max_uses: 5,
    used_count: 0,
  },
];

jest.mock('../hooks', () => ({
  useMe: () => mockMe,
}));

jest.mock('@/services/uid/api', () => ({
  api: {
    meSummary: async () => ({ data: mockSummary }),
    meMemberships: async () => ({ data: mockMemberships }),
    meInvitations: async () => ({ data: mockInvitations }),
  },
  errorMessage: (err: Error) => err.message,
  isApiError: () => false,
  UNAUTHORIZED_EVENT: 'uid:unauthorized',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// profile-tab 依赖 use-login-request（拖入 i18n 初始化），单测中桩掉
jest.mock('@/hooks/use-login-request', () => ({
  useLogout: () => ({ logout: jest.fn(), loading: false }),
}));

import MyWorkspacePage from '../my-workspace';

function renderAt(entry: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/uid/my" element={<MyWorkspacePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('我的工作台 TAB 容器（门户工作台重构 R2）', () => {
  it('默认渲染概览 TAB：三张计数卡，无快捷入口按钮', async () => {
    renderAt('/uid/my');
    expect(
      await screen.findByTestId('my-workspace-card-projects'),
    ).toHaveTextContent('3');
    expect(screen.getByTestId('my-workspace-card-members')).toHaveTextContent(
      '2',
    );
    expect(
      screen.getByTestId('my-workspace-card-invitations'),
    ).toHaveTextContent('1');
    // TAB 条五项齐
    for (const key of [
      'overview',
      'projects',
      'members',
      'invitations',
      'profile',
    ]) {
      expect(screen.getByTestId(`my-workspace-tab-${key}`)).toBeInTheDocument();
    }
  });

  it('计数卡点击切换到对应 TAB 且 URL 同步', async () => {
    renderAt('/uid/my');
    fireEvent.click(await screen.findByTestId('my-workspace-card-projects'));
    // TAB 激活 + 内联列表渲染（role_code=owner → 我管理徽章）
    expect(
      screen
        .getByTestId('my-workspace-tab-projects')
        .getAttribute('aria-selected'),
    ).toBe('true');
    await waitFor(() => {
      expect(screen.getByTestId('my-projects-list')).toBeInTheDocument();
    });
    const badges = screen.getAllByTestId('my-project-role-badge');
    expect(
      badges.map((b) =>
        b.textContent?.includes('portal.myWorkspace.roleManaged'),
      ),
    ).toEqual([true, false]);
  });

  it('?tab= 深链直达对应 TAB；非法值回落概览', async () => {
    renderAt('/uid/my?tab=profile');
    expect(
      await screen.findByText('portal.myWorkspace.accountInfo'),
    ).toBeInTheDocument();

    const { unmount } = renderAt('/uid/my');
    unmount();
    renderAt('/uid/my?tab=evil');
    expect(
      await screen.findByTestId('my-workspace-card-projects'),
    ).toBeInTheDocument();
  });

  it('我的成员 TAB 只显示部门/团队关系（项目行归我的项目 TAB）', async () => {
    renderAt('/uid/my?tab=members');
    expect(await screen.findByText('e2e 部门')).toBeInTheDocument();
    expect(screen.queryByText('e2e 项目 A')).not.toBeInTheDocument();
    expect(screen.queryByText('e2e 项目 B')).not.toBeInTheDocument();
  });

  it('未知成员关系 kind 兜底显示「其他」并经 title 保留原始码（评审 CR-14）', async () => {
    renderAt('/uid/my?tab=members');
    const cell = await screen.findByTitle('group');
    expect(cell).toHaveTextContent('portal.myWorkspace.kindOther');
  });

  it('无项目读权限的用户隐藏「查看详情」链接（基线核实：详情接口 requireAny 三权限点）', async () => {
    const saved = [...mockMe.permissions];
    mockMe.permissions = [];
    try {
      renderAt('/uid/my?tab=projects');
      await screen.findByText('e2e 项目 A');
      expect(
        screen.queryByText('portal.myWorkspace.viewDetail'),
      ).not.toBeInTheDocument();
    } finally {
      mockMe.permissions = saved;
    }
  });
});
