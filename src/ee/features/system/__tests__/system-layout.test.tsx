// 「系统」两栏壳：应用域常驻，模型入口按统一门控追加（跨布局直达 /models）。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockModelsAvailability = jest.fn();
jest.mock('@/ee/features/models/availability', () => ({
  useModelsAvailability: () => mockModelsAvailability(),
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
    mockModelsAvailability.mockReturnValue({
      available: false,
      isLoading: false,
    });
  });

  it('模型不可用时只渲染应用域，且系统服务排在应用之前', () => {
    renderLayout('/applications');

    const services = screen.getByTestId('applications-tab-services');
    const apps = screen.getByTestId('applications-tab-apps');
    expect(
      services.compareDocumentPosition(apps) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      screen.queryByTestId('applications-tab-models'),
    ).not.toBeInTheDocument();
  });

  it('模型可用时在应用之后追加「模型」入口，直达 /models', () => {
    mockModelsAvailability.mockReturnValue({
      available: true,
      isLoading: false,
    });
    renderLayout('/applications');

    const models = screen.getByTestId('applications-tab-models');
    expect(models).toBeInTheDocument();
    expect(models).toHaveAttribute('aria-label', 'header.models');
    expect(screen.getByTestId('applications-tab-apps')).toBeInTheDocument();
  });

  it('应用索引页高亮「应用」', () => {
    renderLayout('/applications');

    expect(screen.getByTestId('system-layout')).toBeInTheDocument();
    expect(screen.getByText('apps content')).toBeInTheDocument();
    expect(screen.getByTestId('applications-tab-apps')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByTestId('applications-tab-services'),
    ).not.toHaveAttribute('aria-current');
  });

  it('系统服务页高亮「系统服务」', () => {
    renderLayout('/applications/services');

    expect(screen.getByText('services content')).toBeInTheDocument();
    expect(screen.getByTestId('applications-tab-services')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByTestId('applications-tab-apps')).not.toHaveAttribute(
      'aria-current',
    );
  });
});
