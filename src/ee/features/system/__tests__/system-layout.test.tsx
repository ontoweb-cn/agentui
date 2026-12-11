// 「系统」两栏壳：/system 列出三个专区，进入专区后只显示该专区菜单。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockModelsAvailability = jest.fn();
jest.mock('@/ee/features/models/availability', () => ({
  useModelsAvailability: () => mockModelsAvailability(),
}));

import { Routes as AppRoutes } from '@/constants/routes';

import { SystemLayout } from '../system-layout';

function renderLayout(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={AppRoutes.System} element={<SystemLayout />}>
          <Route index element={<div>system landing</div>} />
          <Route path="apps" element={<div>apps content</div>} />
          <Route path="services" element={<div>services content</div>} />
          <Route path="cluster" element={<div>cluster content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('SystemLayout', () => {
  beforeEach(() => {
    mockModelsAvailability.mockReturnValue({
      available: false,
      isLoading: false,
    });
  });

  it('/system 首页列出专区入口，不渲染子菜单', () => {
    renderLayout(AppRoutes.System);

    expect(screen.getByText('system landing')).toBeInTheDocument();
    expect(screen.getByTestId('system-zone-cluster')).toBeInTheDocument();
    expect(screen.getByTestId('system-zone-apps')).toBeInTheDocument();
    expect(screen.queryByTestId('system-zone-models')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('applications-tab-apps'),
    ).not.toBeInTheDocument();
  });

  it('模型可用时首页与切换列表出现模型专区', () => {
    mockModelsAvailability.mockReturnValue({
      available: true,
      isLoading: false,
    });
    renderLayout(AppRoutes.System);

    const models = screen.getByTestId('system-zone-models');
    expect(models).toHaveAttribute('aria-label', 'applications.zones.models');
  });

  it('应用专区只显示应用/系统服务，且系统服务排在应用之前', () => {
    mockModelsAvailability.mockReturnValue({
      available: true,
      isLoading: false,
    });
    renderLayout(AppRoutes.SystemApps);

    expect(screen.getByText('apps content')).toBeInTheDocument();
    const services = screen.getByTestId('applications-tab-services');
    const apps = screen.getByTestId('applications-tab-apps');
    expect(
      services.compareDocumentPosition(apps) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(apps).toHaveAttribute('aria-current', 'page');
    expect(services).not.toHaveAttribute('aria-current');
    // 其他专区只保留切换入口
    expect(screen.getByTestId('system-zone-cluster')).toBeInTheDocument();
    expect(screen.getByTestId('system-zone-models')).toBeInTheDocument();
    expect(
      screen.queryByTestId('system-submenu-cluster'),
    ).not.toBeInTheDocument();
  });

  it('系统服务页高亮「系统服务」', () => {
    renderLayout(AppRoutes.SystemServices);

    expect(screen.getByText('services content')).toBeInTheDocument();
    expect(screen.getByTestId('applications-tab-services')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByTestId('applications-tab-apps')).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('集群专区显示占位子菜单并高亮', () => {
    renderLayout(AppRoutes.SystemCluster);

    expect(screen.getByText('cluster content')).toBeInTheDocument();
    expect(screen.getByTestId('system-submenu-cluster')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.queryByTestId('applications-tab-apps'),
    ).not.toBeInTheDocument();
  });
});
