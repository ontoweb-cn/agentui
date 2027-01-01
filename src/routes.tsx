import { lazy, memo, Suspense } from 'react';
import {
  createBrowserRouter,
  Navigate,
  redirect,
  useLocation,
  type RouteObject,
} from 'react-router';
import FallbackComponent from './components/fallback-component';
import { LegacyOntowebRedirect } from './ee/features/kg/legacy-redirect';
import { collectRoutes } from './features/_registry';
import type { LazyRouteConfig } from './features/_types';
import { IS_ENTERPRISE } from './pages/admin/utils';
import PortalMigrated from './pages/portal/migrated';
import { LEGACY_TAB_REDIRECTS } from './pages/portal/nav-groups';
import authorizationUtil from './utils/authorization-util';
import AuthWrapper from './wrappers/auth';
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

/**
 * 旧 `/user-setting` 前缀 302 兼容（2026-12-19 路由改名为 `/setting` 后的书签/
 * 外部直链兜底）。保留子路径与查询串；目标路由自带鉴权，未登录会被 AuthWrapper
 * 接去登录页。
 */
function LegacyUserSettingRedirect() {
  const { pathname, search } = useLocation();
  const target = pathname.replace(
    /^\/user-setting(?=\/|$)/,
    Routes.UserSetting,
  );
  return <Navigate to={`${target}${search}`} replace />;
}

