// 顶栏统一使用各 manifest 的 collectNav()（tgc 实例与 agentui 本体一致）。
//
// 背景：tgc-aihub P1 曾把顶栏换成五中心（开发/应用/组件/知识/模型），并按
// features.tgcAihub 与根门户分流。现五中心顶栏已下线，两个实例共用同一套
// manifest 导航；本测试锁「不再出现 nav-aihub-* 五中心入口」这一契约。
//
// 只断言菜单项集合，不校验样式与高亮动画（那部分由 root-layout 冒烟覆盖）。

jest.mock('@/utils/css-support', () => ({ supportsCssAnchor: false }));
jest.mock('@/routes', () => ({
  ...jest.requireActual('@/constants/routes'),
  routers: undefined,
}));

const mockFeatures = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

const mockServiceHealth = jest.fn();
jest.mock('@/hooks/use-service-health', () => ({
  useServiceHealth: () => mockServiceHealth(),
}));

// collectNav 由 _registry 在模块加载期遍历所有 manifest，jsdom 下会拉起
// 一堆侧效应；这里直接给出确定性的存量导航集合。
jest.mock('@/features/_registry', () => ({
  collectNav: () => [
    { path: '/tasks', labelKey: 'header.tasks', testId: 'nav-tasks' },
    {
      path: '/knowledge',
      labelKey: 'header.knowledge',
      testId: 'nav-knowledge',
    },
    {
      path: '/data',
      labelKey: 'header.dev',
      testId: 'nav-dev',
    },
    {
      path: '/hub',
      labelKey: 'header.resources',
      testId: 'nav-resources',
      feature: 'aihub',
    },
    {
      path: '/models',
      labelKey: 'header.models',
      testId: 'nav-models',
      feature: 'aistack',
      service: 'aistack',
    },
  ],
}));

// 能力 hook 依赖 harness 后端；本测试只关心菜单集合，给固定值。
jest.mock('@/hooks/use-harness-capabilities', () => ({
  useIsCapabilityEnabled: () => true,
}));

import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import GlobalNavbar from './global-navbar';

const renderNavbar = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <GlobalNavbar />
    </MemoryRouter>,
  );

describe('GlobalNavbar 统一使用 collectNav', () => {
  beforeEach(() => {
    mockServiceHealth.mockReturnValue({
      snapshot: {
        services: {
          aistack: { name: 'aistack', status: 'healthy' },
        },
      },
    });
  });

  it('tgc 门户（tgcAihub=true）也走存量导航，五中心不再出现', () => {
    mockFeatures.mockReturnValue({
      features: { tgcAihub: true, aihub: false, aistack: true },
      isLoading: false,
    });
    renderNavbar();
    expect(screen.getByTestId('nav-tasks')).toBeInTheDocument();
    expect(screen.getByTestId('nav-knowledge')).toBeInTheDocument();
    expect(screen.getByTestId('nav-models')).toBeInTheDocument();
    for (const key of ['dev', 'apps', 'components', 'knowledge', 'models']) {
      expect(screen.queryByTestId(`nav-aihub-${key}`)).not.toBeInTheDocument();
    }
  });

  it('features 未加载时 feature 门控入口不渲染（fail-closed）', () => {
    mockFeatures.mockReturnValue({ features: undefined, isLoading: true });
    renderNavbar();
    expect(screen.queryByTestId('nav-aihub-dev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-resources')).not.toBeInTheDocument();
    expect(screen.getByTestId('nav-tasks')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
  });

  it('feature 门控的存量入口按开关隐藏（aihub=false）', () => {
    mockFeatures.mockReturnValue({
      features: { tgcAihub: false, aihub: false, aidevops: false },
      isLoading: false,
    });
    renderNavbar();
    expect(screen.queryByTestId('nav-resources')).not.toBeInTheDocument();
    // 「开发」不带系统级 feature 门控，能力开关只影响其侧栏分组
    expect(screen.getByTestId('nav-dev')).toBeInTheDocument();
    // 未门控的入口仍在
    expect(screen.getByTestId('nav-tasks')).toBeInTheDocument();
  });

  it('服务健康时显示「模型」，服务不可用时隐藏', () => {
    mockFeatures.mockReturnValue({
      features: { tgcAihub: false, aihub: true, aistack: true },
      isLoading: false,
    });
    const { unmount } = renderNavbar();
    expect(screen.getByTestId('nav-models')).toBeInTheDocument();
    unmount();

    mockServiceHealth.mockReturnValue({
      snapshot: {
        services: {
          aistack: { name: 'aistack', status: 'unhealthy' },
        },
      },
    });
    renderNavbar();
    expect(screen.queryByTestId('nav-models')).not.toBeInTheDocument();
  });
});
