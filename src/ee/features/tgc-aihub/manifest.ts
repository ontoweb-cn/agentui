// tgc-aihub(AI 中台门户)编译期 feature。
// 由 features/_registry 双 glob 挂载;共享层不得内联门户专有逻辑。
//
// P1(门户骨架+存量重组):五中心二级菜单=nav.ts entries;
// dev/apps 中心内嵌存量页面组件(仿 tasks hub 复用 @/pages/agents 等),
// 其余入口跳转存量页面。独立入口 aihub.html(src/aihub/)复用同一 pages 树。
// 需求对照：tgc-aihub-web 仓 docs/requirement-mapping.md（唯一事实源，经 sync 脚本发布）。

import { redirect } from 'react-router';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '@/features/_types';

const definition: ModuleDefinition = {
  name: 'tgc-aihub',
  order: 60,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: Routes.AihubPortal,
          loader: () => redirect(Routes.AihubDevCenter),
        },
        {
          path: Routes.AihubDevCenter,
          Component: () => import('./pages/center'),
          children: [
            {
              index: true,
              Component: () => import('./pages/launcher'),
            },
            {
              // 需求「开发中心/我的应用」:内嵌智能体列表页(复用 tasks hub 同款组件)
              path: 'apps',
              Component: () => import('@/pages/agents'),
            },
            {
              // 需求「开发中心/我的应用(对话类)」:内嵌会话列表页
              path: 'chats',
              Component: () => import('@/pages/next-chats'),
            },
            {
              // D12/B6c：统一任务中心（消费 tgc-aihub-backend /api/v1/tasks）
              // 页面自 v0.9 起归属中立层 src/ee/features/tasks。
              path: 'tasks',
              Component: () => import('@/ee/features/tasks'),
            },
            {
              // 模型微调已并入 models 模块（/models/fine-tuning），这里只留 302。
              path: 'fine-tuning',
              loader: () => redirect(Routes.ModelsFineTuning),
            },
            {
              path: 'datasets',
              children: [
                {
                  index: true,
                  loader: () => redirect(Routes.DataMediaDatasets),
                },
                {
                  path: 'new',
                  loader: () => redirect(Routes.DataDatasetNew),
                },
                {
                  path: ':datasetId',
                  loader: ({ params }) =>
                    redirect(`${Routes.DataMediaDatasets}/${params.datasetId}`),
                },
                {
                  path: ':datasetId/versions',
                  loader: ({ params }) =>
                    redirect(
                      `${Routes.DataMediaDatasets}/${params.datasetId}/versions`,
                    ),
                },
                {
                  path: ':datasetId/members',
                  loader: ({ params }) =>
                    redirect(
                      `${Routes.DataMediaDatasets}/${params.datasetId}/members`,
                    ),
                },
              ],
            },
            {
              // 标注中心：数据标注 + 多人标注 + 图谱语料占位
              // 页面自 v0.8 起归属 data 模块（src/ee/features/data/annotations），
              // 此处仅保留 /aihub/dev/annotations 旧入口与下游重定向。
              // 过渡依赖：门户在本 PR 之外不再新增对 data 模块的引用；
              // 旧入口只有登录保护、不受 features.aidevops 门控（与「开发→数据」
              // 菜单语义不一致），PR D 统一改为 302 到 /data/* 后整块删除。
              path: 'annotations',
              Component: () => import('@/ee/features/data/annotations'),
              children: [
                {
                  index: true,
                  Component: () => import('@/ee/features/data/annotations/home'),
                },
                {
                  path: 'data',
                  loader: () => redirect(Routes.DataAnnotations),
                },
                {
                  path: 'data/:datasetId',
                  loader: ({ params }) =>
                    redirect(`${Routes.DataAnnotations}/${params.datasetId}`),
                },
                {
                  path: 'multi',
                  loader: () => redirect(Routes.DataMultiAnnotations),
                },
                {
                  path: 'multi/new',
                  loader: () => redirect(`${Routes.DataMultiAnnotations}/new`),
                },
                {
                  path: 'multi/:id',
                  loader: ({ params }) =>
                    redirect(`${Routes.DataMultiAnnotations}/${params.id}`),
                },
                {
                  path: 'multi/:id/annotate',
                  loader: ({ params }) =>
                    redirect(
                      `${Routes.DataMultiAnnotations}/${params.id}/annotate`,
                    ),
                },
                {
                  path: 'qa',
                  loader: () => redirect(Routes.DataMultiAnnotations),
                },
                {
                  path: 'qa/new',
                  loader: () => redirect(`${Routes.DataMultiAnnotations}/new`),
                },
                {
                  path: 'qa/:id',
                  loader: ({ params }) =>
                    redirect(`${Routes.DataMultiAnnotations}/${params.id}`),
                },
                {
                  path: 'qa/:id/annotate',
                  loader: ({ params }) =>
                    redirect(
                      `${Routes.DataMultiAnnotations}/${params.id}/annotate`,
                    ),
                },
              ],
            },
          ],
        },
        {
          path: Routes.AihubAppsCenter,
          Component: () => import('./pages/center'),
          children: [
            {
              index: true,
              Component: () => import('./pages/launcher'),
            },
            {
              // 需求「应用中心/应用管理」:内嵌应用列表页
              path: 'management',
              Component: () =>
                import('@/ee/features/applications/pages/application-list'),
            },
          ],
        },
        {
          path: Routes.AihubComponentsCenter,
          Component: () => import('./pages/center'),
          children: [
            {
              index: true,
              Component: () => import('./pages/launcher'),
            },
          ],
        },
        {
          // 模型中心自 v0.9 起归属 models 模块（src/ee/features/models/center，
          // 路由 /models/*）。此处只保留旧深链的 302，页面与布局不再引用。
          path: Routes.AihubModelsCenter,
          children: [
            {
              index: true,
              loader: () => redirect(Routes.ModelsOverview),
            },
            {
              path: 'overview',
              loader: () => redirect(Routes.ModelsOverview),
            },
            {
              path: 'my-models',
              loader: () => redirect(Routes.ModelsMyModels),
            },
            {
              path: 'fine-tuning',
              loader: () => redirect(Routes.ModelsFineTuning),
            },
            {
              path: 'management',
              children: [
                {
                  index: true,
                  loader: ({ request }) => {
                    const tab = new URL(request.url).searchParams.get('tab');
                    return redirect(
                      tab === 'overview'
                        ? Routes.ModelsOverview
                        : Routes.ModelsManagementService,
                    );
                  },
                },
                {
                  path: 'service',
                  loader: () => redirect(Routes.ModelsManagementService),
                },
                {
                  path: 'deployments',
                  loader: () => redirect(Routes.ModelsManagementDeployments),
                },
                {
                  path: 'routes',
                  loader: () => redirect(Routes.ModelsManagementRoutes),
                },
                {
                  path: 'providers',
                  loader: () => redirect(Routes.ModelsManagementProviders),
                },
                {
                  path: 'inference-backends',
                  loader: () =>
                    redirect(Routes.ModelsManagementInferenceBackends),
                },
                {
                  path: 'cache-services',
                  loader: () => redirect(Routes.ModelsManagementCacheServices),
                },
              ],
            },
            {
              path: 'evaluation',
              loader: () => redirect(Routes.ModelsEvaluation),
            },
          ],
        },
      ],
    },
  ],
  i18n: {
    namespaces: ['tgcAihub'],
    lazy: {
      zh: () => import('./locales/zh'),
      en: () => import('./locales/en'),
    },
  },
};

export default definition;
