/**
 * 应用详情 → 权限目录 → 新增权限点：权限编码从应用契约选择（与 uid-portal 方案 B 同口径）。
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes as RouterRoutes,
} from 'react-router';

// jest.mock 会被提升到 import 之前：替身函数在工厂里创建，再经被替换的模块取出。
jest.mock('@/services/uid/api', () => ({
  ...jest.requireActual('@/services/uid/api'),
  api: {
    ...(jest.requireActual('@/services/uid/api') as { api: object }).api,
    app: jest.fn(),
    appPermissions: jest.fn(),
    appContracts: jest.fn(),
    appRoleMap: jest.fn(),
    upsertAppPermission: jest.fn(),
  },
}));

// i18n 用 key 直通替身（同 my-workspace.test.tsx）：断言只认词条 key，不依赖词条内容。
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import {
  api,
  type AppContract,
  type AppPermission,
  type AppRegistry,
  type Me,
} from '@/services/uid/api';
import AppDetailPage from './app-detail';

const ok = <T,>(data: T) => ({ data, total: null, status: 200, etag: null });

const mockApi = api as unknown as {
  app: jest.Mock;
  appPermissions: jest.Mock;
  appContracts: jest.Mock;
  appRoleMap: jest.Mock;
  upsertAppPermission: jest.Mock;
};

const me = {
  person_id: 1,
  subject: 'admin',
  org_code: 'wust',
  permissions: ['role:admin'],
  scopes: [{ all: true }],
} as unknown as Me;

const app: AppRegistry = {
  id: 1,
  org_code: 'wust',
  app_code: 'ai-devops-service',
  display_name: 'AI DevOps',
  status: 'active',
  sync_mode: 'none',
  scope_channel: 'none',
  platform_channel: 'none',
};

const contract: AppContract = {
  app_code: 'ai-devops-service',
  seeds: [],
  permissions: [
    {
      perm_code: 'admin',
      display_name: '平台管理',
      kind: 'platform',
      assignable: false,
      owner_only: false,
      sort: 1,
      description: '',
    },
    {
      perm_code: 'project-dev',
      display_name: '项目开发',
      kind: 'project',
      assignable: true,
      owner_only: false,
      sort: 2,
      description: '项目内开发',
    },
  ],
};

const perms: AppPermission[] = [
  {
    id: 1,
    app_code: 'ai-devops-service',
    perm_code: 'project-dev',
    display_name: '项目开发（旧名）',
    kind: 'project',
    assignable: true,
    owner_only: false,
    status: 'revoked',
    sort: 42,
  },
];

// useMe 从门户布局的 outlet context 读取 /api/me，测试里用最简布局注入。
function Layout() {
  return <Outlet context={me} />;
}

async function openAddPermDialog(contracts: AppContract[] | Error) {
  mockApi.app.mockResolvedValue(ok(app));
  mockApi.appPermissions.mockResolvedValue(ok(perms));
  mockApi.appRoleMap.mockResolvedValue(ok([]));
  if (contracts instanceof Error) {
    mockApi.appContracts.mockRejectedValue(contracts);
  } else {
    mockApi.appContracts.mockResolvedValue(ok(contracts));
  }
  render(
    <MemoryRouter initialEntries={['/portal/apps/ai-devops-service']}>
      <RouterRoutes>
        <Route element={<Layout />}>
          <Route path="/portal/apps/:code" element={<AppDetailPage />} />
        </Route>
      </RouterRoutes>
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('tab', { name: 'portal.appDetail.tabs.perms' }),
  );
  const addButton = await screen.findByRole('button', {
    name: 'portal.appDetail.perms.addPerm',
  });
  return { user, addButton };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('新增权限点：权限编码从契约选择', () => {
  it('下拉列出契约权限行并标注已登记状态，选中后带出名称、锁定档位', async () => {
    const { user, addButton } = await openAddPermDialog([contract]);
    await waitFor(() => expect(addButton).toBeEnabled());
    await user.click(addButton);

    const dialog = await screen.findByRole('dialog');
    const [codeSelect, kindSelect] = within(dialog).getAllByRole(
      'combobox',
    ) as HTMLSelectElement[];
    const options = within(codeSelect).getAllByRole(
      'option',
    ) as HTMLOptionElement[];
    expect(options.map((option) => option.textContent)).toEqual([
      'portal.appDetail.perms.selectCode',
      'admin（portal.appDetail.kind.platform） · 平台管理',
      'project-dev（portal.appDetail.kind.project） · 项目开发 · portal.appDetail.perms.noteRevokedRestore',
    ]);

    await user.selectOptions(codeSelect, '1');
    // 契约模式下没有手填输入框：编码只读地来自下拉。
    expect(
      within(dialog).queryByPlaceholderText(
        'portal.appDetail.perms.codePlaceholder',
      ),
    ).toBeNull();
    expect(within(dialog).getByDisplayValue('项目开发')).toBeTruthy();
    expect(kindSelect).toBeDisabled();
    expect(kindSelect).toHaveValue('project');
  });

  it('没有选编码就保存被拦下，不提交', async () => {
    const { user, addButton } = await openAddPermDialog([contract]);
    await waitFor(() => expect(addButton).toBeEnabled());
    await user.click(addButton);
    const dialog = await screen.findByRole('dialog');

    await user.click(
      within(dialog).getByRole('button', { name: 'common.save' }),
    );
    // 占位项 <option> 已改为词条 key；这句中文来自 app-perm-contract 的校验函数，
    // 这里只认错误提示那个 <p>。
    const errorText = await within(dialog).findByText(
      (_, element) =>
        element?.tagName === 'P' &&
        element.textContent === 'portal.appDetail.perms.selectCode',
    );
    expect(errorText).toBeTruthy();
    expect(mockApi.upsertAppPermission).not.toHaveBeenCalled();
  });

  it('契约加载失败：入口禁用并提示刷新，不退回手填', async () => {
    const { addButton } = await openAddPermDialog(new Error('idp unavailable'));
    await waitFor(() => expect(addButton).toBeDisabled());
    expect(
      await screen.findByText('portal.appDetail.perms.contractFailedHint'),
    ).toBeTruthy();
  });

  it('未登记契约：退回手填编码', async () => {
    const { user, addButton } = await openAddPermDialog([]);
    await waitFor(() => expect(addButton).toBeEnabled());
    await user.click(addButton);

    const dialog = await screen.findByRole('dialog');
    const [codeInput, kindSelect] = [
      within(dialog).getByPlaceholderText(
        'portal.appDetail.perms.codePlaceholder',
      ),
      ...within(dialog).getAllByRole('combobox'),
    ] as [HTMLInputElement, HTMLSelectElement];
    expect(
      within(dialog).queryByRole('combobox', {
        name: /codeFromContract/,
      }),
    ).toBeNull();
    expect(codeInput).toBeTruthy();
    expect(kindSelect).toBeEnabled();
  });
});
