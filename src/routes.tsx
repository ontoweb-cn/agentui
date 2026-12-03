import { lazy, memo, Suspense } from 'react';
import {
  createBrowserRouter,
  Navigate,
  redirect,
  type RouteObject,
} from 'react-router';
import FallbackComponent from './components/fallback-component';
import { LegacyOntowebRedirect } from './ee/features/kg/legacy-redirect';
import { collectRoutes } from './features/_registry';
import type { LazyRouteConfig } from './features/_types';
import { IS_ENTERPRISE } from './pages/admin/utils';
import authorizationUtil from './utils/authorization-util';
import AuthWrapper from './wrappers/auth';
// spec-010 v8 B-6 (P3-m3):WizardGuard 路由守卫,首次安装时重定向到 /wizard
import WizardGuard from './wrappers/wizard-guard';
// Routes enum 抽取到无副作用模块，供 routes.tsx 内部及外部模块使用。
// 优先从 @/constants/routes import 可避免触发 createBrowserRouter 副作用。
import { Routes } from './constants/routes';

// Re-export 保持向后兼容：现有代码 `import { Routes } from '@/routes'` 仍可工作。
export { Routes };

const defaultRouteFallback = (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-[1px]">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-white/70 border-t-transparent" />
  </div>
);

const withLazyRoute = (
  importer: () => Promise<{ default: React.ComponentType<any> }>,
  fallback: React.ReactNode = defaultRouteFallback,
) => {
  const LazyComponent = lazy(importer);
  const Wrapped: React.FC<any> = (props) => (
    <Suspense fallback={fallback}>
      <LazyComponent {...props} />
    </Suspense>
  );
  Wrapped.displayName = `LazyRoute(${
    (LazyComponent as unknown as React.ComponentType<any>).displayName ||
    LazyComponent.name ||
    'Component'
  })`;
  // 始终返回带 Suspense 边界的 Wrapped 组件。
  // 之前开发模式下返回裸 LazyComponent 是为了 why-did-you-render 兼容,
  // 但 why-did-you-render 已禁用(与 React Router 7 不兼容),且裸 lazy
  // 组件在 AuthWrapper(element 方式)中挂起时无 Suspense 兜底,导致
  // React Router 抛出 "component suspended during synchronous input
  // response" 错误并回退导航。
  return memo(Wrapped);
};

