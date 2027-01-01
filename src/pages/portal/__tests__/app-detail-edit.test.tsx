/**
 * 应用详情编辑/预检、默认角色映射 seed、权限目录批量导入测试（补齐 uid-portal 对齐功能）。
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
    app: jest.fn(),
    appPermissions: jest.fn(),
    appContracts: jest.fn(),
    appRoleMap: jest.fn(),
    upsertAppRoleMap: jest.fn(),
    importAppPermissions: jest.fn(),
    upsertAppPermission: jest.fn(),
    patchApp: jest.fn(),
    appPreflight: jest.fn(),
    appAutoLinkPreview: jest.fn(),
  },
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import {
  api,
  type AppContract,
  type AppPermission,
  type AppPreflightReport,
  type AppRegistry,
  type Me,
} from '@/services/uid/api';
import AppDetailPage from '../app-detail';

const ok = <T,>(data: T) => ({ data, total: null, status: 200, etag: null });

const mockApi = api as unknown as {
  app: jest.Mock;
  appPermissions: jest.Mock;
  appContracts: jest.Mock;
  appRoleMap: jest.Mock;
  upsertAppRoleMap: jest.Mock;
  importAppPermissions: jest.Mock;
  upsertAppPermission: jest.Mock;
  patchApp: jest.Mock;
  appPreflight: jest.Mock;
  appAutoLinkPreview: jest.Mock;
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
  app_code: 'ai-devops',
  display_name: 'AI DevOps',
  status: 'active',
  sync_mode: 'none',
  scope_channel: 'none',
  platform_channel: 'none',
};

const contract: AppContract = {
  app_code: 'ai-devops',
  seeds: [],
  permissions: [
    {
      perm_code: 'project-dev',
      display_name: '项目开发',
      kind: 'project',
      assignable: true,
      owner_only: false,
      sort: 1,
      description: '',
    },
  ],
};

const perms: AppPermission[] = [
  {
    id: 1,
    app_code: 'ai-devops',
    perm_code: 'project-dev',
    display_name: '项目开发',
    kind: 'project',
    assignable: true,
    owner_only: false,
    status: 'active',
    sort: 1,
  },
];

const preflightOk: AppPreflightReport = {
  app_code: 'ai-devops',
  fail: 0,
  warn: 0,
  checks: [
    { id: 'P1', name: 'channel prerequisite', status: 'pass' },
    { id: 'P2', name: 'api base url', status: 'pass' },
  ],
};

function Layout() {
  return <Outlet context={me} />;
}

async function renderPage() {
  render(
    <MemoryRouter initialEntries={['/portal/apps/ai-devops']}>
      <RouterRoutes>
        <Route element={<Layout />}>
          <Route path="/portal/apps/:code" element={<AppDetailPage />} />
        </Route>
      </RouterRoutes>
    </MemoryRouter>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.app.mockResolvedValue(ok(app));
  mockApi.appPermissions.mockResolvedValue(ok(perms));
  mockApi.appContracts.mockResolvedValue(ok([contract]));
  mockApi.appRoleMap.mockResolvedValue(ok([]));
  mockApi.upsertAppRoleMap.mockResolvedValue(ok([]));
  mockApi.importAppPermissions.mockResolvedValue(
    ok({ total: 1, imported: 1, revoked: 0 }),
  );
  mockApi.patchApp.mockResolvedValue(ok(app));
  mockApi.appPreflight.mockResolvedValue(ok(preflightOk));
  mockApi.appAutoLinkPreview.mockResolvedValue(ok(null));
});

describe('应用详情编辑与通道预检', () => {
  it('打开编辑对话框自动预检，保存调用 patchApp', async () => {
    const user = await renderPage();
    await user.click(
      await screen.findByRole('button', {
        name: 'portal.appDetail.edit.button',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(mockApi.appPreflight).toHaveBeenCalledWith('ai-devops'),
    );
    const nameInput = within(dialog).getByDisplayValue('AI DevOps');
    await user.clear(nameInput);
    await user.type(nameInput, 'AI DevOps 2');
    await user.click(
      within(dialog).getByRole('button', { name: 'common.save' }),
    );
    await waitFor(() =>
      expect(mockApi.patchApp).toHaveBeenCalledWith('ai-devops', {
        display_name: 'AI DevOps 2',
        api_base_url: '',
        m2m_client_id: '',
        scope_channel: 'none',
        platform_channel: 'none',
      }),
    );
  });

  it('开启 API 直连缺地址/Client ID 时阻止提交', async () => {
    const user = await renderPage();
    await user.click(
      await screen.findByRole('button', {
        name: 'portal.appDetail.edit.button',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const [scopeSelect] = within(dialog).getAllByRole('combobox');
    await user.selectOptions(scopeSelect, 'api_push');
    await user.click(
      within(dialog).getByRole('button', { name: 'common.save' }),
    );
    expect(
      await within(dialog).findByText(
        'portal.appDetail.edit.channelPrerequisiteHint',
      ),
    ).toBeTruthy();
    expect(mockApi.patchApp).not.toHaveBeenCalled();
  });

  it('预检 P1/P2/P4 失败时阻断开启 API 直连', async () => {
    mockApi.appPreflight.mockResolvedValue(
      ok({
        app_code: 'ai-devops',
        fail: 1,
        warn: 0,
        checks: [{ id: 'P1', name: 'channel prerequisite', status: 'fail' }],
      }),
    );
    const user = await renderPage();
    await user.click(
      await screen.findByRole('button', {
        name: 'portal.appDetail.edit.button',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const [scopeSelect] = within(dialog).getAllByRole('combobox');
    await user.selectOptions(scopeSelect, 'api_push');
    const inputs = within(dialog).getAllByRole('textbox');
    // 第二个/第三个 textbox 为 API 地址与 M2M Client ID（第一个为显示名称）。
    await user.type(inputs[1], 'https://ai.wust.edu.cn/devops');
    await user.type(inputs[2], 'ia-ai-devops-service');
    await user.click(
      within(dialog).getByRole('button', { name: 'common.save' }),
    );
    expect(
      await within(dialog).findByText('portal.appDetail.edit.preflightBlocked'),
    ).toBeTruthy();
    expect(mockApi.patchApp).not.toHaveBeenCalled();
  });
});

describe('权限目录扩展（seed / 批量导入）', () => {
  it('默认角色映射 seed：添加行并全量保存', async () => {
    const user = await renderPage();
    await user.click(
      await screen.findByRole('tab', { name: 'portal.appDetail.tabs.perms' }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: 'portal.appDetail.perms.seedEdit',
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: 'portal.appDetail.perms.seedAddRow',
      }),
    );
    await user.click(
      screen.getByRole('button', {
        name: 'portal.appDetail.perms.seedSave',
      }),
    );
    await waitFor(() =>
      expect(mockApi.upsertAppRoleMap).toHaveBeenCalledWith('ai-devops', [
        { entity: 'project', local_role: 'member', app_role: 'project-dev' },
      ]),
    );
    expect(mockApi.appRoleMap).toHaveBeenCalledWith('ai-devops');
  });

  it('批量导入权限目录：默认填入契约模板并提交', async () => {
    const user = await renderPage();
    await user.click(
      await screen.findByRole('tab', { name: 'portal.appDetail.tabs.perms' }),
    );
    await user.click(
      await screen.findByRole('button', {
        name: 'portal.appDetail.perms.import',
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: 'portal.appDetail.perms.importSubmit',
      }),
    );
    await waitFor(() =>
      expect(mockApi.importAppPermissions).toHaveBeenCalledWith('ai-devops', [
        {
          perm_code: 'project-dev',
          display_name: '项目开发',
          kind: 'project',
          assignable: true,
          owner_only: false,
          sort: 1,
          description: '',
        },
      ]),
    );
  });
});
