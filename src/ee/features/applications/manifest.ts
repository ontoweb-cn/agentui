import { LucideSettings2 } from 'lucide-react';

import { Routes } from '@/constants/routes';
import type { ModuleDefinition } from '@/features/_types';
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
          // /applications 为「系统」模块布局：二级菜单「系统服务 / 应用」
          // 与模型域共用同一份 SystemLayout（unified-app-access §2.6）。
          path: ApplicationsRoutes.Applications,
          Component: () =>
            import('@/ee/features/system/system-layout').then((m) => ({
              default: m.SystemLayout,
            })),
          children: [
            {
              index: true,
              Component: () => import('./pages/application-list'),
            },
            {
              path: 'services',
              Component: () => import('./pages/system-services'),
            },
          ],
        },
      ],
    },
  ],
  nav: [
    {
      // 「系统」合并原「应用」与「模型」两个一级入口；pathMap 覆盖两棵路由树，
      // 使 /applications 与 /models 下顶栏都高亮「系统」。
      path: ApplicationsRoutes.Applications,
      labelKey: 'header.system',
      icon: LucideSettings2,
      pathMap: [Routes.Applications, Routes.Models],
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
