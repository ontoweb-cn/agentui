/**
 * 门户人员详情 U20 新增操作组件测试（2027-01-01）。
 *
 * 覆盖：
 * - 状态变更按钮门控（person:write + active/suspended）与提交调用 setPersonStatus；
 * - 认领 IdP 按钮门控（role:admin + 校级 + pending_account + 未绑定 IdP）与提交；
 * - 外部身份绑定面板（role:admin + 校级）：列表按人员过滤、绑定/解绑调用。
 * useMe / react-i18next / @services/uid/api 打桩（同 person-detail-reset.test 形态）。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

let mockMeValue: Record<string, unknown> = {};
let mockPersonValue: Record<string, unknown> = {};

const mockSetPersonStatus = jest.fn(async (..._args: unknown[]) => ({
  data: null,
  total: null,
  status: 204,
  etag: null,
}));
const mockClaimIdp = jest.fn(async (..._args: unknown[]) => ({
  data: { matched_by: 'manual' },
  total: null,
  status: 200,
  etag: null,
}));
const mockBindExternal = jest.fn(async (..._args: unknown[]) => ({
  data: { id: 9 },
  total: null,
  status: 201,
  etag: null,
}));
const mockUnbindExternal = jest.fn(async (..._args: unknown[]) => ({
  data: null,
  total: null,
  status: 204,
  etag: null,
}));
const mockConfirm = jest.fn(async (..._args: unknown[]) => true);

jest.mock('../hooks', () => ({
  useMe: () => mockMeValue,
}));

jest.mock('@/components/ui/confirm-dialog', () => ({
  confirmDialog: (...args: unknown[]) => mockConfirm(...args),
}));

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
    externalIdentities: async () => ({
      data: [
        {
          id: 7,
          provider: 'intellect',
          external_id: 'ext-2',
          person_id: 2,
          status: 'active',
        },
        {
          id: 8,
          provider: 'intellect',
          external_id: 'ext-other',
          person_id: 99,
          status: 'active',
        },
      ],
      total: null,
      status: 200,
      etag: null,
    }),
    setPersonStatus: (...args: unknown[]) => mockSetPersonStatus(...args),
    claimPersonIDP: (...args: unknown[]) => mockClaimIdp(...args),
    bindExternalIdentity: (...args: unknown[]) => mockBindExternal(...args),
    unbindExternalIdentity: (...args: unknown[]) => mockUnbindExternal(...args),
  },
  errorMessage: (err: Error) => err.message,
  isApiError: () => false,
  UNAUTHORIZED_EVENT: 'uid:unauthorized',
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import PersonDetailPage from '../person-detail';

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

beforeEach(() => {
  mockSetPersonStatus.mockClear();
  mockClaimIdp.mockClear();
  mockBindExternal.mockClear();
  mockUnbindExternal.mockClear();
  mockConfirm.mockClear();
  mockMeValue = {
    person: { id: 1, name: '张三' },
    org_code: 'wust',
    permissions: ['person:read', 'person:write', 'role:admin'],
    scopes: [{ name: '校级', all: true }],
    pii: { read: false, write: false },
    bound: true,
  };
  mockPersonValue = {
    id: 2,
    name: '李四',
    person_no: '1303027',
    person_type: 'staff',
    status: 'active',
    email: '',
    org_code: 'wust',
  };
});

describe('person-detail U20 操作（状态 / claim-idp / 外部身份）', () => {
  it('状态变更：active + person:write 显示，提交调用 setPersonStatus(left)', async () => {
    renderAt(2);
    const action = await screen.findByRole('button', {
      name: 'portal.personDetail.status.action',
    });
    fireEvent.click(action);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'portal.personDetail.status.confirm',
      }),
    );
    await waitFor(() =>
      expect(mockSetPersonStatus).toHaveBeenCalledWith(2, { status: 'left' }),
    );
  });

  it('状态变更：无 person:write 时不显示按钮', async () => {
    mockMeValue = { ...mockMeValue, permissions: ['person:read'] };
    renderAt(2);
    await screen.findByText('portal.personDetail.sections.basic');
    expect(
      screen.queryByRole('button', {
        name: 'portal.personDetail.status.action',
      }),
    ).not.toBeInTheDocument();
  });

  it('claim-idp：pending_account + role:admin + 校级 显示，提交调用 claimPersonIDP', async () => {
    mockPersonValue = {
      ...mockPersonValue,
      status: 'pending_account',
      idp_user_uuid: '',
    };
    renderAt(2);
    const action = await screen.findByRole('button', {
      name: 'portal.personDetail.claimIdp.action',
    });
    fireEvent.click(action);
    const input = await screen.findByPlaceholderText('intellect');
    fireEvent.change(input, { target: { value: 'wust-idp' } });
    fireEvent.click(
      screen.getByRole('button', {
        name: 'portal.personDetail.claimIdp.confirm',
      }),
    );
    await waitFor(() =>
      expect(mockClaimIdp).toHaveBeenCalledWith(2, {
        idp_name: 'wust-idp',
        write_cas: false,
        confirm_merge: false,
      }),
    );
  });

  it('claim-idp：已绑定 IdP（idp_user_uuid 非空）不显示按钮', async () => {
    mockPersonValue = {
      ...mockPersonValue,
      status: 'pending_account',
      idp_user_uuid: 'u-1',
    };
    renderAt(2);
    await screen.findByText('portal.personDetail.sections.basic');
    expect(
      screen.queryByRole('button', {
        name: 'portal.personDetail.claimIdp.action',
      }),
    ).not.toBeInTheDocument();
  });

  it('外部身份：列表按 person_id 过滤；解绑走确认并调用 unbindExternalIdentity', async () => {
    renderAt(2);
    expect(
      await screen.findByText('portal.personDetail.externalIdentity.title'),
    ).toBeInTheDocument();
    // 只展示当前人员（ext-2），其它人员的绑定（ext-other）被过滤。
    expect(screen.getByText('ext-2')).toBeInTheDocument();
    expect(screen.queryByText('ext-other')).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', {
        name: 'portal.personDetail.externalIdentity.unbind',
      }),
    );
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockUnbindExternal).toHaveBeenCalledWith(7));
  });

  it('外部身份：绑定弹窗提交调用 bindExternalIdentity', async () => {
    renderAt(2);
    await screen.findByText('portal.personDetail.externalIdentity.title');
    fireEvent.click(
      screen.getAllByRole('button', {
        name: 'portal.personDetail.externalIdentity.bind',
      })[0],
    );
    const inputs = await screen.findAllByRole('textbox');
    // 弹窗第二个输入框为外部身份 ID（第一个是 provider，预填 intellect）。
    fireEvent.change(inputs[inputs.length - 1], {
      target: { value: 'ext-new' },
    });
    const bindButtons = screen.getAllByRole('button', {
      name: 'portal.personDetail.externalIdentity.bind',
    });
    fireEvent.click(bindButtons[bindButtons.length - 1]);
    await waitFor(() =>
      expect(mockBindExternal).toHaveBeenCalledWith({
        person_id: 2,
        provider: 'intellect',
        external_id: 'ext-new',
      }),
    );
  });
});
