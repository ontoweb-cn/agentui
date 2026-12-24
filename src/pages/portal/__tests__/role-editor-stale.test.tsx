/**
 * RoleEditor 失效权限点路径回归（uid-app-perm-tier 功能① + 评审 R-02）：
 * - 服务端 stale_permissions 判失效的存量点：行内标注 staleNote、复选框禁用；
 * - 点保存时失效点不提交（effective），成功提示带移除数量（savedWithStaleRemoved）；
 * - 平台档行可勾选；失效点不计入新增/移除、不触发高风险确认框。
 * 评审修正记录：失效判定以服务端为准，前端不从应用目录反推（目录读取失败/应用
 * 注销时页面反推不出来）。
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes as RouterRoutes,
} from 'react-router';

jest.mock('@/services/uid/api', () => ({
  ...jest.requireActual('@/services/uid/api'),
  api: {
    ...(jest.requireActual('@/services/uid/api') as { api: object }).api,
    role: jest.fn(),
    rolePermissions: jest.fn(),
    apps: jest.fn(),
    appPermissions: jest.fn(),
    upsertRole: jest.fn(),
    roleAssignmentsByRole: jest.fn(),
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

// load 的 useCallback 依赖 t：替身必须是稳定引用，否则每次渲染重建 load、effect 无限重跑。
const mockT = (key: string) => key;

import {
  api,
  type AppPermission,
  type Me,
  type RoleSummary,
} from '@/services/uid/api';
import { RoleEditor } from '../roles';

const ok = <T,>(data: T) => ({ data, total: null, status: 200, etag: null });

const mockApi = api as unknown as {
  role: jest.Mock;
  rolePermissions: jest.Mock;
  apps: jest.Mock;
  appPermissions: jest.Mock;
  upsertRole: jest.Mock;
  roleAssignmentsByRole: jest.Mock;
};

const me: Me = {
  person: { id: 1, name: '管理员', person_no: '1001' },
  org_code: 'wust',
  permissions: ['role:admin'],
  scopes: [{ name: '全校', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

const roleSummary = {
  code: 'E2EAPT_LEGACY',
  name: '存量角色',
  permissions: ['unit:read', 'app/ai:creator'],
  stale_permissions: ['app/ai:creator'],
  scope_all: false,
  is_system: false,
  status: 'active',
  assignment_count: 0,
  assigned_person_count: 0,
} as unknown as RoleSummary;

const appPerms: AppPermission[] = [
  {
    id: 1,
    app_code: 'ai',
    perm_code: 'creator',
    display_name: '项目负责人',
    kind: 'project',
    assignable: true,
    owner_only: false,
    status: 'active',
    sort: 1,
    description: '',
  },
  {
    id: 2,
    app_code: 'ai',
    perm_code: 'admin',
    display_name: '平台管理员',
    kind: 'platform',
    assignable: false,
    owner_only: false,
    status: 'active',
    sort: 2,
    description: '',
  },
];

function Layout() {
  return <Outlet context={me} />;
}

function renderEditor() {
  return render(
    <MemoryRouter initialEntries={['/uid/roles/E2EAPT_LEGACY']}>
      <RouterRoutes>
        <Route element={<Layout />}>
          <Route
            path="/uid/roles/:code"
            element={
              <RoleEditor
                code="E2EAPT_LEGACY"
                onClose={() => undefined}
                onSaved={() => undefined}
                onCreated={() => undefined}
              />
            }
          />
        </Route>
      </RouterRoutes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.role.mockResolvedValue(ok(roleSummary));
  mockApi.rolePermissions.mockResolvedValue(ok({ local: ['unit:read'] }));
  mockApi.apps.mockResolvedValue(
    ok([
      {
        id: 1,
        org_code: 'wust',
        app_code: 'ai',
        display_name: 'AI DevOps',
        status: 'active',
        sync_mode: 'none',
        scope_channel: 'none',
        platform_channel: 'idp_role',
      },
    ]),
  );
  mockApi.appPermissions.mockResolvedValue(ok(appPerms));
  mockApi.roleAssignmentsByRole.mockResolvedValue(ok([]));
  mockApi.upsertRole.mockResolvedValue(ok(roleSummary));
});

describe('RoleEditor：服务端失效清单（stale_permissions）', () => {
  it('失效的存量点标注保存时移除且复选框禁用，平台档行可勾选', async () => {
    renderEditor();
    const staleLabel = await screen.findByText('app/ai:creator');
    const staleItem = staleLabel.closest('label') as HTMLElement;
    expect(
      within(staleItem).getByText('portal.roles.staleNote'),
    ).toBeInTheDocument();
    expect(within(staleItem).getByRole('checkbox')).toBeDisabled();

    const adminLabel = screen
      .getByText('app/ai:admin')
      .closest('label') as HTMLElement;
    expect(adminLabel).toBeDefined();
    expect(within(adminLabel).getByRole('checkbox')).toBeEnabled();
  });

  it('保存时提交 effective（失效点被剔除），成功提示带移除数量，且不弹高风险确认', async () => {
    const user = userEvent.setup();
    renderEditor();
    await screen.findByText('app/ai:creator');
    // 失效点不计入新增/移除统计：确认框（confirmRiskyChange）不应出现。
    await user.click(
      await screen.findByRole('button', { name: 'common.save' }),
    );
    await waitFor(() => expect(mockApi.upsertRole).toHaveBeenCalledTimes(1));
    expect(mockApi.upsertRole.mock.calls[0][0]).toEqual(
      expect.objectContaining({ permissions: ['unit:read'] }),
    );
    expect(
      await screen.findByText('portal.roles.savedWithStaleRemoved'),
    ).toBeInTheDocument();
    // 保存后编辑器同步收起失效点：再次保存提交的是同一份 effective。
    await user.click(screen.getByRole('button', { name: 'common.save' }));
    await waitFor(() => expect(mockApi.upsertRole).toHaveBeenCalledTimes(2));
    expect(mockApi.upsertRole.mock.calls[1][0]).toEqual(
      expect.objectContaining({ permissions: ['unit:read'] }),
    );
  });

  it('应用注销后残留点（不在任何目录分组）落到已失效的权限点分组', async () => {
    mockApi.role.mockResolvedValue(
      ok({
        ...roleSummary,
        permissions: ['unit:read', 'app/gone:admin'],
        stale_permissions: ['app/gone:admin'],
      }),
    );
    renderEditor();
    const groupTitle = await screen.findByText('portal.roles.staleGroupTitle');
    const group = groupTitle.closest('div') as HTMLElement;
    // 行内 strong（显示名）与 code（编码）都是同一串：用 getAllByText 断言存在即可。
    expect(within(group).getAllByText('app/gone:admin').length).toBeGreaterThan(
      0,
    );
    expect(
      within(group).getByText('portal.roles.staleGroupNote'),
    ).toBeInTheDocument();
  });
});
