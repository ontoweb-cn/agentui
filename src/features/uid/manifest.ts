import { LucideLayoutDashboard } from 'lucide-react';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '../_types';

/**
 * 门户（intellect-uid）：一级菜单「门户」，门户内的二级功能由
 * `src/pages/portal` 布局承载（路由在 `src/routes.tsx` 注册，见
 * docs/analysis/2026-12-05-agentui-uid-portal-integration-design.md §3/§6.1）。
 *
 * 能力门控：nav 声明 `feature: 'intellect-uid'`，仅当
 * `features['intellect-uid'] === true` 时渲染入口（fail-closed）；直连
 * `/portal/*` 由门户布局内的能力/权限门控兜底。
 */
const definition: ModuleDefinition = {
  name: 'uid',
  order: 25,
  enabled: () => true,
  routes: [],
  nav: [
    {
      path: Routes.Portal,
      labelKey: 'header.portal',
      icon: LucideLayoutDashboard,
      // 「门户」置于全部存量入口之后（资源 order=110）。
      order: 120,
      feature: 'intellect-uid',
      pathMap: [Routes.Portal],
      testId: 'nav-portal',
    },
  ],
};

export default definition;
