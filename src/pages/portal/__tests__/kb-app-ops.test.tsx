/**
 * 门户 kbApp 运维页（U18-b / QA-P4-01）：权限门控 + 非企业版过滤 monitoring 入口。
 */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

let mockMeValue = {
  person: { id: 1, name: '张三' },
  org_code: 'wust',
  permissions: ['app/kb-app:ops-read'],
  scopes: [],
  pii: { read: false, write: false },
  bound: true,
};

jest.mock('../hooks', () => ({
  useMe: () => mockMeValue,
}));

const mockT = (key: string) => key;
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

import KbAppOpsPage from '../kb-app-ops';

describe('kb-app-ops 页面（QA-P4-01）', () => {
  it('ops-read：显示入口与只读提示；非企业版不显示 monitoring 死链', () => {
    render(
      <MemoryRouter>
        <KbAppOpsPage />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('kb-app-ops-readonly')).toBeInTheDocument();
    expect(screen.getByTestId('kb-app-ops-entry-services')).toBeInTheDocument();
    expect(
      screen.queryByTestId('kb-app-ops-entry-monitoring'),
    ).not.toBeInTheDocument();
  });

  it('无 kb-app 权限点：渲染 ForbiddenState', () => {
    mockMeValue = { ...mockMeValue, permissions: ['role:admin'] };
    render(
      <MemoryRouter>
        <KbAppOpsPage />
      </MemoryRouter>,
    );
    expect(
      screen.getByText('portal.kbAppOps.forbiddenDetail'),
    ).toBeInTheDocument();
  });
});
