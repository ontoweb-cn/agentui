/**
 * 项目详情 U20 操作组件测试（评审 QA-P4-08 补齐）：
 * 关闭项目 / 转移负责人 / 加入·移出黑名单 的按钮、弹窗提交与 API 调用。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockMe = {
  person: { id: 1, name: '张三' },
  org_code: 'wust',
  permissions: [
    'project:read',
    'project:write',
    'project:transfer_owner',
    'person:read',
  ],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

let mockMeValue: typeof mockMe = { ...mockMe };

const mockProject = {
  id: 10,
  project_code: 'P10',
  name: '测试项目',
  category_code: 'RESEARCH',
  owner_person_id: 1,
  status: 'active',
  idp_projection: true,
};

const mockPersons = [
  {
    id: 2,
    person_no: '1303027',
    name: '李四',
    person_type: 'staff',
    status: 'active',
  },
  {
    id: 3,
    person_no: '1303028',
    name: '王五',
    person_type: 'staff',
    status: 'active',
  },
];

const mockClose = jest.fn(async (..._args: unknown[]) => ({
  data: null,
  total: null,
  status: 204,
  etag: null,
}));
const mockTransfer = jest.fn(async (..._args: unknown[]) => ({
  data: null,
  total: null,
  status: 204,
  etag: null,
}));
const mockAddBlacklist = jest.fn(async (..._args: unknown[]) => ({
  data: null,
  total: null,
  status: 204,
  etag: null,
}));
const mockRemoveBlacklist = jest.fn(async (..._args: unknown[]) => ({
  data: null,
  total: null,
  status: 204,
  etag: null,
}));

jest.mock('../hooks', () => ({
  useMe: () => mockMeValue,
}));

const mockT = (key: string) => key;
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

jest.mock('@/services/uid/api', () => ({
  api: {
    project: async () => ({
      data: mockProject,
      total: null,
      status: 200,
      etag: null,
    }),
    projectMembers: async () => ({
      data: [],
      total: null,
      status: 200,
      etag: null,
    }),
    persons: async () => ({
      data: mockPersons,
      total: null,
      status: 200,
      etag: null,
    }),
    apps: async () => ({ data: [], total: null, status: 200, etag: null }),
    appProjectLinks: async () => ({
      data: [],
      total: null,
      status: 200,
      etag: null,
    }),
    appPermissions: async () => ({
      data: [],
      total: null,
      status: 200,
      etag: null,
    }),
    appGrants: async () => ({ data: [], total: null, status: 200, etag: null }),
    closeProject: (...args: unknown[]) => mockClose(...args),
    transferProjectOwner: (...args: unknown[]) => mockTransfer(...args),
    addProjectBlacklist: (...args: unknown[]) => mockAddBlacklist(...args),
    removeProjectBlacklist: (...args: unknown[]) =>
      mockRemoveBlacklist(...args),
  },
  errorMessage: (err: Error) => err.message,
  isApiError: () => false,
  UNAUTHORIZED_EVENT: 'uid:unauthorized',
}));

import ProjectDetailPage from '../project-detail';

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dev/projects/10']}>
        <Routes>
          <Route path="/dev/projects/:id" element={<ProjectDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockMeValue = { ...mockMe };
  mockClose.mockClear();
  mockTransfer.mockClear();
  mockAddBlacklist.mockClear();
  mockRemoveBlacklist.mockClear();
});

describe('project-detail U20 操作（关闭 / 转移负责人 / 黑名单）', () => {
  it('关闭项目：确认弹窗后调用 closeProject', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.closeProject',
      }),
    );
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.closeProjectConfirm',
      }),
    );
    await waitFor(() => expect(mockClose).toHaveBeenCalledWith(10));
  });

  it('转移负责人：选择人员并提交调用 transferProjectOwner', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.transferOwner',
      }),
    );
    const select = await screen.findByRole('combobox');
    fireEvent.change(select, { target: { value: '2' } });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'portal.projectDetail.transferOwnerConfirm',
      }),
    );
    await waitFor(() => expect(mockTransfer).toHaveBeenCalledWith(10, 2));
  });

  it('仅 project:transfer_owner（无 project:write）时也加载人员下拉（QA-P4-02）', async () => {
    mockMeValue = {
      ...mockMe,
      permissions: ['project:read', 'project:transfer_owner', 'person:read'],
    };
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.transferOwner',
      }),
    );
    const select = await screen.findByRole('combobox');
    const values = Array.from(select.querySelectorAll('option')).map(
      (option) => (option as HTMLOptionElement).value,
    );
    expect(values).toEqual(expect.arrayContaining(['2', '3']));
  });

  it('黑名单：加入调用 addProjectBlacklist，移出调用 removeProjectBlacklist', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.blacklistAdd',
      }),
    );
    const selects = await screen.findAllByRole('combobox');
    fireEvent.change(selects[selects.length - 1], { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'common.add' }));
    await waitFor(() =>
      expect(mockAddBlacklist).toHaveBeenCalledWith(10, {
        person_id: 3,
        reason: undefined,
      }),
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: 'portal.projectDetail.blacklistRemove',
      }),
    );
    const unselects = await screen.findAllByRole('combobox');
    fireEvent.change(unselects[unselects.length - 1], {
      target: { value: '2' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'portal.projectDetail.blacklistRemoveConfirm',
      }),
    );
    await waitFor(() =>
      expect(mockRemoveBlacklist).toHaveBeenCalledWith(10, 2),
    );
  });
});
