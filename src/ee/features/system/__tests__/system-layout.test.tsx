// 「系统」两栏壳：应用域常驻、模型域按统一门控追加。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockFeatures = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

const mockAvailability = jest.fn();
jest.mock('@/hooks/use-service-health', () => ({
  useServiceAvailability: () => mockAvailability(),
}));

jest.mock('@/features/_registry', () => ({
  enabledModules: [{ name: 'models' }],
}));

import { SystemLayout } from '../system-layout';

function renderLayout(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/applications" element={<SystemLayout />}>
          <Route index element={<div>apps content</div>} />
          <Route path="services" element={<div>services content</div>} />
        </Route>
        <Route path="/models" element={<SystemLayout />}>
          <Route path="overview" element={<div>overview content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('SystemLayout', () => {
  beforeEach(() => {
    mockFeatures.mockReturnValue({
      features: { aistack: false, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: undefined,
      isLoading: false,
      isAvailable: false,
      refetch: jest.fn(),
    });
  });

  it('模型能力关闭时只渲染应用域，且系统服务排在应用之前', () => {
    renderLayout('/applications');

    const services = screen.getByTestId('applications-tab-services');
    const apps = screen.getByTestId('applications-tab-apps');
    expect(
      services.compareDocumentPosition(apps) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.queryByTestId('models-nav-overview'),
    ).not.toBeInTheDocument();
  });

  it('能力开启但服务健康不可用时同样不渲染模型菜单', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: { name: 'aistack', status: 'unhealthy' },
      isLoading: false,
      isAvailable: false,
      refetch: jest.fn(),
    });

    renderLayout('/applications');

    expect(
      screen.queryByTestId('models-nav-overview'),
    ).not.toBeInTheDocument();
  });

  it('能力与健康均可用时，模型域也不再出现在系统侧栏', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: { name: 'aistack', status: 'healthy' },
      isLoading: false,
      isAvailable: true,
      refetch: jest.fn(),
    });

    renderLayout('/applications');

    // 模型域自 v0.9 起由 models/center/layout 独立承载，不再共用系统侧栏
    expect(
      screen.queryByTestId('models-nav-overview'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('models-nav-public-keys'),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('applications-tab-apps')).toBeInTheDocument();
  });

  it('应用索引页高亮「应用」', () => {
    renderLayout('/applications');

    expect(screen.getByTestId('system-layout')).toBeInTheDocument();
    expect(screen.getByText('apps content')).toBeInTheDocument();
    expect(
      screen.getByTestId('applications-tab-apps'),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByTestId('applications-tab-services'),
    ).not.toHaveAttribute('aria-current');
  });

  it('系统服务页高亮「系统服务」', () => {
    renderLayout('/applications/services');

    expect(screen.getByText('services content')).toBeInTheDocument();
    expect(
      screen.getByTestId('applications-tab-services'),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByTestId('applications-tab-apps'),
    ).not.toHaveAttribute('aria-current');
  });

  it('系统布局不再挂载 /models 路由树', () => {
    renderLayout('/applications');

    expect(screen.queryByText('overview content')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('models-nav-overview'),
    ).not.toBeInTheDocument();
  });
});
