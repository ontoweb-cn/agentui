import { Routes } from '@/constants/routes';
import type { ModuleDefinition } from '@/features/_types';
import { LucideCpu } from 'lucide-react';
import { redirect } from 'react-router';

const definition: ModuleDefinition = {
  name: 'models',
  order: 95,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: Routes.Models,
          Component: () => import('./gate').then((m) => ({
            default: m.ModelsGate,
          })),
          authRequired: true,
          children: [
            {
              Component: () => import('./layout').then((m) => ({
                default: m.ModelsLayout,
              })),
              children: [
                {
                  index: true,
                  loader: () => redirect(Routes.ModelsOverview),
                },
                {
                  path: 'overview',
                  Component: () =>
                    import('./pages/overview').then((m) => ({
                      default: m.ModelsOverviewPage,
                    })),
                },
                {
                  path: 'service/deployments',
                  Component: () =>
                    import('./pages/list-deployments').then((m) => ({
                      default: m.ModelsDeploymentsPage,
                    })),
                },
                {
                  path: 'service/market',
                  Component: () =>
                    import('./pages/list-market').then((m) => ({
                      default: m.ModelsMarketPage,
                    })),
                },
                {
                  path: 'service/routes',
                  Component: () =>
                    import('./pages/list-routes').then((m) => ({
                      default: m.ModelsRoutesPage,
                    })),
                },
                {
                  path: 'service/providers',
                  Component: () =>
                    import('./pages/list-providers').then((m) => ({
                      default: m.ModelsProvidersPage,
                    })),
                },
                {
                  path: 'service/benchmark',
                  Component: () =>
                    import('./pages/list-benchmark').then((m) => ({
                      default: m.ModelsBenchmarkPage,
                    })),
                },
                {
                  path: 'service/benchmark/:id',
                  Component: () =>
                    import('./pages/detail-benchmark').then((m) => ({
                      default: m.ModelsBenchmarkDetailPage,
                    })),
                },
                {
                  path: 'service/backends',
                  Component: () =>
                    import('./pages/list-backends').then((m) => ({
                      default: m.ModelsBackendsPage,
                    })),
                },
                {
                  path: 'service/kv-cache',
                  Component: () =>
                    import('./pages/list-kv-cache').then((m) => ({
                      default: m.ModelsKvCachePage,
                    })),
                },
                {
                  path: 'service/kv-cache/:id',
                  Component: () =>
                    import('./pages/detail-kv-cache').then((m) => ({
                      default: m.ModelsKvCacheDetailPage,
                    })),
                },
                {
                  path: 'service/modelfiles',
                  Component: () =>
                    import('./pages/list-files').then((m) => ({
                      default: m.ModelsFilesPage,
                    })),
                },
                {
                  path: 'gpu/instances',
                  Component: () =>
                    import('./pages/list-gpu-instances').then((m) => ({
                      default: m.ModelsGpuInstancesPage,
                    })),
                },
                {
                  path: 'gpu/instance-types',
                  Component: () =>
                    import('./pages/list-instance-types').then((m) => ({
                      default: m.ModelsInstanceTypesPage,
                    })),
                },
                {
                  path: 'gpu/templates',
                  Component: () =>
                    import('./pages/list-templates').then((m) => ({
                      default: m.ModelsTemplatesPage,
                    })),
                },
                {
                  path: 'gpu/storage',
                  Component: () =>
                    import('./pages/list-storage').then((m) => ({
                      default: m.ModelsStoragePage,
                    })),
                },
                {
                  path: 'gpu/storage-types',
                  Component: () =>
                    import('./pages/list-storage-types').then((m) => ({
                      default: m.ModelsStorageTypesPage,
                    })),
                },
                {
                  path: 'gpu/public-keys',
                  Component: () =>
                    import('./pages/list-public-keys').then((m) => ({
                      default: m.ModelsPublicKeysPage,
                    })),
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  nav: [
    {
      path: Routes.Models,
      labelKey: 'header.models',
      icon: LucideCpu,
      order: 105,
      feature: 'aistack',
      service: 'aistack',
      pathMap: [Routes.Models],
      testId: 'nav-models',
    },
  ],
  i18n: {
    namespaces: ['models'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;