const routeConfigOptions = [
  {
    path: '/login',
    Component: () => import('@/pages/login-next'),
    layout: false,
  },
  {
    path: '/login-next',
    Component: () => import('@/pages/login-next'),
    layout: false,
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
    // 旧 /user-setting 前缀 302 兼容（改名 /setting 后书签/外部直链兜底）。
    path: '/user-setting',
    element: <LegacyUserSettingRedirect />,
    layout: false,
  },
  {
    path: '/user-setting/*',
    element: <LegacyUserSettingRedirect />,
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
              <Navigate
                to={`${Routes.UserSetting}${Routes.DataSource}`}
                replace
              />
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
            // Phase 2 U11（2026-01-01）：团队/成员管理已由 UID 门户接管，
            // 旧路径给出迁移提示后自动跳转门户人员管理。
            path: `${Routes.UserSetting}/team`,
            element: (
              <PortalMigrated to={`${Routes.PortalOrgPeople}?tab=persons`} />
            ),
          },
          // setting-api（API 令牌页）已随 system tokens 面退役移除（D-PYF-05，
          // pyexit-final 2026-12-12）：rag-go W6 删 tokens 面后该页 404。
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
            path: `${Routes.UserSetting}${Routes.SensitiveWords}`,
            Component: () => import('@/pages/user-setting/sensitive-words'),
          },
          {
            path: `${Routes.UserSetting}${Routes.GrowthRecords}`,
            Component: () => import('@/pages/user-setting/growth-records'),
          },
          {
            path: `${Routes.UserSetting}${Routes.AccessLogs}`,
            Component: () => import('@/pages/user-setting/access-logs'),
          },
          {
            path: `${Routes.UserSetting}${Routes.ChatChannel}`,
            Component: () => import('@/pages/user-setting/chat-channel'),
          },
        ],
      },
      {
        // 门户（intellect-uid 能力）：一级菜单 /uid，二级功能由门户内布局承载。
        // 不使用 /portal：该前缀被 ai.wust.edu.cn 边缘 ingress 路由给旧 HIEDU Portal。
        // 路由常驻，页面内做能力/权限门控（fail-closed）。
        path: Routes.Portal,
        Component: () => import('@/pages/portal'),
        authRequired: true,
        children: [
          {
            index: true,
            element: <Navigate to={Routes.PortalDashboard} replace />,
          },
          {
            path: Routes.PortalDashboard,
            Component: () => import('@/pages/portal/dashboard'),
          },
          {
            // 管理菜单三分组（门户 D5 后续）：组内 TAB 由 ?tab= 承载。
            path: Routes.PortalSettings,
            Component: () => import('@/pages/portal/settings'),
          },
          {
            path: Routes.PortalOrgPeople,
            Component: () => import('@/pages/portal/org-people'),
          },
          {
            path: Routes.PortalOps,
            Component: () => import('@/pages/portal/operations'),
          },
          // 十一条旧管理列表路径 302 到分组页对应 TAB（门户 D5 后续；导入导出
          // 并入运行维护后其独立入口 /uid/imports 同样 302）。映射单一源
          // nav-groups.LEGACY_TAB_REDIRECTS，本处不再逐条注释；速查：
          //   apps/dicts/smtp-settings → /uid/settings?tab=apps|dicts|smtp
          //   roles/units/persons/classes → /uid/org?tab=roles|units|persons|classes
          //   jobs/reconcile/audit-logs/imports → /uid/ops?tab=jobs|reconcile|auditLogs|imports
          // 新建/详情路由（persons/new、persons/:id、roles/:code、apps/:code）
          // 不在映射内，仍走原路径。
          ...LEGACY_TAB_REDIRECTS.map(({ from, to }) => ({
            path: from,
            loader: () => redirect(to),
          })),
          {
            path: Routes.PortalRoleDetail,
            Component: () => import('@/pages/portal/role-detail'),
          },
          {
            path: `${Routes.PortalApps}/:code`,
            Component: () => import('@/pages/portal/app-detail'),
          },
          {
            // 「项目与邀请」已迁到开发专区（/dev/projects），旧路径保留 302。
            path: Routes.PortalProjects,
            loader: () => redirect(Routes.DevProjects),
          },
          {
            path: `${Routes.PortalProjects}/:id`,
            loader: ({
              params,
            }: {
              params: Record<string, string | undefined>;
            }) => redirect(`${Routes.DevProjects}/${params.id}`),
          },
          {
            path: Routes.PortalPersonCreate,
            Component: () => import('@/pages/portal/person-create'),
          },
          {
            path: `${Routes.PortalPersons}/:id`,
            Component: () => import('@/pages/portal/person-detail'),
          },
          {
            path: Routes.PortalProfile,
            Component: () => import('@/pages/portal/profile'),
          },
          {
            path: Routes.PortalMyWorkspace,
            Component: () => import('@/pages/portal/my-workspace'),
          },
          {
            path: Routes.PortalMyMemberships,
            Component: () => import('@/pages/portal/my-memberships'),
          },
          {
            path: Routes.PortalMyInvitations,
            Component: () => import('@/pages/portal/my-invitations'),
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
            // Phase 2 U11: 身份用户详情已迁 UID 门户（/uid/persons/:id）。
            path: `${Routes.AdminUserManagement}/:id`,
            element: (
              <PortalMigrated to={`${Routes.PortalOrgPeople}?tab=persons`} />
            ),
          },
          {
            Component: () => import('@/pages/admin/layouts/navigation-layout'),
            children: [
              {
                path: Routes.AdminServices,
                Component: () => import('@/pages/admin/service-status'),
              },
              {
                // Phase 2 U11: 用户管理已由 UID 门户接管。
                path: Routes.AdminUserManagement,
                element: (
                  <PortalMigrated
                    to={`${Routes.PortalOrgPeople}?tab=persons`}
                  />
                ),
              },
              // 知识「文件」共享范围切片 4（R6-FS-09）：管理端共享审计。
              {
                path: Routes.AdminFileShares,
                Component: () => import('@/pages/admin/file-shares'),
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
              // Phase 2 U11: teams/projects 已迁 UID 门户（人员/单位）与开发专区。
              {
                path: Routes.AdminTeams,
                element: (
                  <PortalMigrated
                    to={`${Routes.PortalOrgPeople}?tab=persons`}
                  />
                ),
              },
              {
                path: Routes.AdminProjects,
                element: <PortalMigrated to={Routes.DevProjects} />,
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
    const { Component, children, authRequired, ...rest } = item;
    const next: RouteObject = { ...rest, errorElement: <FallbackComponent /> };
    // 子路由继承父路由的 authRequired(除非显式覆盖)
    const needAuth = authRequired ?? parentAuthRequired;
    // 父路由已有 AuthWrapper 时,子路由渲染在父 Outlet 中已被守卫,无需重复包裹。
    // 避免嵌套 AuthWrapper 导致额外的 useAuth/probe 订阅与冗余渲染。
    const shouldWrap = needAuth && !parentHasAuthWrapper;
    if (Component) {
      const LazyComp = withLazyRoute(Component);
      if (shouldWrap) {
        next.element = (
          <AuthWrapper>
            <LazyComp />
          </AuthWrapper>
        );
      } else {
        next.Component = LazyComp;
      }
    }
    if (children) {
      // 仅当本路由实际被 AuthWrapper 包裹(有 Component + shouldWrap)时,
      // 才告知子路由父已有守卫,避免子路由重复包裹
      next.children = wrapRoutes(children, needAuth, shouldWrap && !!Component);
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

const mergedRouteInput = mergeRootRoutes([
  ...routeConfigOptions,
  ...featureRoutes,
]);
const routeConfig = wrapRoutes(mergedRouteInput);

const routers = createBrowserRouter(routeConfig, {
  basename: import.meta.env.VITE_BASE_URL || '/',
});

export { routers };
