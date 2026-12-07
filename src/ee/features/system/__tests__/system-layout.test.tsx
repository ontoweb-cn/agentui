// 「系统」两栏壳：应用域常驻、模型域按 features.aistack 门控。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockIsFeatureEnabled = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useIsFeatureEnabled: (feature: string) => mockIsFeatureEnabled(feature),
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
      </Routes>
    </MemoryRouter>,
  );
}

describe('SystemLayout', () => {
  beforeEach(() => {
    mockIsFeatureEnabled.mockReturnValue(false);
  });

  it('aistack 关闭时只渲染应用域，且系统服务排在应用之前', () => {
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

  it('aistack 开启时追加模型域子菜单', () => {
    mockIsFeatureEnabled.mockReturnValue(true);
    renderLayout('/applications');

    expect(screen.getByTestId('models-nav-overview')).toBeInTheDocument();
    expect(screen.getByTestId('models-nav-public-keys')).toBeInTheDocument();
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
});
