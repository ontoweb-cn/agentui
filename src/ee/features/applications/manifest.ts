import { LucideLayoutGrid } from 'lucide-react';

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
          // /applications 为模块布局(顶部页签「应用 / 系统服务」),
          // index = 应用列表,services = 系统服务配置(unified-app-access §2.6)。
          path: ApplicationsRoutes.Applications,
          Component: () => import('./pages/applications-layout'),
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
      path: ApplicationsRoutes.Applications,
      labelKey: 'header.applications',
      icon: LucideLayoutGrid,
      testId: 'nav-applications',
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
