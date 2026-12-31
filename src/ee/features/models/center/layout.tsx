import { Routes } from '@/constants/routes';
import { cn } from '@/lib/utils';
import { LucideLoader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';

import {
  ModelCenterMobileSectionNav,
  ModelCenterSidebar,
} from './components/model-center-sidebar';
import {
  MODEL_CENTER_NAV,
  filterModelCenterNav,
  findModelCenterActiveTrail,
  flattenModelCenterNav,
} from './nav';
import { canAccessModelCenterModule } from './permissions';
import { useModelCenterPermissions } from './use-permissions';

/**
 * 模型域两栏壳：整棵 `/models/*` 路由树的唯一布局。
 *
 * 能力门控由 models 模块的 ModelsGate（useModelsAvailability）在父路由统一处理，
 * 这里只做模型中心权限过滤与落点兜底，避免同一页面出现双层侧栏。
 */
export default function ModelCenterLayout() {
  const { permissions, isLoading: permissionsLoading } =
    useModelCenterPermissions();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(false);

  const accessibleNav = useMemo(
    () =>
      filterModelCenterNav(MODEL_CENTER_NAV, (key) =>
        canAccessModelCenterModule(key, permissions),
      ),
    [permissions],
  );
  const activeTrail = useMemo(
    () => findModelCenterActiveTrail(accessibleNav, pathname),
    [accessibleNav, pathname],
  );
  const defaultPath = flattenModelCenterNav(accessibleNav).find(
    (node) => node.path,
  )?.path;

  if (permissionsLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LucideLoader2 className="size-5 animate-spin text-text-secondary" />
      </div>
    );
  }

  if (!activeTrail.length && pathname !== Routes.Models) {
    return <Navigate to={defaultPath ?? Routes.ModelsOverview} replace />;
  }

  return (
    <section
      className={cn(
        'grid h-full min-h-0 w-full min-w-0 grid-cols-[4rem_minmax(0,1fr)] grid-rows-1 pt-0.5',
        !collapsed && 'md:grid-cols-[303px_minmax(0,1fr)]',
      )}
      data-testid="model-center-layout"
    >
      <ModelCenterSidebar
        nodes={accessibleNav}
        pathname={pathname}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
      />
      <div className="flex min-h-0 min-w-0 flex-col overflow-auto rounded-lg px-2.5 pb-2.5 pt-0.5">
        <ModelCenterMobileSectionNav
          nodes={accessibleNav}
          pathname={pathname}
        />
        <Outlet />
      </div>
    </section>
  );
}
