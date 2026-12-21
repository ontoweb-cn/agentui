/**
 * 门户人员详情「管理员重置成员密码」（F-UPR-01）组件测试。
 *
 * 覆盖：动作按钮门控三分支（有权限 active 显示 / 无权限隐藏 / 本人隐藏）、
 * 确认后 API 调用与结果双态（notify=done 邮箱态 / notify!=done 一次性密码态）、
 * force_change_pending 错误保持可重试态。
 * useMe/react-i18next/@services/uid/api 打桩（同 my-workspace.test 形态）；
 * uid 后端链路（ResetPersonPassword/邮件/审计）不在本测试范围。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockMe = {
  person: { id: 1, name: '张三' },
  org_code: 'wust',
  permissions: ['person:read', 'person:password:reset'],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

const mockPerson = {
  id: 2,
  name: '李四',
  person_no: '1303027',
  person_type: 'staff',
  status: 'active',
  email: '1303027@wust.edu.cn',
  org_code: 'wust',
  etag: 'w/1',
};

const mockReset = jest.fn();

jest.mock('../hooks', () => ({
  useMe: () => mockMeValue,
}));

let mockMeValue = {
  ...mockMe,
};

jest.mock('@/services/uid/api', () => ({
  api: {
    person: async () => ({
      data: mockPersonValue,
      total: null,
      status: 200,
      etag: 'w/1',
    }),
    personHistory: async () => ({
      data: [],
      total: null,
      status: 200,
      etag: null,
    }),
    personRelations: async () => ({
      data: [],
      total: null,
      status: 200,
      etag: null,
    }),
    roleAssignments: async () => ({
      data: [],
      total: null,
      status: 200,
      etag: null,
    }),
    roles: async () => ({ data: [], total: null, status: 200, etag: null }),
    units: async () => ({ data: [], total: null, status: 200, etag: null }),
    resetPersonPassword: (...args: unknown[]) => mockReset(...args),
  },
  errorMessage: (err: Error) => err.message,
  isApiError: (err: unknown) =>
    Boolean(err) &&
    typeof err === 'object' &&
    (err as { code?: string }).code !== undefined,
  UNAUTHORIZED_EVENT: 'uid:unauthorized',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// ApiError 桩（同 services/uid/shared/contract 形态）
class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

// isApiError 的真实判定走 instanceof，桩环境用 code 探测代替——
// person-detail 的错误分支按 (isApiError && code==='force_change_pending') 走，
// 这里让 mock 的 isApiError 放行带 code 的错误。
void ApiError;

import PersonDetailPage from '../person-detail';

let mockPersonValue = { ...mockPerson };

function renderAt(id: number) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/uid/persons/${id}`]}>
        <Routes>
          <Route path="/uid/persons/:id" element={<PersonDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function openResetDialog() {
  await waitFor(() =>
    expect(screen.getByText('portal.personDetail.reset.action')).toBeTruthy(),
  );
  fireEvent.click(screen.getByText('portal.personDetail.reset.action'));
  await waitFor(() =>
    expect(
      screen.getByText('portal.personDetail.reset.confirmWarning', {
        exact: false,
      }),
    ).toBeTruthy(),
  );
}

describe('门户人员详情·管理员重置密码（F-UPR-01）', () => {
  beforeEach(() => {
    mockReset.mockReset();
    mockMeValue = { ...mockMe };
    mockPersonValue = { ...mockPerson };
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('TC-1-1 有权限+active：动作区显示重置按钮', async () => {
    renderAt(2);
    await waitFor(() =>
      expect(screen.getByText('portal.personDetail.reset.action')).toBeTruthy(),
    );
  });

  it('TC-1-2 无权限：按钮隐藏', async () => {
    mockMeValue = {
      ...mockMe,
      permissions: mockMe.permissions.filter(
        (p) => p !== 'person:password:reset',
      ),
    };
    renderAt(2);
    await waitFor(() =>
      expect(screen.queryByText('portal.personDetail.reset.action')).toBeNull(),
    );
  });

  it('TC-1-3 本人：按钮隐藏（S3 自重置拒绝的前端门）', async () => {
    mockPersonValue = { ...mockPerson, id: 1 };
    renderAt(1);
    await waitFor(() =>
      expect(screen.queryByText('portal.personDetail.reset.action')).toBeNull(),
    );
  });

  it('TC-2-1 确认重置：调用 API 且 notify=done 显示邮箱态（不含一次性密码）', async () => {
    mockReset.mockResolvedValue({
      data: {
        reset: true,
        notify: 'done',
        email_masked: '13***@wust.edu.cn',
      },
      total: null,
      status: 200,
      etag: null,
    });
    renderAt(2);
    await openResetDialog();
    fireEvent.click(screen.getByText('portal.personDetail.reset.confirm'));
    await waitFor(() => expect(mockReset).toHaveBeenCalledWith(2));
    await waitFor(() =>
      expect(
        screen.getByText('portal.personDetail.reset.mailDone', {
          exact: false,
        }),
      ).toBeTruthy(),
    );
    expect(
      screen.queryByText('portal.personDetail.reset.oneTimeWarning'),
    ).toBeNull();
  });

  it('TC-2-2 notify!=done：一次性密码单次展示+警示', async () => {
    mockReset.mockResolvedValue({
      data: {
        reset: true,
        notify: 'skipped',
        notify_detail: 'smtp unset',
        password: 'OneTime-Passw0rd',
      },
      total: null,
      status: 200,
      etag: null,
    });
    renderAt(2);
    await openResetDialog();
    fireEvent.click(screen.getByText('portal.personDetail.reset.confirm'));
    await waitFor(() =>
      expect(screen.getByText('OneTime-Passw0rd')).toBeTruthy(),
    );
    expect(
      screen.getByText('portal.personDetail.reset.oneTimeWarning'),
    ).toBeTruthy();
    expect(
      screen.getByText('portal.personDetail.reset.mailSkipped', {
        exact: false,
      }),
    ).toBeTruthy();
  });

  it('TC-2-3 force_change_pending：专属提示且对话框保持可重试态', async () => {
    mockReset.mockRejectedValue(
      new (class extends Error {
        status = 502;
        code = 'force_change_pending';
      })('password committed but force-change flag not applied'),
    );
    renderAt(2);
    await openResetDialog();
    fireEvent.click(screen.getByText('portal.personDetail.reset.confirm'));
    await waitFor(() =>
      expect(
        screen.getByText('portal.personDetail.reset.forceChangePending'),
      ).toBeTruthy(),
    );
    // 可重试态：确认按钮仍在（结果态未出现）
    expect(screen.getByText('portal.personDetail.reset.confirm')).toBeTruthy();
    expect(mockReset).toHaveBeenCalledTimes(1);
  });
});