const routeConfigOptions = [
  {
    path: '/login',
    Component: () => import('@/pages/login-next'),
    layout: false,
    // 首次安装（needsSetup=true）时必须停在 /wizard，不能落到邮箱登录页。
    // 只挂 WizardGuard、不挂 AuthWrapper —— 登录页本身就是未登录态入口，
    // 再包一层认证守卫会被弹回自己。
    wizardGuard: true,
  },
  {
    path: '/login-next',
    Component: () => import('@/pages/login-next'),
    layout: false,
    wizardGuard: true,
  },
  {
    // spec-010 v8 B-6: Wizard 首次安装向导(不经过 AuthWrapper,首次安装无 admin token)。
    // T2.5:向导属 agentui 私有内容,迁入 ee overlay(src/ee/pages/wizard)。
    path: Routes.Wizard,
    Component: () => import('@/ee/pages/wizard'),
    layout: false,
  },
  {
    path: '/document/:id',
    Component: () => import('@/pages/document-viewer'),
    layout: false,
  },
  {
    // P5：旧 ONTOWEB 运行时插件入口下线，深链统一跳到内置模块。
    // 路由层兜底（nginx 已 302，开发服务器/其他部署走此处）；目标页自带 KgGate，
    // 能力关闭时落到引导页而非 404。
    path: '/ontoweb',
    element: <LegacyOntowebRedirect />,
    layout: false,
  },
  {
    path: '/ontoweb/*',
    element: <LegacyOntowebRedirect />,
    layout: false,
  },
  {
    path: '/*',
    Component: () => import('@/pages/404'),
    layout: false,
  },
  {
    path: Routes.Root,
    layout: false,
    Component: () => import('@/layouts/root-layout'),
    loader: ({ request }: { request: Request }) => {
      const url = new URL(request.url);
      const auth = url.searchParams.get('auth');
      if (auth) {
        authorizationUtil.setAuthorization(auth);
        url.searchParams.delete('auth');
        return redirect(`${url.pathname}${url.search}`);
      }
      return null;
    },
    children: [
      {
        path: Routes.Root,
        Component: () => import('@/pages/home'),
        authRequired: true,
      },
    ],
  },
  {
    path: Routes.Root,
    Component: () => import('@/layouts/root-layout'),
    authRequired: true,
    children: [
      {
        path: Routes.UserSetting,
        Component: () => import('@/pages/user-setting'),
        layout: false,
        children: [
          {
            path: Routes.UserSetting,
            element: (
              <Navigate to={`/user-setting${Routes.DataSource}`} replace />
            ),
          },
          {
            path: `${Routes.UserSetting}/profile`,
            Component: () => import('@/pages/user-setting/profile'),
          },
          /*
          {
            path: `${Routes.UserSetting}/locale`,
            Component: () => import('@/pages/user-setting/setting-locale'),
          },
          */
          {
            path: `${Routes.UserSetting}/model`,
            Component: () => import('@/pages/user-setting/setting-model'),
          },
          {
            path: `${Routes.UserSetting}/team`,
            Component: () => import('@/pages/user-setting/setting-team'),
          },
          {
            path: `${Routes.UserSetting}${Routes.Api}`,
            Component: () => import('@/pages/user-setting/setting-api'),
          },
          {
            path: `${Routes.UserSetting}${Routes.Mcp}`,
            Component: () => import('@/pages/user-setting/mcp'),
          },

          {
            path: `${Routes.UserSetting}${Routes.DataSource}`,
            Component: () => import('@/pages/user-setting/data-source'),
          },
          {
            path: `${Routes.UserSetting}${Routes.KnowledgeService}`,
            Component: () => import('@/pages/user-setting/knowledge-service'),
          },
          {
            path: `${Routes.UserSetting}${Routes.ChatChannel}`,
            Component: () => import('@/pages/user-setting/chat-channel'),
          },
          {
            // 统一认证内置页：仅能力开启时侧栏可见；路由常驻，页面内做能力/权限门控。
            path: `${Routes.UserSetting}${Routes.IntellectAuth}`,
            Component: () => import('@/pages/user-setting/intellect-auth'),
            children: [
              {
                index: true,
                element: (
                  <Navigate
                    to={`${Routes.UserSetting}${Routes.IntellectAuthOverview}`}
                    replace
                  />
                ),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthOverview}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/overview'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthUnits}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/units'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthRoles}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/roles'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthApps}`,
                Component: () => import('@/pages/user-setting/intellect-auth/apps'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthApps}/:code`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/app-detail'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthProjects}/:id`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/project-detail'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthPersons}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/persons'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthPersonCreate}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/person-create'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthPersons}/:id`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/person-detail'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthProjects}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/projects'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthClasses}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/classes'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthDicts}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/dicts'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthJobs}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/jobs'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthReconcile}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/reconcile'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthAuditLogs}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/audit-logs'),
              },
              {
                path: `${Routes.UserSetting}${Routes.IntellectAuthImports}`,
                Component: () =>
                  import('@/pages/user-setting/intellect-auth/imports'),
              },
            ],
          },
        ],
      },
      {
        path: `${Routes.UserSetting}${Routes.DataSource}${Routes.DataSourceDetailPage}`,
        layout: false,
        Component: () =>
          import('@/pages/user-setting/data-source/data-source-detail-page'),
      },
    ],
  },
  {
    path: `${Routes.DataflowResult}`,
    Component: () => import('@/pages/dataflow-result'),
    authRequired: true,
  },
  {
    path: Routes.Chunk,
    authRequired: true,
    children: [
      {
        path: `${Routes.Chunk}`,
        Component: () => import('@/pages/chunk'),
      },
      {
        path: `${Routes.ParsedResult}/chunks`,
        Component: () =>
          import('@/pages/chunk/parsed-result/add-knowledge/components/knowledge-chunk'),
      },
      {
        path: `${Routes.ChunkResult}/:id`,
        Component: () => import('@/pages/chunk/chunk-result'),
      },
      {
        path: `${Routes.ResultView}/:id`,
        Component: () => import('@/pages/chunk/result-view'),
      },
    ],
  },
  {
    path: Routes.Admin,
    Component: () => import('@/pages/admin/layouts/root-layout'),
    children: [
      {
        path: Routes.Admin,
        Component: () => import('@/pages/admin/login'),
      },
      {
        path: Routes.Admin,
        Component: () => import('@/pages/admin/layouts/authorized-layout'),
        children: [
          {
            path: `${Routes.AdminUserManagement}/:id`,
            Component: () => import('@/pages/admin/user-detail'),
          },
          {
            Component: () => import('@/pages/admin/layouts/navigation-layout'),
            children: [
              {
                path: Routes.AdminServices,
                Component: () => import('@/pages/admin/service-status'),
              },
              {
                path: Routes.AdminUserManagement,
                Component: () => import('@/pages/admin/users'),
              },
              {
                path: Routes.AdminSandboxSettings,
                Component: () => import('@/pages/admin/sandbox-settings'),
              },
              {
                path: Routes.AdminRuntimeConfig,
                Component: () => import('@/pages/admin/runtime-config'),
              },
              // Multi-Harness P2 (US3):Harness 后端配置 Admin 页面 → ee overlay(T2.5)。
              {
                path: Routes.AdminHarnessBackends,
                Component: () => import('@/ee/pages/harness-backends'),
              },
              {
                path: Routes.AdminPlatformCatalog,
                Component: () => import('@/pages/admin/platform-catalog'),
              },
              // wizard-sso-followup(A7):统一认证运行时配置 → ee overlay(T2.5)。
              {
                path: Routes.AdminSsoSettings,
                Component: () => import('@/ee/pages/sso-settings'),
              },
              // Multi-Harness P5 (US1/US2/US3):Team/Project/Tenant-binding Admin 页面。
              {
                path: Routes.AdminTeams,
                Component: () => import('@/pages/admin/teams'),
              },
              {
                path: Routes.AdminProjects,
                Component: () => import('@/pages/admin/projects'),
              },
              {
                path: Routes.AdminTenantBindings,
                Component: () => import('@/ee/pages/tenant-bindings'),
              },
              ...(IS_ENTERPRISE
                ? [
                    {
                      path: Routes.AdminWhitelist,
                      Component: () => import('@/pages/admin/whitelist'),
                    },
                    {
                      path: Routes.AdminInvites,
                      Component: () => import('@/pages/admin/invites'),
                    },
                    {
                      path: Routes.AdminRoles,
                      Component: () => import('@/pages/admin/roles'),
                    },
                    {
                      path: Routes.AdminMonitoring,
                      Component: () => import('@/pages/admin/monitoring'),
                    },
                  ]
                : []),
            ],
          },
        ],
      },
    ],
  } satisfies LazyRouteConfig,
];

