// useNavMenu:一级菜单的数据与当前栏目(桌面内联导航与窄屏抽屉共用)。
// 数据来源(feature、能力、服务健康、模块注册表)全部替掉,服务可用性判定用真实的:
// 这里只测菜单的组装规则——门控一律 fail-closed,选中态取最长前缀且认段边界。

import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';

import type { NavItem } from '@/features/_types';
import type { ServiceHealthEntry } from '@/services/service-health-service';

const mockNav: { value: NavItem[] } = { value: [] };
jest.mock('@/features/_registry', () => ({
  collectNav: () => mockNav.value,
}));

// undefined 表示查询还没返回
const mockFeatures: { value: Record<string, boolean> | undefined } = {
  value: undefined,
};
jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => ({ features: mockFeatures.value }),
}));

const mockCapabilities: { value: Record<string, boolean> } = { value: {} };
jest.mock('@/hooks/use-harness-capabilities', () => ({
  useIsCapabilityEnabled: (cap: string) => mockCapabilities.value[cap] === true,
}));

const mockServices: { value: Record<string, ServiceHealthEntry> } = {
  value: {},
};
jest.mock('@/hooks/use-service-health', () => ({
  useServiceHealth: () => ({ snapshot: { services: mockServices.value } }),
}));

import { Routes } from '@/constants/routes';

import { useNavMenu } from '../use-nav-menu';

const MEMORIES = Routes.Memories;

const NAV: NavItem[] = [
  // 同一段路径被两个中心声明:/hub/models 是更具体的长前缀
  { path: '/hub', labelKey: 'nav.resources' },
  { path: '/hub/models', labelKey: 'nav.models' },
  // pathMap 里声明了另一个也归到聊天的前缀
  { path: '/chat', labelKey: 'nav.chat', pathMap: ['/chat', '/agents'] },
  { path: MEMORIES, labelKey: 'nav.memories' },
  { path: '/gated', labelKey: 'nav.gated', feature: 'aihub' },
  { path: '/svc', labelKey: 'nav.svc', service: 'rag' },
  { path: '/both', labelKey: 'nav.both', feature: 'aihub', service: 'rag' },
];

/** 在指定路径上取菜单:返回各菜单路径与当前栏目 */
const menuAt = (pathname: string) => {
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <MemoryRouter initialEntries={[pathname]}>{children}</MemoryRouter>
  );
  const { result } = renderHook(() => useNavMenu(), { wrapper });
  const { menuItems, activePath } = result.current;
  return { paths: menuItems.map((item) => item.path), activePath };
};

describe('useNavMenu', () => {
  beforeEach(() => {
    mockNav.value = NAV;
    mockFeatures.value = {};
    mockCapabilities.value = {};
    mockServices.value = {};
  });

  it('首页固定排第一,其余按注册表顺序', () => {
    expect(menuAt('/').paths).toEqual(['/', '/hub', '/hub/models', '/chat']);
    expect(menuAt('/').activePath).toBe('/');
  });

  it('当前栏目取最长前缀:同一路径被多个中心声明时,更具体的胜出', () => {
    expect(menuAt('/hub/models/m1').activePath).toBe('/hub/models');
    expect(menuAt('/hub/datasets').activePath).toBe('/hub');
    expect(menuAt('/hub').activePath).toBe('/hub');
  });

  it('pathMap 里声明的其它前缀也算命中,同样只认整段', () => {
    expect(menuAt('/agents/sessions').activePath).toBe('/chat');
    expect(menuAt('/agentsx').activePath).toBe('/agentsx');
  });

  it('只认整段:聊天栏目不会被 /user-setting/chat-channel 选中', () => {
    expect(menuAt('/user-setting/chat-channel').activePath).toBe(
      '/user-setting/chat-channel',
    );
  });

  it('都不匹配时当前栏目就是路径本身', () => {
    expect(menuAt('/nowhere').activePath).toBe('/nowhere');
  });

  it('feature 门控 fail-closed:未加载、未声明、为 false 都不显示', () => {
    const hidden: Array<Record<string, boolean> | undefined> = [
      undefined,
      {},
      { aihub: false },
    ];
    for (const features of hidden) {
      mockFeatures.value = features;
      expect(menuAt('/').paths).not.toContain('/gated');
      expect(menuAt('/').paths).not.toContain('/both');
    }
    mockFeatures.value = { aihub: true };
    // 服务没有读数:同时声明了服务依赖的 /both 仍然不显示
    expect(menuAt('/').paths).toContain('/gated');
    expect(menuAt('/').paths).not.toContain('/both');
  });

  it('服务门控:健康、降级、未知但有过期读数时可用', () => {
    const usable: ServiceHealthEntry[] = [
      { name: 'rag', status: 'healthy' },
      { name: 'rag', status: 'unhealthy', degraded: true },
      { name: 'rag', status: 'unknown', stale: true },
    ];
    for (const entry of usable) {
      mockServices.value = { rag: entry };
      expect(menuAt('/').paths).toContain('/svc');
    }
  });

  it('服务门控:没有读数、故障、未知且没有过期读数时隐藏', () => {
    const unusable: Array<ServiceHealthEntry | undefined> = [
      undefined,
      { name: 'rag', status: 'unhealthy' },
      { name: 'rag', status: 'unknown' },
    ];
    for (const entry of unusable) {
      // undefined 即服务健康快照里没有这项
      mockServices.value = entry ? { rag: entry } : {};
      expect(menuAt('/').paths).not.toContain('/svc');
    }
  });

  it('feature 与服务依赖同时声明时两者都要满足', () => {
    mockFeatures.value = { aihub: true };
    mockServices.value = { rag: { name: 'rag', status: 'healthy' } };
    expect(menuAt('/').paths).toContain('/both');

    mockFeatures.value = { aihub: false };
    expect(menuAt('/').paths).not.toContain('/both');
  });

  it('记忆入口按能力门控:能力未开放时不出现,开放后能被选中', () => {
    expect(menuAt(MEMORIES).paths).not.toContain(MEMORIES);

    mockCapabilities.value = { memory: true };
    expect(menuAt(MEMORIES).paths).toContain(MEMORIES);
    expect(menuAt(`${MEMORIES}/detail`).activePath).toBe(MEMORIES);
  });
});
