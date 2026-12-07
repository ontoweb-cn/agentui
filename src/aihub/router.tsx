// tgc-aihub 门户路由树(aihub.html 独立入口专用)。
//
// 与主 SPA 的关系:主 SPA 经 ee/features/tgc-aihub/manifest.ts 注册同一批
// /aihub/* 路由(页内导航无需换 html);本文件供独立入口直访 /aihub* 使用。
// 两处路由声明需保持同步——增删中心路由时同时改 manifest.ts 与本文件。
//
// 守卫与主入口 routes.tsx 同款:AuthWrapper 包住中心页,
// 子路由(内嵌存量页)在父守卫内渲染,不重复包裹(与 wrapRoutes 语义一致)。
//
// 过渡依赖:标注中心与任务中心页面已分别归属 data 模块与 tgc-aihub/tasks,
// 本文件为兼容独立入口暂跨模块引用;PR D 下线 aihub.html 双入口时整块删除,
// 期间不得在此新增对其它模块页面的引用。

import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, redirect } from 'react-router';

import FallbackComponent from '@/components/fallback-component';
import { Routes } from '@/constants/routes';
import RootLayout from '@/layouts/root-layout';
import AuthWrapper from '@/wrappers/auth';

const LazyCenter = lazy(() => import('@/ee/features/tgc-aihub/pages/center'));
const LazyLauncher = lazy(
  () => import('@/ee/features/tgc-aihub/pages/launcher'),
);
const LazyAgents = lazy(() => import('@/pages/agents'));
const LazyChats = lazy(() => import('@/pages/next-chats'));
const LazyApplicationList = lazy(
  () => import('@/ee/features/applications/pages/application-list'),
);
// B6c：统一任务中心（与主 SPA manifest 的路由声明保持同步）
const LazyTgcTasks = lazy(() => import('@/ee/features/tgc-aihub/tasks'));
// 标注中心（与主 SPA manifest 的路由声明保持同步）
const LazyAnnotationHome = lazy(() => import('@/ee/features/data/annotations/home'));
const LazyAnnotationLayout = lazy(
  () => import('@/ee/features/data/annotations'),
);
const LazyModelCenterLayout = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/layout'),
);
const LazyModelOverview = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/pages/overview'),
);
const LazyMyModels = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/pages/my-models'),
);
const LazyFineTuning = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/pages/fine-tuning'),
);
const LazyModelManagementService = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/pages/management-service'),
);
const LazyModelDeployments = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/service/deployments-page'),
);
const LazyModelRoutes = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/service/routes-page'),
);
const LazyModelProviders = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/service/providers-page'),
);
const LazyInferenceBackends = lazy(
  () =>
    import('@/ee/features/tgc-aihub/model-center/service/inference-backends-page'),
);
const LazyCacheServices = lazy(
  () =>
    import('@/ee/features/tgc-aihub/model-center/service/cache-services-page'),
);
const LazyModelEvaluation = lazy(
  () => import('@/ee/features/tgc-aihub/model-center/pages/evaluation'),
);

// 组件在守卫(element 方式)中挂起时需 Suspense 兜底,与 routes.tsx withLazyRoute 一致
const withSuspense = (node: React.ReactNode) => (
  <Suspense fallback={<FallbackComponent />}>{node}</Suspense>
);

/** 守卫 + 懒加载组合(仅用于带 children 的中心页父路由) */
const guarded = (node: React.ReactNode) => (
  <AuthWrapper>{withSuspense(node)}</AuthWrapper>
);

const leaf = (node: React.ReactNode) => withSuspense(node);

export const portalRouters = createBrowserRouter(
  [
    {
      path: '/',
      Component: RootLayout,
      errorElement: <FallbackComponent />,
      children: [
        {
          path: Routes.AihubPortal,
          loader: () => redirect(Routes.AihubDevCenter),
        },
        {
          path: Routes.AihubDevCenter,
          element: guarded(<LazyCenter />),
          children: [
            { index: true, element: leaf(<LazyLauncher />) },
            { path: 'apps', element: leaf(<LazyAgents />) },
            { path: 'chats', element: leaf(<LazyChats />) },
            { path: 'tasks', element: leaf(<LazyTgcTasks />) },
            { path: 'fine-tuning', element: leaf(<LazyFineTuning />) },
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
              // 标注中心：数据标注 + 多人标注
              path: 'annotations',
              element: leaf(<LazyAnnotationLayout />),
              children: [
                { index: true, element: leaf(<LazyAnnotationHome />) },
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
          element: guarded(<LazyCenter />),
          children: [
            { index: true, element: leaf(<LazyLauncher />) },
            { path: 'management', element: leaf(<LazyApplicationList />) },
          ],
        },
        {
          path: Routes.AihubComponentsCenter,
          element: guarded(<LazyCenter />),
          children: [{ index: true, element: leaf(<LazyLauncher />) }],
        },
        {
          path: Routes.AihubModelsCenter,
          element: guarded(<LazyModelCenterLayout />),
          children: [
            {
              index: true,
              element: <Navigate to={Routes.AihubModelsOverview} replace />,
            },
            { path: 'overview', element: leaf(<LazyModelOverview />) },
            { path: 'my-models', element: leaf(<LazyMyModels />) },
            {
              path: 'fine-tuning',
              loader: () => redirect(Routes.AihubDevFineTuning),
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
                        ? Routes.AihubModelsOverview
                        : Routes.AihubModelsManagementService,
                    );
                  },
                },
                {
                  path: 'service',
                  element: leaf(<LazyModelManagementService />),
                },
                {
                  path: 'deployments',
                  element: leaf(<LazyModelDeployments />),
                },
                {
                  path: 'routes',
                  element: leaf(<LazyModelRoutes />),
                },
                {
                  path: 'providers',
                  element: leaf(<LazyModelProviders />),
                },
                {
                  path: 'inference-backends',
                  element: leaf(<LazyInferenceBackends />),
                },
                {
                  path: 'cache-services',
                  element: leaf(<LazyCacheServices />),
                },
              ],
            },
            { path: 'evaluation', element: leaf(<LazyModelEvaluation />) },
          ],
        },
        // 独立入口不承载主 SPA 功能页:其余路径一律回门户
        {
          path: '*',
          element: <Navigate to={Routes.AihubDevCenter} replace />,
        },
      ],
    },
  ],
  {
    basename: import.meta.env.VITE_BASE_URL || '/',
  },
);
