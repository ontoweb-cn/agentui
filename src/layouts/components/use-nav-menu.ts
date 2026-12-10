import type { ComponentType } from 'react';
import { useMemo } from 'react';
import { useLocation } from 'react-router';

import { LucideHouse } from 'lucide-react';

import { Routes } from '@/constants/routes';
// 顶栏菜单统一来自各 feature manifest 的 collectNav()。
// tgc-aihub 门户壳已于 v0.9 下线：两个实例共用同一套导航，五中心与
// aihub.html 双入口均已删除，/aihub/* 只剩 src/features/legacy-aihub 的 302。
import { collectNav } from '@/features/_registry';
import { useFeatureFlags, type FeatureName } from '@/hooks/use-feature-flags';
import {
  CapabilityName,
  useIsCapabilityEnabled,
} from '@/hooks/use-harness-capabilities';
import { useServiceHealth } from '@/hooks/use-service-health';
import { isServiceEntryUsable } from '@/services/service-health-service';

export type NavMenuItem = {
  path: string;
  name: string;
  icon?: ComponentType<{ className?: string }>;
  'data-testid'?: string;
  feature?: string;
  service?: string;
};

// Match on path-segment boundaries, not a loose substring, so e.g.
// "/user-setting/chat-channel" does not match the "/chat" tab.
const matchesPath = (pathname: string, candidate: string) =>
  pathname === candidate || pathname.startsWith(`${candidate}/`);

const staticMenuItems: NavMenuItem[] = [
  { path: Routes.Root, name: 'header.home', icon: LucideHouse },
];

// 菜单项 → 能力映射:能力为 false 时隐藏对应入口。
// 知识库/文件管理已并入"知识"hub,入口隐藏在 hub 页内按能力处理,无需在此映射。
const navCapabilityMap: Record<string, CapabilityName> = {
  [Routes.Memories]: 'memory',
};

/**
 * 一级菜单数据与当前栏目:桌面内联导航与窄屏菜单抽屉共用,保证两处菜单同源。
 *
 * 组装导航菜单：始终使用各 feature manifest 声明的 `nav`，
 * 并按 feature / 能力过滤（缺省 false，fail-closed）。
 *
 * 必须在组件内调用（依赖能力 hook 与 features 查询结果），
 * 不能在模块加载时求值一次，否则会固化空能力/未加载态下的空菜单。
 */
export function useNavMenu() {
  const { features } = useFeatureFlags();
  const { snapshot: serviceHealth } = useServiceHealth();
  const knowledgeBase = useIsCapabilityEnabled('knowledgeBase');
  const memory = useIsCapabilityEnabled('memory');
  const { pathname } = useLocation();

  const menuItems = useMemo(() => {
    const featureItems = collectNav();
    const capabilityValues: Partial<Record<CapabilityName, boolean>> = {
      knowledgeBase,
      memory,
    };
    const featureNavItems: NavMenuItem[] = featureItems.map((item) => ({
      path: item.path,
      name: item.labelKey,
      ...(item.icon ? { icon: item.icon } : {}),
      ...(item.testId ? { 'data-testid': item.testId } : {}),
      ...(item.feature ? { feature: item.feature } : {}),
      ...(item.service ? { service: item.service } : {}),
    }));
    return [...staticMenuItems, ...featureNavItems].filter((item) => {
      // 系统级 feature 门控（如 aihub「资源」）；缺省 false。
      if (item.feature && features?.[item.feature as FeatureName] !== true) {
        return false;
      }
      if (item.service) {
        return isServiceEntryUsable(serviceHealth?.services[item.service]);
      }
      const cap = navCapabilityMap[item.path];
      return !cap || capabilityValues[cap] === true;
    });
  }, [knowledgeBase, memory, features, serviceHealth]);

  // 当前栏目取最长前缀：同一路径可能被多个中心声明（/hub 属资源中心、
  // /hub/models 属模型中心），按中心顺序 find 会让短前缀抢走更具体的长前缀。
  const activePath = useMemo(() => {
    const featureItems = collectNav();
    let best: { center: string; length: number } | undefined;
    for (const item of menuItems) {
      const featureItem = featureItems.find((f) => f.path === item.path);
      const candidates = featureItem?.pathMap ?? [item.path];
      for (const candidate of candidates) {
        if (!matchesPath(pathname, candidate)) continue;
        if (!best || candidate.length > best.length) {
          best = { center: item.path, length: candidate.length };
        }
      }
    }
    return best?.center || pathname;
  }, [pathname, menuItems]);

  return { menuItems, activePath };
}
