import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { LucideHouse } from 'lucide-react';

import { shouldReloadDocument } from '@/aihub/portal-navigation';
import { Routes } from '@/constants/routes';
// 顶栏菜单统一来自各 feature manifest 的 collectNav()：
// tgc 门户实例（features.tgcAihub === true）与 agentui 本体共用同一套导航。
// 原 tgc-aihub 五中心（开发/应用/组件/知识/模型）顶栏已下线；nav.ts 保留给
// /aihub 中心页的二级入口使用，后续在此基础上按备份内容重做。
import { collectNav } from '@/features/_registry';
import { useFeatureFlags, type FeatureName } from '@/hooks/use-feature-flags';
import {
  CapabilityName,
  useIsCapabilityEnabled,
} from '@/hooks/use-harness-capabilities';
import { useServiceHealth } from '@/hooks/use-service-health';
import { cn } from '@/lib/utils';
import { isServiceEntryUsable } from '@/services/service-health-service';
import { supportsCssAnchor } from '@/utils/css-support';

// Match on path-segment boundaries, not a loose substring, so e.g.
// "/user-setting/chat-channel" does not match the "/chat" tab.
const matchesPath = (pathname: string, candidate: string) =>
  pathname === candidate || pathname.startsWith(`${candidate}/`);

const staticMenuItems = [
  { path: Routes.Root, name: 'header.home', icon: LucideHouse },
];

// 菜单项 → 能力映射:能力为 false 时隐藏对应入口。
// 知识库/文件管理已并入"知识"hub,入口隐藏在 hub 页内按能力处理,无需在此映射。
const navCapabilityMap: Record<string, CapabilityName> = {
  [Routes.Memories]: 'memory',
};

/**
 * 组装导航菜单：始终使用各 feature manifest 声明的 `nav`，
 * 并按 feature / 能力过滤（缺省 false，fail-closed）。
 *
 * 必须在组件内调用（依赖能力 hook 与 features 查询结果），
 * 不能在模块加载时求值一次，否则会固化空能力/未加载态下的空菜单。
 */
function useNavMenu() {
  const { features } = useFeatureFlags();
  const { snapshot: serviceHealth } = useServiceHealth();
  const knowledgeBase = useIsCapabilityEnabled('knowledgeBase');
  const memory = useIsCapabilityEnabled('memory');

  const menuItems = useMemo(() => {
    const featureItems = collectNav();
    const capabilityValues: Partial<Record<CapabilityName, boolean>> = {
      knowledgeBase,
      memory,
    };
    const featureNavItems = featureItems.map((item) => ({
      path: item.path,
      name: item.labelKey,
      ...(item.icon ? { icon: item.icon } : {}),
      ...(item.testId ? { 'data-testid': item.testId } : {}),
      ...(item.feature ? { feature: item.feature } : {}),
      ...(item.service ? { service: item.service } : {}),
    }));
    return [...staticMenuItems, ...featureNavItems].filter((item) => {
      // 系统级 feature 门控（如 aihub「资源」）；缺省 false。
      if (
        'feature' in item &&
        item.feature &&
        features?.[item.feature as FeatureName] !== true
      ) {
        return false;
      }
      if ('service' in item && item.service) {
        return isServiceEntryUsable(serviceHealth?.services[item.service]);
      }
      const cap = navCapabilityMap[item.path];
      return !cap || capabilityValues[cap] === true;
    });
  }, [knowledgeBase, memory, features, serviceHealth]);

  const pathMap = useMemo(() => {
    const map: Record<string, string[]> = {
      [Routes.Root]: [Routes.Root],
    };
    const featureItems = collectNav();
    for (const item of menuItems) {
      const featureItem = featureItems.find((f) => f.path === item.path);
      map[item.path] = featureItem?.pathMap ?? [item.path];
    }
    return map;
  }, [menuItems]);

  return { menuItems, pathMap };
}

