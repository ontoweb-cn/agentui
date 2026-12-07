import { LucideDatabase } from 'lucide-react';
import { redirect } from 'react-router';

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
              index: true,
              loader: () => redirect(Routes.DataMediaDatasets),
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
      labelKey: 'header.data',
      icon: LucideDatabase,
      order: 95,
      feature: 'aidevops',
      pathMap: [Routes.Data],
      testId: 'nav-data',
    },
  ],
};

export default definition;
