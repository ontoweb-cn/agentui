import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

const mockUseModelCenterPermissions = jest.fn();

jest.mock('../use-permissions', () => ({
  useModelCenterPermissions: () => mockUseModelCenterPermissions(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

import ModelCenterLayout from '../layout';
import { buildModelCenterPermissions } from '../permissions';

function renderLayout(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/models" element={<ModelCenterLayout />}>
          <Route path="overview" element={<div>overview content</div>} />
          <Route path="my-models" element={<div>my models content</div>} />
          <Route
            path="management/service"
            element={<div>service content</div>}
          />
          <Route path="management/routes" element={<div>routes content</div>} />
          <Route path="evaluation" element={<div>evaluation content</div>} />
          <Route path="resources" element={<div>resources content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('模型域布局', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('admin'),
      isLoading: false,
    });
  });

  it('渲染概览、模型、资源三个一级节点，并进入我的模型内容', () => {
    renderLayout('/models/my-models');

    expect(screen.getByTestId('model-center-layout')).toBeInTheDocument();
    expect(screen.getByTestId('model-center-nav-overview')).toBeInTheDocument();
    expect(screen.getByTestId('model-center-nav-models')).toBeInTheDocument();
    expect(
      screen.getByTestId('model-center-nav-resources'),
    ).toBeInTheDocument();
    expect(screen.getByText('my models content')).toBeInTheDocument();
  });

  it('布局壳受高度约束并把内容区作为独立滚动容器', () => {
    renderLayout('/models/my-models');

    const layout = screen.getByTestId('model-center-layout');
    expect(layout).toHaveClass('h-full', 'min-h-0');
    const scroller = layout.lastElementChild;
    expect(scroller).toHaveClass('min-h-0', 'overflow-auto');
  });

  it('普通成员直达模型管理时回到概览，管理节点不显示', () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('member'),
      isLoading: false,
    });
    renderLayout('/models/management/service');

    expect(screen.getByText('overview content')).toBeInTheDocument();
    expect(
      screen.queryByTestId('model-center-nav-management'),
    ).not.toBeInTheDocument();
  });

  it('深层路由自动展开管理节点并保持页面内容', () => {
    renderLayout('/models/management/routes');

    expect(screen.getByTestId('model-center-nav-routes')).toBeInTheDocument();
    expect(screen.getByText('routes content')).toBeInTheDocument();
  });

  it('资源路由下高亮资源节点', () => {
    renderLayout('/models/resources');

    expect(
      screen
        .getByTestId('model-center-nav-resources')
        .querySelector('[aria-current="page"]'),
    ).not.toBeNull();
    expect(screen.getByText('resources content')).toBeInTheDocument();
  });

  it('只读用户直达模型管理时回到概览', () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('viewer'),
      isLoading: false,
    });
    renderLayout('/models/management/service');

    expect(screen.getByText('overview content')).toBeInTheDocument();
    expect(
      screen.queryByTestId('model-center-nav-management'),
    ).not.toBeInTheDocument();
  });
});
