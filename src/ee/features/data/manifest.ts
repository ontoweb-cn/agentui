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
              // 「开发」首页常驻：四个专区以卡片列出（智能体常驻，其余按能力
              // 显示），不再按能力自动 redirect——跳去 /models/* 或
              // /knowledge/* 会让「开发」侧栏整体消失，像被踢到别的页面。
              index: true,
              Component: () => import('./landing'),
            },
            {
              // 机器学习专区：先嵌入 aidevops 训练门户，后续迁移为原生页。
              path: 'ml/finetune',
              Component: () => import('./ml/finetune'),
            },
            {
              path: 'ml/evaluation',
              Component: () => import('./ml/evaluation'),
            },
            {
              path: 'media/datasets',
              Component: () => import('./pages/datasets'),
            },
            {
              path: 'media/datasets/new',
              Component: () =>
                import('./datasets/pages/new'),
            },
            {
              path: 'media/datasets/:datasetId/edit',
              Component: () =>
                import('./datasets/pages/edit'),
            },
            {
              path: 'media/datasets/:datasetId',
              Component: () => import('./pages/dataset-detail'),
            },
            {
              path: 'media/datasets/:datasetId/versions',
              Component: () =>
                import('./datasets/pages/versions'),
            },
            {
              path: 'media/datasets/:datasetId/members',
              Component: () =>
                import('./datasets/pages/members'),
            },
            {
              path: 'annotations',
              Component: () =>
                import('./annotations/data/list'),
            },
            {
              path: 'annotations/:datasetId',
              Component: () =>
                import('./annotations/data/workspace'),
            },
            {
              path: 'multi-annotation',
              Component: () =>
                import('./annotations/qa-list'),
            },
            {
              path: 'multi-annotation/new',
              Component: () =>
                import('./annotations/qa-new'),
            },
            {
              path: 'multi-annotation/:id',
              Component: () =>
                import('./annotations/qa-detail'),
            },
            {
              path: 'multi-annotation/:id/annotate',
              Component: () =>
                import('./annotations/qa-annotate'),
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
  i18n: {
    namespaces: ['data'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;
