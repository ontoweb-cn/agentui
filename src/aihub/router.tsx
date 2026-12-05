// tgc-aihub 门户路由树(aihub.html 独立入口专用)。
//
// 与主 SPA 的关系:主 SPA 经 ee/features/tgc-aihub/manifest.ts 注册同一批
// /aihub/* 路由(页内导航无需换 html);本文件供独立入口直访 /aihub* 使用。
// 两处路由声明需保持同步——增删中心路由时同时改 manifest.ts 与本文件。
//
// 守卫与主入口 routes.tsx 同款:WizardGuard > AuthWrapper 包住中心页,
// 子路由(内嵌存量页)在父守卫内渲染,不重复包裹(与 wrapRoutes 语义一致)。

import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, redirect } from 'react-router';

import FallbackComponent from '@/components/fallback-component';
import { Routes } from '@/constants/routes';
import RootLayout from '@/layouts/root-layout';
import AuthWrapper from '@/wrappers/auth';
import WizardGuard from '@/wrappers/wizard-guard';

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
// D39-A/F0：标注中心（与主 SPA manifest 的路由声明保持同步）
const LazyAnnotationHome = lazy(
  () => import('@/ee/features/tgc-aihub/annotations/home'),
);
const LazyAnnotationList = lazy(
  () => import('@/ee/features/tgc-aihub/annotations/qa-list'),
);
const LazyAnnotationNew = lazy(
  () => import('@/ee/features/tgc-aihub/annotations/qa-new'),
);
const LazyAnnotationDetail = lazy(
  () => import('@/ee/features/tgc-aihub/annotations/qa-detail'),
);
const LazyAnnotationAnnotate = lazy(
  () => import('@/ee/features/tgc-aihub/annotations/qa-annotate'),
);
const LazyAnnotationLayout = lazy(
  () => import('@/ee/features/tgc-aihub/annotations'),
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
  <WizardGuard>
    <AuthWrapper>{withSuspense(node)}</AuthWrapper>
  </WizardGuard>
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
              // D39-A/F0：标注中心（QA 轨）
              path: 'annotations',
              element: leaf(<LazyAnnotationLayout />),
              children: [
                { index: true, element: leaf(<LazyAnnotationHome />) },
                { path: 'qa', element: leaf(<LazyAnnotationList />) },
                { path: 'qa/new', element: leaf(<LazyAnnotationNew />) },
                { path: 'qa/:id', element: leaf(<LazyAnnotationDetail />) },
                {
                  path: 'qa/:id/annotate',
                  element: leaf(<LazyAnnotationAnnotate />),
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
