// launcher 入口卡片三态（九步交付 TC-UI-03，决策 D5=锁定卡）。
//
// 品牌/部署形态契约（与 global-navbar.test 同源思路）：
//   品牌化构建（isBranded=true）→ 盘点面：全量入口渲染，
//     feature-off 为锁定卡（data-locked + aria-disabled，点击 toast 不导航）；
//   缺省构建（isBranded=false）→ 原行为：outline Button + fail-closed 隐藏。
//
// isBranded 是构建期常量（import.meta.env.VITE_BRAND）→ jsdom 下经
// 可变 mock 模拟两种构建；能力开关经 useFeatureFlags mock 控制。
// i18n 未初始化时 t() 回显 key，断言一律走 testid/data-* 属性不走文案。

const mockBranded = jest.fn<boolean, []>();
jest.mock('@/utils/brand', () => ({
  // launcher 以布尔常量消费 isBranded；getter 使两种"构建"可在同文件切换
  get isBranded() {
    return mockBranded();
  },
}));

const mockFlags = jest.fn();
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFlags(),
}));

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';

import Launcher from '../launcher';

const flags = (
  features: Record<string, boolean> | undefined,
  isLoading = false,
) => mockFlags.mockReturnValue({ features, isLoading, refetch: () => {} });

const LocationProbe = () => {
  const { pathname } = useLocation();
  return <span data-testid="location-probe">{pathname}</span>;
};

const renderLauncher = (center: 'apps' | 'dev' = 'apps') =>
  render(
    <MemoryRouter initialEntries={[`/aihub/${center}`]}>
      <Routes>
        <Route path="/aihub/:center/*" element={<Launcher />} />
        {/* path 型卡片的目标路由不在挂具内注册：`*` 渲染空元素，
            不复现门户的回落重定向，pathname 交由外层探针断言 */}
        <Route path="*" element={null} />
      </Routes>
      <LocationProbe />
    </MemoryRouter>,
  );

beforeEach(() => {
  mockBranded.mockReset();
  mockFlags.mockReset();
});

describe('launcher 入口卡片三态（D5 锁定卡）', () => {
  it('品牌构建·能力关闭：idpApps 渲染为锁定卡，点击不导航', async () => {
    mockBranded.mockReturnValue(true);
    flags({ 'intellect-auth': false });

    renderLauncher('apps');
    const locked = screen.getByTestId('aihub-apps-card-idpApps');
    expect(locked).toHaveAttribute('data-locked', '1');
    expect(locked).toHaveAttribute('aria-disabled', 'true');
    expect(locked.getAttribute('data-kind')).toBe('locked');

    await userEvent.click(locked);
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/aihub/apps',
    );
  });

  it('品牌构建·能力开启：idpApps 恢复可用卡（path 型），点击导航', async () => {
    mockBranded.mockReturnValue(true);
    flags({ 'intellect-auth': true });

    renderLauncher('apps');
    const card = screen.getByTestId('aihub-apps-card-idpApps');
    expect(card).not.toHaveAttribute('data-locked');
    expect(card.getAttribute('data-kind')).toBe('path');

    await userEvent.click(card);
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/user-setting',
    );
  });

  it('品牌构建·能力加载中：feature 声明入口暂不渲染（防「锁定→解锁」闪烁）', () => {
    mockBranded.mockReturnValue(true);
    flags(undefined, true);

    renderLauncher('apps');
    expect(screen.queryByTestId('aihub-apps-card-idpApps')).toBeNull();
    expect(screen.getByTestId('aihub-apps-card-appManagement')).toBeTruthy();
  });

  it('品牌构建·route 型卡带 data-kind=route，点击进入门户内子路由', async () => {
    mockBranded.mockReturnValue(true);
    flags({});

    renderLauncher('apps');
    const card = screen.getByTestId('aihub-apps-card-appManagement');
    expect(card.getAttribute('data-kind')).toBe('route');

    await userEvent.click(card);
    expect(screen.getByTestId('location-probe')).toHaveTextContent(
      '/aihub/apps/management',
    );
  });

  it('缺省构建：原 outline 形态 + fail-closed（feature-off 不渲染）', () => {
    mockBranded.mockReturnValue(false);
    flags({ 'intellect-auth': false });

    renderLauncher('apps');
    expect(screen.queryByTestId('aihub-apps-card-idpApps')).toBeNull();
    const card = screen.getByTestId('aihub-apps-card-appManagement');
    // 缺省形态保留原 outline Button（渲染零变化）
    expect(card.className).toContain('hover:border-accent-primary');
    expect(card).not.toHaveAttribute('data-locked');
  });
});
