import { LucideLayoutDashboard } from 'lucide-react';
import { redirect } from 'react-router';

import { Routes } from '@/constants/routes';

import type { ModuleDefinition } from '../_types';
import { redirectPreservingSearch } from '../redirect';

/**
 * 旧门户前缀 /portal/* → /uid/*（保留 query）。
 *
 * 背景：ai.wust.edu.cn 的边缘 ingress 曾把 /portal* 整体路由给旧 HIEDU
 * Portal，与 AgentUI 的门户前缀冲突（刷新/直链 404）。AgentUI 已改用 /uid；
 * ingress 上的 /portal* 规则移除后，本 loader 负责旧书签的 302 兼容。
 */
const redirectLegacyPortal = ({
  request,
  params,
}: {
  request: Request;
  params: Record<string, string | undefined>;
}) => {
  const url = new URL(request.url);
  const rest = params['*'] ?? '';
  return redirect(`${Routes.Portal}${rest ? `/${rest}` : ''}${url.search}`);
};

/**
 * 门户（intellect-uid）：一级菜单「门户」，门户内的二级功能由
 * `src/pages/portal` 布局承载（路由在 `src/routes.tsx` 注册，见
 * docs/analysis/2026-12-05-agentui-uid-portal-integration-design.md §3/§6.1）。
 *
 * 能力门控：nav 声明 `feature: 'intellect-uid'`，仅当
 * `features['intellect-uid'] === true` 时渲染入口（fail-closed）；直连
 * `/uid/*` 由门户布局内的能力/权限门控兜底。
 */
const definition: ModuleDefinition = {
  name: 'uid',
  order: 25,
  enabled: () => true,
  // I1（ui-audit 2026-12-11）：门户页面词条，命名空间 portal.*，深合并核心
  // locales 的 portal 段（nav/tab/myWorkspace 等），词条实体在
  // src/pages/portal/locales/{zh,en}.ts。
  i18n: {
    namespaces: ['portal'],
    lazy: {
      zh: () => import('@/pages/portal/locales/zh'),
      en: () => import('@/pages/portal/locales/en'),
    },
  },
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: Routes.LegacyPortal,
          loader: redirectPreservingSearch(Routes.Portal),
        },
        {
          path: `${Routes.LegacyPortal}/*`,
          loader: redirectLegacyPortal,
        },
      ],
    },
  ],
  nav: [
    {
      path: Routes.Portal,
      labelKey: 'header.portal',
      icon: LucideLayoutDashboard,
      // 「门户」置于全部存量入口之后（资源 order=110）。
      order: 120,
      feature: 'intellect-uid',
      pathMap: [Routes.Portal],
      testId: 'nav-portal',
    },
  ],
};

export default definition;
