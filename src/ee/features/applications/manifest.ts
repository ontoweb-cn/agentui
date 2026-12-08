import { LucideSettings2 } from 'lucide-react';

import { Routes } from '@/constants/routes';
import type { ModuleDefinition } from '@/features/_types';
import { redirectPreservingSearch } from '@/features/redirect';
import { ApplicationsRoutes } from './routes';

const definition: ModuleDefinition = {
  name: 'applications',
  order: 70,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          // 旧「应用」一级菜单路径兼容：/applications → /system/apps。
          path: Routes.Applications,
          loader: redirectPreservingSearch(Routes.SystemApps),
        },
        {
          path: Routes.ApplicationsServices,
          loader: redirectPreservingSearch(Routes.SystemServices),
        },
        {
          // /system 为「系统」一级菜单的专区布局（模型 / 集群 / 应用系统）。
          // 模型域仍由 models 模块的 center/layout 独立承载，本布局只做专区入口。
          path: ApplicationsRoutes.System,
          Component: () =>
            import('@/ee/features/system/system-layout').then((m) => ({
              default: m.SystemLayout,
            })),
          children: [
            {
              index: true,
              Component: () => import('@/ee/features/system/landing'),
            },
            {
              path: 'apps',
              Component: () => import('./pages/application-list'),
            },
            {
              path: 'services',
              Component: () => import('./pages/system-services'),
            },
            {
              path: 'cluster',
              Component: () => import('@/ee/features/system/cluster'),
            },
          ],
        },
      ],
    },
  ],
  nav: [
    {
      // 「系统」聚合模型 / 集群 / 应用系统三个专区；pathMap 覆盖 /system 与
      // /models 两棵路由树，使 /models 下顶栏仍高亮「系统」。
      path: ApplicationsRoutes.System,
      labelKey: 'header.system',
      icon: LucideSettings2,
      pathMap: [Routes.System, Routes.Models],
      testId: 'nav-system',
    },
  ],
  i18n: {
    namespaces: ['applications'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;