const wrapRoutes = (
  routes: LazyRouteConfig[],
  parentAuthRequired?: boolean,
  parentHasAuthWrapper = false,
): RouteObject[] =>
  routes.map((item) => {
    const { Component, children, authRequired, wizardGuard, ...rest } = item;
    const next: RouteObject = { ...rest, errorElement: <FallbackComponent /> };
    // 子路由继承父路由的 authRequired(除非显式覆盖)
    const needAuth = authRequired ?? parentAuthRequired;
    // 父路由已有 AuthWrapper 时,子路由渲染在父 Outlet 中已被守卫,无需重复包裹。
    // 避免嵌套 AuthWrapper 导致额外的 useAuth/probe 订阅与冗余渲染。
    const shouldWrap = needAuth && !parentHasAuthWrapper;
    if (Component) {
      const LazyComp = withLazyRoute(Component);
      if (shouldWrap) {
        // spec-010 v8 B-6 (P3-m3):WizardGuard 在 AuthWrapper 之前执行,
        // 首次安装(needsSetup=true)时重定向到 /wizard,不进入认证流程
        next.element = (
          <WizardGuard>
            <AuthWrapper>
              <LazyComp />
            </AuthWrapper>
          </WizardGuard>
        );
      } else if (wizardGuard) {
        // 只需防「首次安装掉进登录页」的公开路由（/login、/login-next）：
        // 挂 WizardGuard 但不挂 AuthWrapper。二者正交，见 LazyRouteConfig.wizardGuard。
        next.element = (
          <WizardGuard>
            <LazyComp />
          </WizardGuard>
        );
      } else {
        next.Component = LazyComp;
      }
    }
    if (children) {
      // 仅当本路由实际被 AuthWrapper 包裹(有 Component + shouldWrap)时,
      // 才告知子路由父已有守卫,避免子路由重复包裹
      next.children = wrapRoutes(
        children,
        needAuth,
        shouldWrap && !!Component,
      );
    }
    return next;
  });

const featureRoutes = collectRoutes().map((route) => ({
  ...route,
  authRequired: true,
}));

/**
 * 合并所有 path: '/' 的根路由为单个路由,避免多模块各自定义根路由导致子路由无法匹配。
 *
 * React Router 匹配 URL 时,对于多个同 path 的父路由只会查找第一个匹配父路由的
 * children。6 个 feature 模块(agents/memories/files/chats/datasets/searches)
 * 各自定义 path: '/' 父路由,导致后续模块的子路由(如 /agents)无法被匹配,
 * 回退到 /* 404 兜底。
 *
 * 合并策略:保留首个根路由的 loader(处理 ?auth= query param),将所有根路由的
 * children 合并;authRequired 取真值优先(任意根路由需要认证则合并后也需要)。
 */
function mergeRootRoutes(routes: LazyRouteConfig[]): LazyRouteConfig[] {
  const rootIndices: number[] = [];
  for (let i = 0; i < routes.length; i++) {
    if (routes[i].path === Routes.Root) {
      rootIndices.push(i);
    }
  }

  if (rootIndices.length <= 1) {
    return routes;
  }

  const firstRoot = routes[rootIndices[0]];
  const mergedChildren: LazyRouteConfig[] = [];
  let authRequired = false;

  for (const idx of rootIndices) {
    const route = routes[idx];
    if (route.children) {
      mergedChildren.push(...route.children);
    }
    if (route.authRequired) {
      authRequired = true;
    }
  }

  const result: LazyRouteConfig[] = [];
  let mergedInserted = false;
  for (let i = 0; i < routes.length; i++) {
    if (rootIndices.includes(i)) {
      if (!mergedInserted) {
        result.push({
          ...firstRoot,
          children: mergedChildren,
          authRequired: authRequired || firstRoot.authRequired,
        });
        mergedInserted = true;
      }
    } else {
      result.push(routes[i]);
    }
  }

  return result;
}

const mergedRouteInput = mergeRootRoutes([...routeConfigOptions, ...featureRoutes]);
const routeConfig = wrapRoutes(mergedRouteInput);

const routers = createBrowserRouter(routeConfig, {
  basename: import.meta.env.VITE_BASE_URL || '/',
});

export { routers };
