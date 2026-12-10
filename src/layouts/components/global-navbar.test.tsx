// 顶栏统一使用各 manifest 的 collectNav()，不再按实例形态分流。
//
// 背景：tgc-aihub P1 曾把顶栏换成五中心（开发/应用/组件/知识/模型），并按
// features.tgcAihub 与根门户分流。v0.9 起门户壳下线，两个实例共用同一套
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
      path: '/dev',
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
import { useEffect } from 'react';
import { MemoryRouter, useNavigate } from 'react-router';

import GlobalNavbar from './global-navbar';

/** MemoryRouter 只在挂载时读 initialEntries:路由切换靠导航 */
function RouteTo({ path }: { path: string }) {
  const navigate = useNavigate();
  useEffect(() => {
    navigate(path);
  }, [path, navigate]);
  return null;
}

const tree = () => (
  <MemoryRouter initialEntries={['/']}>
    <GlobalNavbar />
  </MemoryRouter>
);
const renderNavbar = () => render(tree());

const ITEM_WIDTH = 100;
/** 导航条的可视宽度;测试里可改 */
const geometry = { navWidth: 390 };
const originalRect = HTMLElement.prototype.getBoundingClientRect;

/** jsdom 没有布局:导航条宽 navWidth,菜单项依次排开,位置随 scrollLeft 移动 */
function mockNavbarGeometry() {
  Object.defineProperty(HTMLElement.prototype, 'scrollLeft', {
    configurable: true,
    get(this: HTMLElement & { scrolled?: number }) {
      return this.scrolled ?? 0;
    },
    set(this: HTMLElement & { scrolled?: number }, value: number) {
      this.scrolled = Math.max(0, value);
    },
  });
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const isNav = this.tagName === 'NAV';
      const nav = isNav ? this : this.closest('nav');
      const links = nav ? [...nav.querySelectorAll('a')] : [];
      const index = Math.max(
        0,
        links.findIndex((link) => link === this),
      );
      const left = isNav ? 0 : index * ITEM_WIDTH - (nav?.scrollLeft ?? 0);
      const width = isNav ? geometry.navWidth : ITEM_WIDTH;
      return {
        left,
        right: left + width,
        width,
        top: 0,
        bottom: 40,
        height: 40,
        x: left,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    });
}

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

  it('tgcAihub=true 时同样走存量导航，五中心不再出现', () => {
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

  describe('横向滚动', () => {
    beforeEach(() => {
      geometry.navWidth = 390;
    });

    afterEach(() => {
      HTMLElement.prototype.getBoundingClientRect = originalRect;
      jest.restoreAllMocks();
      delete (HTMLElement.prototype as { scrollLeft?: unknown }).scrollLeft;
    });

    it('当前栏目在视野外时自动滚入', () => {
      mockFeatures.mockReturnValue({
        features: { tgcAihub: false, aihub: true, aistack: true },
        isLoading: false,
      });
      mockNavbarGeometry();
      // 导航条比一个菜单项还窄:第一项(当前栏目)露不全,右缘滚到距容器右缘 12px
      geometry.navWidth = 250;
      renderNavbar();

      expect(screen.getByRole('navigation').scrollLeft).toBe(0);
    });

    it('服务健康轮询带来新的快照对象时,不把手动滚过去的导航拉回当前栏目', () => {
      mockFeatures.mockReturnValue({
        features: { tgcAihub: false, aihub: true, aistack: true },
        isLoading: false,
      });
      mockNavbarGeometry();
      const view = renderNavbar();
      const nav = screen.getByRole('navigation');
      // 当前栏目是第一项;用户向右滚动去看被裁掉的菜单
      nav.scrollLeft = 208;

      // 轮询返回新快照:菜单内容没变,只是引用变了
      mockServiceHealth.mockReturnValue({
        snapshot: {
          generatedAt: '2026-12-10T00:00:30.000Z',
          services: { aistack: { name: 'aistack', status: 'healthy' } },
        },
      });
      view.rerender(tree());

      expect(nav.scrollLeft).toBe(208);
    });

    it('切换栏目时滚到新的当前栏目', () => {
      mockFeatures.mockReturnValue({
        features: { tgcAihub: false, aihub: true, aistack: true },
        isLoading: false,
      });
      mockNavbarGeometry();
      // 「知识」是第 3 项(200~300px),在 250px 宽的导航条外
      geometry.navWidth = 250;
      const view = render(
        <MemoryRouter initialEntries={['/']}>
          <RouteTo path="/" />
          <GlobalNavbar />
        </MemoryRouter>,
      );
      const nav = screen.getByRole('navigation');
      expect(nav.scrollLeft).toBe(0);

      view.rerender(
        <MemoryRouter initialEntries={['/']}>
          <RouteTo path="/knowledge" />
          <GlobalNavbar />
        </MemoryRouter>,
      );

      expect(nav.scrollLeft).toBe(62);
    });
  });
});
