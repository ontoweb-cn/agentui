/**
 * 仅本人负责的写权限（uid-app-perm-tier 功能② + 评审 R-05/R-10）门户回归：
 * 只持 project:write:own 的教师——建邀请时邀请人固定为本人（下拉禁用、提交即本人），
 * 邀请对象下拉只列本人负责的进行中项目，无 unit:read/person:read 时不发对应请求。
 */

import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  MemoryRouter,
  Outlet,
  Route,
  Routes as RouterRoutes,
} from 'react-router';

import type { Me } from '@/services/uid/api';
import ProjectsPage from '../projects';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

// 与 role-editor-stale.test 同款：替身 t 必须是稳定引用（页面 load 依赖 t 的场景会无限重跑）。
const mockT = (key: string) => key;

const ME: Me = {
  person: { id: 2, name: '王老师', person_no: '2002' },
  org_code: 'wust',
  permissions: ['project:write:own'],
  scopes: [{ name: '全校', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

const MY_PROJECT = {
  id: 7,
  org_code: 'wust',
  project_code: 'CS2026',
  name: '本人的项目',
  category_code: 'RESEARCH',
  owner_person_id: 2,
  status: 'active',
};

/** jsdom 没有全局 Response：按 uid 客户端实际用到的字段拼最小响应（projects-gate.test 同款）。 */
function respond(body: unknown, status = 200): Response {
  const text = JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: '',
    headers: { get: () => null },
    text: () => Promise.resolve(text),
  } as unknown as Response;
}

const fetchMock = jest.fn<
  Promise<Response>,
  [RequestInfo | URL | undefined, RequestInit?]
>();

beforeEach(() => {
  fetchMock.mockReset();
  const bodies: string[] = [];
  (fetchMock as unknown as { bodies: string[] }).bodies = bodies;
  fetchMock.mockImplementation((input, init) => {
    const url = String(input);
    if (url.includes('/me/memberships')) return Promise.resolve(respond([]));
    if (url.includes('/invitations')) {
      if ((init?.method ?? 'GET') === 'POST') {
        bodies.push(String(init?.body ?? ''));
        return Promise.resolve(respond({ status: 'open', token: 'tk' }));
      }
      return Promise.resolve(respond([]));
    }
    if (/\?page=1&page_size=20/.test(url)) {
      return Promise.resolve(respond([MY_PROJECT]));
    }
    return Promise.resolve(respond([]));
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

function Layout() {
  return <Outlet context={ME} />;
}

async function openInviteDialog() {
  render(
    <MemoryRouter initialEntries={['/dev/projects']}>
      <RouterRoutes>
        <Route element={<Layout />}>
          <Route path="/dev/projects" element={<ProjectsPage />} />
        </Route>
      </RouterRoutes>
    </MemoryRouter>,
  );
  const user = userEvent.setup();
  // 列表单元格与「按项目筛选」下拉的 option 同名：限定 td 定位。
  await screen.findByText('本人的项目', { selector: 'td' });
  await user.click(
    await screen.findByRole('button', {
      name: 'portal.projects.newInvitation',
    }),
  );
  return { user, dialog: await screen.findByRole('dialog') };
}

describe('仅本人持有者：新建邀请', () => {
  it('邀请人下拉固定本人且禁用，表单给出仅本人说明', async () => {
    const { dialog } = await openInviteDialog();
    const selfNote = within(dialog).getByText(
      'portal.projects.selfOnlyInviterNote',
    );
    expect(selfNote).toBeInTheDocument();
    // 禁用的邀请人下拉是唯一值为「2」（本人 id）的下拉。
    const selects = within(dialog).getAllByRole(
      'combobox',
    ) as HTMLSelectElement[];
    const inviter = selects.find((select) => select.value === '2');
    expect(inviter).toBeDefined();
    expect(inviter).toBeDisabled();
  });

  it('提交的 inviter_person_id 即本人 id，不依赖下拉取值', async () => {
    const { user, dialog } = await openInviteDialog();
    await user.click(
      within(dialog).getByRole('button', {
        name: 'portal.projects.createInvitation',
      }),
    );
    await waitFor(() => {
      const posts = (fetchMock as unknown as { bodies: string[] }).bodies;
      expect(posts).toHaveLength(1);
      const body = JSON.parse(posts[0]) as Record<string, unknown>;
      expect(body.project_id).toBe(7);
      expect(body.inviter_person_id).toBe(2);
    });
  });
});
