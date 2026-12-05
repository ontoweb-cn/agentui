import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockUseFeatureFlags = jest.fn();
const mockUseModelCenterPermissions = jest.fn();
const mockHubLayout = jest.fn();

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}));

jest.mock('../use-permissions', () => ({
  useModelCenterPermissions: () => mockUseModelCenterPermissions(),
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
    items,
  }: {
    children: React.ReactNode;
    contentClassName?: string;
    items?: Array<{ key: string; label: string }>;
  }) => {
    mockHubLayout({ contentClassName });
    return (
      <div data-testid="hub-content" className={contentClassName}>
        <div data-testid="hub-items">
          {(items ?? []).map((item) => (
            <span key={item.key}>{item.label}</span>
          ))}
        </div>
        {children}
      </div>
    );
  },
}));

import ModelCenterLayout from '../layout';
import { buildModelCenterPermissions } from '../permissions';

describe('模型中心布局', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseFeatureFlags.mockReturnValue({
      features: { tgcAihub: true },
      isLoading: false,
    });
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('admin'),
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

  it('普通成员隐藏模型管理并拦截直达路由', () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('member'),
      isLoading: false,
    });

    render(
      <MemoryRouter initialEntries={['/aihub/models/management']}>
        <Routes>
          <Route path="/aihub/models" element={<ModelCenterLayout />}>
            <Route path="my-models" element={<div>my models</div>} />
            <Route path="fine-tuning" element={<div>fine tuning</div>} />
            <Route path="management" element={<div>management</div>} />
            <Route path="evaluation" element={<div>evaluation</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('hub-items')).not.toHaveTextContent(
      'tgcAihub.modelCenter.nav.management',
    );
    expect(screen.getByTestId('hub-items')).toHaveTextContent(
      'tgcAihub.modelCenter.nav.myModels',
    );
    expect(screen.getByText('my models')).toBeInTheDocument();
  });
});
