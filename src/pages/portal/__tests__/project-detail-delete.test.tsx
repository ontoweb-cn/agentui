/**
 * 项目详情 P2-1 阶段4 删除入口测试：
 * 仅 closed 项目且可管理时显示删除按钮，二次确认需精确输入项目编码，
 * 成功后返回项目列表，失败保留弹窗并展示错误。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockMe = {
  person: { id: 1, name: '张三' },
  org_code: 'wust',
  permissions: ['project:read', 'project:write'],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

let mockMeValue: typeof mockMe = { ...mockMe };

let mockProject = {
  id: 10,
  project_code: 'P10',
  name: '已关闭测试项目',
  category_code: 'RESEARCH',
  owner_person_id: 1,
  status: 'closed',
  idp_projection: true,
};

const mockDelete = jest.fn(async (..._args: unknown[]) => ({
  data: {
    project_id: 10,
    project_code: 'P10',
    uid_project_code: 'P10',
    deleted: true,
    outbox_enqueued: 1,
  },
  total: null,
  status: 200,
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
    persons: async () => ({ data: [], total: null, status: 200, etag: null }),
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
    deleteProject: (...args: unknown[]) => mockDelete(...args),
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
          <Route path="/dev/projects" element={<div>项目列表页</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockMeValue = { ...mockMe };
  mockProject = {
    id: 10,
    project_code: 'P10',
    name: '已关闭测试项目',
    category_code: 'RESEARCH',
    owner_person_id: 1,
    status: 'closed',
    idp_projection: true,
  };
  mockDelete.mockClear();
  mockDelete.mockImplementation(async () => ({
    data: {
      project_id: 10,
      project_code: 'P10',
      uid_project_code: 'P10',
      deleted: true,
      outbox_enqueued: 1,
    },
    total: null,
    status: 200,
    etag: null,
  }));
});

describe('project-detail 删除入口（P2-1 阶段4）', () => {
  it('closed 项目可管理时显示删除按钮，精确输入编码后调用 deleteProject 并返回列表', async () => {
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.deleteProject',
      }),
    );
    const confirmButton = screen.getByRole('button', {
      name: 'portal.projectDetail.deleteProjectConfirm',
    }) as HTMLButtonElement;
    expect(confirmButton.disabled).toBe(true);

    const input = screen.getByPlaceholderText('P10');
    fireEvent.change(input, { target: { value: 'p10' } });
    expect(confirmButton.disabled).toBe(true);

    fireEvent.change(input, { target: { value: 'P10' } });
    expect(confirmButton.disabled).toBe(false);

    fireEvent.click(confirmButton);
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(10));
    expect(await screen.findByText('项目列表页')).toBeInTheDocument();
  });

  it('删除失败时保留弹窗并展示错误信息', async () => {
    mockDelete.mockRejectedValue(new Error('仍有 Notebook 引用'));
    renderPage();
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.projectDetail.deleteProject',
      }),
    );
    fireEvent.change(screen.getByPlaceholderText('P10'), {
      target: { value: 'P10' },
    });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'portal.projectDetail.deleteProjectConfirm',
      }),
    );
    expect(await screen.findByText('仍有 Notebook 引用')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'portal.projectDetail.deleteProjectConfirm',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('项目列表页')).not.toBeInTheDocument();
  });

  it('active 项目不显示删除按钮', async () => {
    mockProject = { ...mockProject, status: 'active' };
    renderPage();
    await screen.findByRole('button', {
      name: 'portal.projectDetail.closeProject',
    });
    expect(
      screen.queryByRole('button', {
        name: 'portal.projectDetail.deleteProject',
      }),
    ).not.toBeInTheDocument();
  });

  it('非负责人且无 project:write 时不显示删除按钮', async () => {
    mockMeValue = {
      ...mockMe,
      person: { id: 2, name: '李四' },
      permissions: ['project:read'],
    };
    renderPage();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', {
          name: 'portal.projectDetail.deleteProject',
        }),
      ).not.toBeInTheDocument(),
    );
  });
});
