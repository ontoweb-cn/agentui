import { LucideHammer } from 'lucide-react';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '@/features/_types';

const definition: ModuleDefinition = {
  name: 'data',
  order: 94,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: Routes.Data,
          Component: () => import('./layout'),
          children: [
            {
              // 落点按能力选择（数据集 → 模型微调 → 知识图谱 → 智能体），
              // 不能无条件 redirect 到数据集页：aidevops 未启用时该页会被
              // BFF 503 拦下，而「开发」一级入口是常驻的。
              index: true,
              Component: () => import('./index-redirect'),
            },
            {
              path: 'media/datasets',
              Component: () => import('./pages/datasets'),
            },
            {
              path: 'media/datasets/new',
              Component: () =>
                import('@/ee/features/tgc-aihub/datasets/pages/new'),
            },
            {
              path: 'media/datasets/:datasetId/edit',
              Component: () =>
                import('@/ee/features/tgc-aihub/datasets/pages/edit'),
            },
            {
              path: 'media/datasets/:datasetId',
              Component: () => import('./pages/dataset-detail'),
            },
            {
              path: 'media/datasets/:datasetId/versions',
              Component: () =>
                import('@/ee/features/tgc-aihub/datasets/pages/versions'),
            },
            {
              path: 'media/datasets/:datasetId/members',
              Component: () =>
                import('@/ee/features/tgc-aihub/datasets/pages/members'),
            },
            {
              path: 'annotations',
              Component: () =>
                import('@/ee/features/tgc-aihub/annotations/data/list'),
            },
            {
              path: 'annotations/:datasetId',
              Component: () =>
                import('@/ee/features/tgc-aihub/annotations/data/workspace'),
            },
            {
              path: 'multi-annotation',
              Component: () =>
                import('@/ee/features/tgc-aihub/annotations/qa-list'),
            },
            {
              path: 'multi-annotation/new',
              Component: () =>
                import('@/ee/features/tgc-aihub/annotations/qa-new'),
            },
            {
              path: 'multi-annotation/:id',
              Component: () =>
                import('@/ee/features/tgc-aihub/annotations/qa-detail'),
            },
            {
              path: 'multi-annotation/:id/annotate',
              Component: () =>
                import('@/ee/features/tgc-aihub/annotations/qa-annotate'),
            },
            {
              path: 'metadata/tables',
              Component: () => import('./pages/metadata-tables'),
            },
            {
              path: 'metadata/metrics',
              Component: () => import('./pages/metadata-metrics'),
            },
            {
              path: 'metadata/dimensions',
              Component: () => import('./pages/metadata-dimensions'),
            },
            {
              path: 'metadata/:domain/:id',
              Component: () => import('./pages/metadata-detail'),
            },
          ],
        },
      ],
    },
  ],
  nav: [
    {
      path: Routes.Data,
      labelKey: 'header.dev',
      icon: LucideHammer,
      order: 95,
      // 「开发」一级入口常驻：侧栏各组按能力单独门控（机器学习=aistack、
      // 知识图谱=kg、数据=aidevops），不随 aidevops 整体隐藏。
      pathMap: [Routes.Data],
      testId: 'nav-dev',
    },
  ],
};

export default definition;
