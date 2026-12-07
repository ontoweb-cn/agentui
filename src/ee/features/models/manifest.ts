import { Routes } from '@/constants/routes';
import type { ModuleDefinition } from '@/features/_types';
import { redirect } from 'react-router';

/**
 * 模型域（v0.9 起合并原 tgc-aihub 模型中心）。
 *
 * 整棵 /models 路由树由 center/layout 单一承载：概览 / 模型（我的模型、服务管理、
 * 评测）来自模型中心，资源（资源概览、市场、基准、模型文件、GPU）来自原轻量页。
 * 能力门控仍是 ModelsGate（useModelsAvailability），旧 /aihub/models/* 由
 * tgc-aihub manifest 统一 302 到本树。
 */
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
          Component: () =>
            import('./gate').then((m) => ({ default: m.ModelsGate })),
          authRequired: true,
          children: [
            {
              Component: () => import('./center/layout'),
              children: [
                {
                  index: true,
                  loader: () => redirect(Routes.ModelsOverview),
                },
                {
                  path: 'overview',
                  Component: () => import('./center/pages/overview'),
                },
                {
                  path: 'my-models',
                  Component: () => import('./center/pages/my-models'),
                },
                {
                  path: 'fine-tuning',
                  Component: () => import('./center/pages/fine-tuning'),
                },
                {
                  path: 'evaluation',
                  Component: () => import('./center/pages/evaluation'),
                },
                {
                  // 统一任务中心（原 /aihub/dev/tasks），消费 tgc-aihub-backend。
                  path: 'tasks',
                  Component: () => import('@/ee/features/tasks'),
                },
                {
                  path: 'management/service',
                  Component: () => import('./center/pages/management-service'),
                },
                {
                  path: 'management/deployments',
                  Component: () =>
                    import('./center/service/deployments-page'),
                },
                {
                  path: 'management/routes',
                  Component: () => import('./center/service/routes-page'),
                },
                {
                  path: 'management/providers',
                  Component: () => import('./center/service/providers-page'),
                },
                {
                  path: 'management/inference-backends',
                  Component: () =>
                    import('./center/service/inference-backends-page'),
                },
                {
                  path: 'management/cache-services',
                  Component: () =>
                    import('./center/service/cache-services-page'),
                },
                {
                  // 资源概览：原 models 轻量页的 aistack 资源视角（集群/GPU/实例）。
                  path: 'resources',
                  Component: () =>
                    import('./pages/overview').then((m) => ({
                      default: m.ModelsOverviewPage,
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
  // 一级入口并入「系统」（见 applications manifest 的 nav），此处不再声明。
  i18n: {
    namespaces: ['models'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;