const GlobalNavbar = supportsCssAnchor
  ? () => {
      const { t } = useTranslation();
      const { pathname } = useLocation();
      const navbarAnchorNamePrefix = useId().replace(/:/g, '');
      const { menuItems, pathMap } = useNavMenu();

      const activePath = useMemo(() => {
        // 最长前缀优先：同一路径可能被多个中心声明（/hub 属应用中心、
        // /hub/models 属模型中心）。按中心顺序 find 会让先声明的短前缀抢走
        // 更具体的长前缀，导致「从模型中心进 /hub/models 却高亮应用中心」。
        let best: { center: string; length: number } | undefined;
        for (const center of Object.keys(pathMap)) {
          for (const candidate of pathMap[center]) {
            if (!matchesPath(pathname, candidate)) continue;
            if (!best || candidate.length > best.length) {
              best = { center, length: candidate.length };
            }
          }
        }
        return best?.center || pathname;
      }, [pathname, pathMap]);

      const activePathAnchorName = `--${navbarAnchorNamePrefix}${activePath === Routes.Root ? '-root' : activePath.replace(/\//g, '-')}`;

      const hasAnyActive = useMemo(
        () => menuItems.some(({ path }) => path === activePath),
        [activePath, menuItems],
      );

      return (
        <nav className="w-full min-w-0 overflow-x-auto">
          <ul className="relative flex w-max items-center rounded-full p-1">
            {menuItems.map(({ path, name, icon: Icon, ...props }) => {
              const isActive = path === activePath;
              const reloadDocument = shouldReloadDocument(path);
              const anchorName = `--${navbarAnchorNamePrefix}${path === Routes.Root ? '-root' : path.replace(/\//g, '-')}`;

              return (
                <li key={path} className="relative" style={{ anchorName }}>
                  <Link
                    {...props}
                    to={path}
                    reloadDocument={reloadDocument}
                    className={cn(
                      'h-10 whitespace-nowrap px-4 text-base inline-flex items-center justify-center gap-2',
                      'hover:text-current focus-visible:text-current rounded-full transition-all',
                      isActive && '!text-bg-base',
                    )}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {Icon && <Icon className="size-4 shrink-0 stroke-[1.5]" />}
                    <span>{t(name)}</span>
                  </Link>
                </li>
              );
            })}

            <li
              className={cn(
                'absolute -z-[1] bg-text-primary border-b-2 border-b-accent-primary rounded-full opacity-0',
                'transition-all',
                hasAnyActive && 'opacity-100',
              )}
              role="presentation"
              style={{
                top: 'anchor(top)',
                left: 'anchor(left)',
                width: 'anchor-size(width)',
                height: 'anchor-size(height)',
                positionAnchor: activePathAnchorName,
              }}
            />
          </ul>
        </nav>
      );
    }
  : () => {
      const { t } = useTranslation();
      const { pathname } = useLocation();
      const { menuItems, pathMap } = useNavMenu();

      const activePath = useMemo(() => {
        // 最长前缀优先：同一路径可能被多个中心声明（/hub 属应用中心、
        // /hub/models 属模型中心）。按中心顺序 find 会让先声明的短前缀抢走
        // 更具体的长前缀，导致「从模型中心进 /hub/models 却高亮应用中心」。
        let best: { center: string; length: number } | undefined;
        for (const center of Object.keys(pathMap)) {
          for (const candidate of pathMap[center]) {
            if (!matchesPath(pathname, candidate)) continue;
            if (!best || candidate.length > best.length) {
              best = { center, length: candidate.length };
            }
          }
        }
        return best?.center || pathname;
      }, [pathname, pathMap]);

      return (
        <nav className="w-full min-w-0 overflow-x-auto">
          <ul className="flex w-max items-center rounded-full p-1">
            {menuItems.map(({ path, name, icon: Icon, ...props }) => {
              const isActive = path === activePath;

              return (
                <li key={path}>
                  <Link
                    {...props}
                    to={path}
                    reloadDocument={shouldReloadDocument(path)}
                    className={cn(
                      'h-10 whitespace-nowrap px-4 text-base inline-flex items-center justify-center gap-2',
                      'hover:text-current focus-visible:text-current rounded-full transition-all',
                      isActive &&
                        '!text-bg-base bg-text-primary border-b-2 border-b-accent-primary',
                    )}
                    aria-label={t(name)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {Icon && <Icon className="size-4 shrink-0 stroke-[1.5]" />}
                    <span>{t(name)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      );
    };

export default GlobalNavbar;
