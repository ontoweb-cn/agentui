// 顶栏按实例形态分流（2026-12-04 事故回归）。
//
// 背景：两个实例共用同一份 agentui 代码——ai.wust.edu.cn/（agentui 本体）与
// ai.wust.edu.cn/tgc（tgc-aihub 门户，TGC_AIHUB_ENABLED=true）。P1 曾把顶栏
// 硬换成 tgc-aihub 的五中心（开发/应用/组件/知识/模型），且无门控，结果根门户
// 也渲染出 TGC 的信息架构，两个实例的 UI 无法区分。
//
// 本测试锁「同一组件、按 features.tgcAihub 分流」这一契约：
//   tgcAihub=true  → 五中心（tgc 门户）
//   tgcAihub!==true → 各 manifest 的 collectNav()（agentui 本体）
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
      labelKey: 'header.data',
      testId: 'nav-data',
      feature: 'aidevops',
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

describe('GlobalNavbar 按实例形态分流', () => {
  beforeEach(() => {
    mockServiceHealth.mockReturnValue({
      snapshot: {
        services: {
          aistack: { name: 'aistack', status: 'healthy' },
        },
      },
    });
  });

  it('tgc 门户（tgcAihub=true）：渲染五中心', () => {
    mockFeatures.mockReturnValue({
      features: { tgcAihub: true, aihub: false, aidevops: true },
      isLoading: false,
    });
    renderNavbar();
    // 五中心的 testId 是 nav-aihub-<key>（nav.ts 的 AihubCenter.key）
    for (const key of [
      'dev',
      'apps',
      'components',
      'knowledge',
      'data',
      'models',
    ]) {
      expect(screen.getByTestId(`nav-aihub-${key}`)).toBeInTheDocument();
    }
    // 存量 manifest 导航不出现
    expect(screen.queryByTestId('nav-tasks')).not.toBeInTheDocument();
  });

  it('根门户（tgcAihub 缺省 false）：用 collectNav，不出现五中心', () => {
    mockFeatures.mockReturnValue({
      features: { tgcAihub: false, aihub: true, aidevops: true },
      isLoading: false,
    });
    renderNavbar();
    expect(screen.queryByTestId('nav-aihub-dev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-aihub-models')).not.toBeInTheDocument();
    expect(screen.getByTestId('nav-tasks')).toBeInTheDocument();
    expect(screen.getByTestId('nav-knowledge')).toBeInTheDocument();
    expect(screen.getByTestId('nav-data')).toBeInTheDocument();
  });

  it('根门户：features 未加载时不闪出五中心（fail-closed）', () => {
    mockFeatures.mockReturnValue({ features: undefined, isLoading: true });
    renderNavbar();
    expect(screen.queryByTestId('nav-aihub-dev')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Home' })).toBeInTheDocument();
  });

  it('根门户：feature 门控的存量入口按开关隐藏（aihub=false）', () => {
    mockFeatures.mockReturnValue({
      features: { tgcAihub: false, aihub: false, aidevops: false },
      isLoading: false,
    });
    renderNavbar();
    expect(screen.queryByTestId('nav-resources')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-data')).not.toBeInTheDocument();
    // 未门控的入口仍在
    expect(screen.getByTestId('nav-tasks')).toBeInTheDocument();
  });

  it('根门户：服务健康时显示「模型」，服务不可用时隐藏', () => {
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

  it('tgc 门户：在五中心旁插入服务驱动的「模型」入口', () => {
    mockFeatures.mockReturnValue({
      features: {
        tgcAihub: true,
        aihub: false,
        aistack: true,
        aidevops: true,
      },
      isLoading: false,
    });
    renderNavbar();
    expect(screen.getByTestId('nav-aihub-models')).toBeInTheDocument();
    expect(screen.getByTestId('nav-models')).toBeInTheDocument();
  });
});
