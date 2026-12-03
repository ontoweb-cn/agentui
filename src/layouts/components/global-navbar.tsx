import { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { LucideHouse } from 'lucide-react';

import { Routes } from '@/constants/routes';
// tgc-aihub 五中心:顶栏菜单单一真源(需求《3.9软件开发（AI中台）》五大中心)。
// 原 collectNav 聚合的存量 feature 导航停用(各 manifest nav[] 保留不再消费),
// 存量页面经 centers[].pathMap 归入对应中心保持顶栏高亮。
import { AIHUB_CENTERS } from '@/ee/features/tgc-aihub/nav';
import { cn } from '@/lib/utils';
import { supportsCssAnchor } from '@/utils/css-support';

// Match on path-segment boundaries, not a loose substring, so e.g.
// "/user-setting/chat-channel" does not match the "/chat" tab.
const matchesPath = (pathname: string, candidate: string) =>
  pathname === candidate || pathname.startsWith(`${candidate}/`);

const staticMenuItems = [
  { path: Routes.Root, name: 'header.home', icon: LucideHouse },
];

/**
 * 组装导航菜单(静态首页项 + 五中心)。菜单为静态配置,但保留 useMemo 结构
 * 与旧实现一致,便于后续按能力/feature 门控扩展。
 */
function useNavMenu() {
  const menuItems = useMemo(
    () => [
      ...staticMenuItems,
      ...AIHUB_CENTERS.map((center) => ({
        path: center.path,
        name: center.labelKey,
        icon: center.icon,
        testId: `nav-aihub-${center.key}`,
      })),
    ],
    [],
  );

  const pathMap = useMemo(() => {
    const map: Record<string, string[]> = {
      [Routes.Root]: [Routes.Root],
    };
    for (const center of AIHUB_CENTERS) {
      map[center.path] = center.pathMap;
    }
    return map;
  }, []);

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
        <nav>
          <ul className="relative flex items-center p-1 rounded-full">
            {menuItems.map(({ path, name, icon: Icon, ...props }) => {
              const isActive = path === activePath;
              const anchorName = `--${navbarAnchorNamePrefix}${path === Routes.Root ? '-root' : path.replace(/\//g, '-')}`;

              return (
                <li key={path} className="relative" style={{ anchorName }}>
                  <Link
                    {...props}
                    to={path}
                    className={cn(
                      'h-10 px-4 text-base inline-flex items-center justify-center gap-2',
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
        <nav>
          <ul className="flex items-center p-1 rounded-full">
            {menuItems.map(({ path, name, icon: Icon, ...props }) => {
              const isActive = path === activePath;

              return (
                <li key={path}>
                  <Link
                    {...props}
                    to={path}
                    className={cn(
                      'h-10 px-4 text-base inline-flex items-center justify-center gap-2',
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
