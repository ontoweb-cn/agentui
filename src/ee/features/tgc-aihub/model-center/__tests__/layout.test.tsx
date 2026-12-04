import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockUseFeatureFlags = jest.fn();
const mockHubLayout = jest.fn();

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('@/layouts/components/hub-layout', () => ({
  HubLayout: ({
    children,
    contentClassName,
  }: {
    children: React.ReactNode;
    contentClassName?: string;
  }) => {
    mockHubLayout({ contentClassName });
    return (
      <div data-testid="hub-content" className={contentClassName}>
        {children}
      </div>
    );
  },
}));

import ModelCenterLayout from '../layout';

describe('模型中心布局', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseFeatureFlags.mockReturnValue({
      features: { tgcAihub: true },
      isLoading: false,
    });
  });

  it('内容区允许纵向滚动，不覆盖 HubLayout 的默认 overflow-auto', () => {
    render(
      <MemoryRouter initialEntries={['/aihub/models']}>
        <Routes>
          <Route path="/aihub/models" element={<ModelCenterLayout />}>
            <Route index element={<div>content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('hub-content')).toHaveTextContent('content');
    expect(mockHubLayout).toHaveBeenCalledWith({
      contentClassName: undefined,
    });
  });
});
