/**
 * 门户管理三分组 TAB 容器（门户 D5 后续）组件测试。
 *
 * 覆盖：默认 TAB=首个可见 TAB、?tab= 深链、非法值与无权限 TAB 回落、
 * orgScope 门控（apps/roles/smtp；运维组 jobs/reconcile/auditLogs 后端
 * handler 强制 Scope.All）、TAB 切换、←/→ 键盘循环（CR-9 同款）、
 * 零可见 TAB 的 ForbiddenState 兜底。
 * useMe 与十个面板页全部打桩（面板页自身的拉取/交互不在本测试范围）。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockAdmin = {
  person: { id: 1, name: '张三' },
  org_code: 'wust',
  permissions: ['*'],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

let mockMeValue = mockAdmin;

jest.mock('../hooks', () => ({
  useMe: () => mockMeValue,
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// 面板页打桩：容器测试只验证「按激活 TAB 挂载对应面板」。
// jest.mock 工厂被提升到 imports 阶段执行，不能引用顶层 import；
// 用 jest.requireActual 取真实 react（babel-jest 守卫白名单允许 jest 全局），
// 并声明 __esModule 走 interop default（否则整包被包成 default，组件变 object）。
jest.mock('../apps', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-apps' },
      'pane-apps',
    ),
}));
jest.mock('../dicts', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-dicts' },
      'pane-dicts',
    ),
}));
jest.mock('../smtp-settings', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-smtp' },
      'pane-smtp',
    ),
}));
jest.mock('../roles', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-roles' },
      'pane-roles',
    ),
}));
jest.mock('../units', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-units' },
      'pane-units',
    ),
}));
jest.mock('../persons', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-persons' },
      'pane-persons',
    ),
}));
jest.mock('../classes', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-classes' },
      'pane-classes',
    ),
}));
jest.mock('../jobs', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-jobs' },
      'pane-jobs',
    ),
}));
jest.mock('../reconcile', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-reconcile' },
      'pane-reconcile',
    ),
}));
jest.mock('../audit-logs', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-auditLogs' },
      'pane-auditLogs',
    ),
}));
jest.mock('../imports', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-imports' },
      'pane-imports',
    ),
}));
jest.mock('../kb-app-ops', () => ({
  __esModule: true,
  default: () =>
    (jest.requireActual('react') as typeof import('react')).createElement(
      'p',
      { 'data-testid': 'pane-kbApp' },
      'pane-kbApp',
    ),
}));

import OperationsPage from '../operations';
import OrgPeoplePage from '../org-people';
import SettingsPage from '../settings';

function renderAt(entry: string, element: React.ReactElement, path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path={path} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function tabId(group: string, key: string) {
  return `portal-group-tab-${group}-${key}`;
}

beforeEach(() => {
  mockMeValue = mockAdmin;
});

describe('系统设置分组页（门户 D5 后续）', () => {
  it('管理员默认 TAB=应用管理（首个可见 TAB），三个 TAB 齐', () => {
    renderAt('/uid/settings', <SettingsPage />, '/uid/settings');

    expect(
      screen.getByTestId('portal-group-tabs-settings'),
    ).toBeInTheDocument();
    for (const key of ['apps', 'dicts', 'smtp']) {
      expect(screen.getByTestId(tabId('settings', key))).toBeInTheDocument();
    }
    expect(
      screen
        .getByTestId(tabId('settings', 'apps'))
        .getAttribute('aria-selected'),
    ).toBe('true');
    expect(screen.getByTestId('pane-apps')).toBeInTheDocument();
    expect(screen.queryByTestId('pane-dicts')).not.toBeInTheDocument();
  });

  it('?tab= 深链直达对应 TAB', () => {
    renderAt('/uid/settings?tab=smtp', <SettingsPage />, '/uid/settings');

    expect(screen.getByTestId('pane-smtp')).toBeInTheDocument();
    expect(
      screen
        .getByTestId(tabId('settings', 'smtp'))
        .getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('非法 ?tab= 回落首个可见 TAB', () => {
    renderAt('/uid/settings?tab=evil', <SettingsPage />, '/uid/settings');

    expect(screen.getByTestId('pane-apps')).toBeInTheDocument();
  });

  it('点击 TAB 切换面板并选中', () => {
    renderAt('/uid/settings', <SettingsPage />, '/uid/settings');

    fireEvent.click(screen.getByTestId(tabId('settings', 'dicts')));

    expect(screen.getByTestId('pane-dicts')).toBeInTheDocument();
    expect(
      screen
        .getByTestId(tabId('settings', 'dicts'))
        .getAttribute('aria-selected'),
    ).toBe('true');
    expect(screen.queryByTestId('pane-apps')).not.toBeInTheDocument();
  });

  it('仅 dict:read 用户：apps/smtp TAB 隐藏，默认 dicts；深链 apps 回落 dicts', () => {
    mockMeValue = { ...mockAdmin, permissions: ['dict:read'], scopes: [] };

    const { unmount } = renderAt(
      '/uid/settings',
      <SettingsPage />,
      '/uid/settings',
    );
    expect(screen.getByTestId('pane-dicts')).toBeInTheDocument();
    expect(
      screen.queryByTestId(tabId('settings', 'apps')),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId(tabId('settings', 'smtp')),
    ).not.toBeInTheDocument();
    unmount();

    renderAt('/uid/settings?tab=apps', <SettingsPage />, '/uid/settings');
    // 深链指向无权限 TAB：回落首个可见 TAB
    expect(screen.getByTestId('pane-dicts')).toBeInTheDocument();
    expect(screen.queryByTestId('pane-apps')).not.toBeInTheDocument();
  });

  it('无任何可见 TAB：ForbiddenState 兜底而非白屏', () => {
    mockMeValue = { ...mockAdmin, permissions: [], scopes: [] };
    renderAt('/uid/settings', <SettingsPage />, '/uid/settings');

    expect(
      screen.getByText('portal.groupPage.noGroupPermission'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('portal-group-tabs-settings'),
    ).not.toBeInTheDocument();
  });

  it('←/→ 键盘在可见 TAB 间循环（CR-9 同款）', () => {
    renderAt('/uid/settings', <SettingsPage />, '/uid/settings');

    fireEvent.keyDown(screen.getByTestId('portal-group-tabs-settings'), {
      key: 'ArrowRight',
    });
    expect(screen.getByTestId('pane-dicts')).toBeInTheDocument();
  });
});

describe('机构与人员分组页（门户 D5 后续）', () => {
  it('管理员默认 TAB=角色与授权，四个 TAB 齐', () => {
    renderAt('/uid/org', <OrgPeoplePage />, '/uid/org');

    for (const key of ['roles', 'units', 'persons', 'classes']) {
      expect(screen.getByTestId(tabId('org', key))).toBeInTheDocument();
    }
    expect(screen.getByTestId('pane-roles')).toBeInTheDocument();
  });

  it('无校级范围用户：角色 TAB 隐藏，默认组织架构', () => {
    mockMeValue = { ...mockAdmin, permissions: ['unit:read'], scopes: [] };
    renderAt('/uid/org?tab=roles', <OrgPeoplePage />, '/uid/org');

    expect(screen.queryByTestId(tabId('org', 'roles'))).not.toBeInTheDocument();
    expect(screen.getByTestId('pane-units')).toBeInTheDocument();
  });
});

describe('运行维护分组页（门户 D5 后续；导入导出并入 + 运维 TAB orgScope 门控）', () => {
  it('深链驼峰 key ?tab=auditLogs 直达审计日志', () => {
    renderAt('/uid/ops?tab=auditLogs', <OperationsPage />, '/uid/ops');

    expect(screen.getByTestId('pane-auditLogs')).toBeInTheDocument();
  });

  it('管理员四个 TAB 齐（同步/对账/审计/导入导出）；默认 TAB=同步任务', () => {
    renderAt('/uid/ops', <OperationsPage />, '/uid/ops');
    for (const key of ['jobs', 'reconcile', 'auditLogs', 'imports']) {
      expect(screen.getByTestId(tabId('ops', key))).toBeInTheDocument();
    }
    expect(screen.getByTestId('pane-jobs')).toBeInTheDocument();
    expect(screen.queryByTestId('pane-imports')).not.toBeInTheDocument();
  });

  it('缺 sync:write 的校级用户默认对账看板', () => {
    mockMeValue = { ...mockAdmin, permissions: ['reconcile:read'] };
    renderAt('/uid/ops', <OperationsPage />, '/uid/ops');
    expect(screen.getByTestId('pane-reconcile')).toBeInTheDocument();
    expect(screen.queryByTestId(tabId('ops', 'jobs'))).not.toBeInTheDocument();
    expect(
      screen.queryByTestId(tabId('ops', 'auditLogs')),
    ).not.toBeInTheDocument();
  });

  it('有运维权限点但无校级范围：同步/对账/审计 TAB 全隐藏并兜底 ForbiddenState（后端 handler 强制 Scope.All）', () => {
    mockMeValue = {
      ...mockAdmin,
      permissions: ['sync:write', 'reconcile:read', 'audit:read'],
      scopes: [],
    };
    renderAt('/uid/ops?tab=jobs', <OperationsPage />, '/uid/ops');

    for (const key of ['jobs', 'reconcile', 'auditLogs']) {
      expect(screen.queryByTestId(tabId('ops', key))).not.toBeInTheDocument();
    }
    expect(
      screen.getByText('portal.groupPage.noGroupPermission'),
    ).toBeInTheDocument();
  });

  it('仅 system:import 的部门范围用户：导入导出为唯一可见 TAB 且为默认；深链 jobs 回落', () => {
    mockMeValue = { ...mockAdmin, permissions: ['system:import'], scopes: [] };
    const { unmount } = renderAt('/uid/ops', <OperationsPage />, '/uid/ops');
    expect(screen.getByTestId(tabId('ops', 'imports'))).toBeInTheDocument();
    expect(screen.getByTestId('pane-imports')).toBeInTheDocument();
    unmount();

    renderAt('/uid/ops?tab=jobs', <OperationsPage />, '/uid/ops');
    expect(screen.getByTestId('pane-imports')).toBeInTheDocument();
    expect(screen.queryByTestId(tabId('ops', 'jobs'))).not.toBeInTheDocument();
  });
});

describe('U18-b kb-app 运维 TAB 权限点门控', () => {
  it('持 app/kb-app:ops-read 或 platform-admin 可见；无该权限点不可见（深链回落）', () => {
    mockMeValue = {
      ...mockAdmin,
      permissions: ['app/kb-app:ops-read'],
      scopes: [],
    };
    const { unmount } = renderAt(
      '/uid/ops?tab=kbApp',
      <OperationsPage />,
      '/uid/ops',
    );
    expect(screen.getByTestId(tabId('ops', 'kbApp'))).toBeInTheDocument();
    expect(screen.getByTestId('pane-kbApp')).toBeInTheDocument();
    unmount();

    mockMeValue = {
      ...mockAdmin,
      permissions: ['app/kb-app:platform-admin'],
      scopes: [],
    };
    const second = renderAt(
      '/uid/ops?tab=kbApp',
      <OperationsPage />,
      '/uid/ops',
    );
    expect(screen.getByTestId('pane-kbApp')).toBeInTheDocument();
    second.unmount();

    // 其它管理权限点不等于 kb-app 运维权限：TAB 不可见，深链回落默认 TAB。
    mockMeValue = {
      ...mockAdmin,
      permissions: ['role:admin', 'sync:write'],
      scopes: [{ name: '校级', all: true }],
    };
    renderAt('/uid/ops?tab=kbApp', <OperationsPage />, '/uid/ops');
    expect(screen.queryByTestId(tabId('ops', 'kbApp'))).not.toBeInTheDocument();
  });
});
