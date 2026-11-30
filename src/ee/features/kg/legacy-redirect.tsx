import { Navigate, useLocation } from 'react-router';

import { Routes } from '@/constants/routes';

/**
 * 旧 ONTOWEB 运行时插件入口（`/ontoweb`）下线后的一致性跳转（P5）。
 *
 * nginx 已在生产层 302；这里兜底开发服务器与其他部署形态。目标页自带 `KgGate`，
 * 能力关闭时落到引导页而不是 404，因此无需在这里判断 `features.kg`。
 */

export const LEGACY_ONTOWEB_PREFIX = '/ontoweb';

/** `/ontoweb` 或 `/ontoweb/...` → `/knowledge/kg`；其他路径返回 undefined。 */
export function resolveLegacyOntowebTarget(
  pathname: string,
): string | undefined {
  if (
    pathname === LEGACY_ONTOWEB_PREFIX ||
    pathname.startsWith(`${LEGACY_ONTOWEB_PREFIX}/`)
  ) {
    return Routes.KnowledgeKg;
  }
  return undefined;
}

/** 路由元素：保留查询串后重定向。 */
export function LegacyOntowebRedirect() {
  const { pathname, search } = useLocation();
  const target = resolveLegacyOntowebTarget(pathname) ?? Routes.KnowledgeKg;
  return <Navigate to={`${target}${search}`} replace />;
}
