import { Routes } from '@/constants/routes';

/** 应用模块路由路径常量。 */
export const ApplicationsRoutes = {
  System: Routes.System,
  Apps: Routes.SystemApps,
  Services: Routes.SystemServices,
  Cluster: Routes.SystemCluster,
} as const;
