// 「系统服务 / 应用」左侧二级菜单布局测试。

import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

import ApplicationsLayout from '../pages/applications-layout';

function renderLayout(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/applications" element={<ApplicationsLayout />}>
          <Route index element={<div>apps content</div>} />
          <Route path="services" element={<div>services content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('ApplicationsLayout', () => {
  it('左侧菜单把「系统服务」排在「应用」之前', () => {
    renderLayout('/applications');

    const services = screen.getByTestId('applications-tab-services');
    const apps = screen.getByTestId('applications-tab-apps');
    expect(
      services.compareDocumentPosition(apps) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('renders the apps list tab as active on the index route', () => {
    renderLayout('/applications');

    expect(screen.getByTestId('applications-layout')).toBeInTheDocument();
    expect(screen.getByText('apps content')).toBeInTheDocument();
    expect(
      screen.getByTestId('applications-tab-apps'),
    ).toHaveAttribute('aria-current', 'page');
    expect(
      screen.getByTestId('applications-tab-services'),
    ).not.toHaveAttribute('aria-current');
  });

  it('renders the system services tab on the services route', () => {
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
