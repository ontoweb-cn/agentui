import { Routes } from '@/constants/routes';
import {
  LucideBot,
  LucideBookTemplate,
  LucideBoxes,
  LucideContainer,
  LucideCpu,
  LucideFileStack,
  LucideGauge,
  LucideHardDrive,
  LucideKeyRound,
  LucideLayers3,
  LucideListChecks,
  LucideNetwork,
  LucideRoute,
  LucideServer,
  LucideSlidersHorizontal,
  LucideStore,
  LucideWebhook,
  LucideZap,
  type LucideIcon,
} from 'lucide-react';

export type ModelCenterNavKey =
  | 'overview'
  | 'models'
  | 'myModels'
  | 'management'
  | 'service'
  | 'deployments'
  | 'routes'
  | 'providers'
  | 'inferenceBackends'
  | 'cacheServices'
  | 'evaluation'
  | 'tasks'
  | 'resources'
  | 'market'
  | 'benchmark'
  | 'files'
  | 'gpuInstances'
  | 'gpuInstanceTypes'
  | 'gpuTemplates'
  | 'gpuStorage'
  | 'gpuStorageTypes'
  | 'gpuPublicKeys';

export interface ModelCenterNavNode {
  key: ModelCenterNavKey;
  path?: string;
  labelKey: string;
  icon: LucideIcon;
  children?: ModelCenterNavNode[];
  defaultOpen?: boolean;
  testId: string;
}

/**
 * 模型域侧栏菜单单一真源（v0.9 起由 models 模块承载整棵 /models 路由树）。
 *
 * - 概览 / 模型（我的模型、服务管理、评测）来自原 tgc-aihub 模型中心；
 * - 资源（资源概览、市场、基准、模型文件、GPU 资源）来自原 models 轻量页；
 * - 原 models 的 deployments/routes/providers/backends/kv-cache 五个只读页
 *   与服务管理的对应页重复，已删除，统一走「服务管理」。
 */
export const MODEL_CENTER_NAV: ModelCenterNavNode[] = [
  {
    key: 'overview',
    path: Routes.ModelsOverview,
    labelKey: 'models.center.nav.overview',
    icon: LucideGauge,
    testId: 'model-center-nav-overview',
  },
  {
    key: 'models',
    path: Routes.ModelsMyModels,
    labelKey: 'models.center.nav.models',
    icon: LucideBot,
    defaultOpen: true,
    testId: 'model-center-nav-models',
    children: [
      {
        key: 'myModels',
        path: Routes.ModelsMyModels,
        labelKey: 'models.center.nav.myModels',
        icon: LucideLayers3,
        testId: 'model-center-nav-my-models',
      },
      {
        key: 'management',
        path: Routes.ModelsManagementService,
        labelKey: 'models.center.nav.management',
        icon: LucideLayers3,
        testId: 'model-center-nav-management',
        children: [
          {
            key: 'service',
            path: Routes.ModelsManagementService,
            labelKey: 'models.center.nav.service',
            icon: LucideServer,
            testId: 'model-center-nav-service',
          },
          {
            key: 'deployments',
            path: Routes.ModelsManagementDeployments,
            labelKey: 'models.center.nav.deployments',
            icon: LucideBoxes,
            testId: 'model-center-nav-deployments',
          },
          {
            key: 'routes',
            path: Routes.ModelsManagementRoutes,
            labelKey: 'models.center.nav.routes',
            icon: LucideRoute,
            testId: 'model-center-nav-routes',
          },
          {
            key: 'providers',
            path: Routes.ModelsManagementProviders,
            labelKey: 'models.center.nav.providers',
            icon: LucideWebhook,
            testId: 'model-center-nav-providers',
          },
          {
            key: 'inferenceBackends',
            path: Routes.ModelsManagementInferenceBackends,
            labelKey: 'models.center.nav.inferenceBackends',
            icon: LucideSlidersHorizontal,
            testId: 'model-center-nav-inference-backends',
          },
          {
            key: 'cacheServices',
            path: Routes.ModelsManagementCacheServices,
            labelKey: 'models.center.nav.cacheServices',
            icon: LucideZap,
            testId: 'model-center-nav-cache-services',
          },
        ],
      },
      {
        key: 'evaluation',
        path: Routes.ModelsEvaluation,
        labelKey: 'models.center.nav.evaluation',
        icon: LucideGauge,
        testId: 'model-center-nav-evaluation',
      },
      {
        // 统一任务中心（原 /aihub/dev/tasks），消费 tgc-aihub-backend /api/v1/tasks。
        key: 'tasks',
        path: Routes.ModelsTasks,
        labelKey: 'models.center.nav.tasks',
        icon: LucideListChecks,
        testId: 'model-center-nav-tasks',
      },
    ],
  },
  {
    key: 'resources',
    path: Routes.ModelsResources,
    labelKey: 'models.center.nav.resources',
    icon: LucideHardDrive,
    testId: 'model-center-nav-resources',
    children: [
      {
        key: 'market',
        path: Routes.ModelsServiceMarket,
        labelKey: 'models.nav.market',
        icon: LucideStore,
        testId: 'model-center-nav-market',
      },
      {
        key: 'benchmark',
        path: Routes.ModelsServiceBenchmark,
        labelKey: 'models.nav.benchmark',
        icon: LucideGauge,
        testId: 'model-center-nav-benchmark',
      },
      {
        key: 'files',
        path: Routes.ModelsServiceFiles,
        labelKey: 'models.nav.files',
        icon: LucideFileStack,
        testId: 'model-center-nav-files',
      },
      {
        key: 'gpuInstances',
        path: Routes.ModelsGpuInstances,
        labelKey: 'models.nav.gpuInstances',
        icon: LucideContainer,
        testId: 'model-center-nav-gpu-instances',
      },
      {
        key: 'gpuInstanceTypes',
        path: Routes.ModelsGpuInstanceTypes,
        labelKey: 'models.nav.instanceTypes',
        icon: LucideCpu,
        testId: 'model-center-nav-instance-types',
      },
      {
        key: 'gpuTemplates',
        path: Routes.ModelsGpuTemplates,
        labelKey: 'models.nav.templates',
        icon: LucideBookTemplate,
        testId: 'model-center-nav-templates',
      },
      {
        key: 'gpuStorage',
        path: Routes.ModelsGpuStorage,
        labelKey: 'models.nav.storage',
        icon: LucideHardDrive,
        testId: 'model-center-nav-storage',
      },
      {
        key: 'gpuStorageTypes',
        path: Routes.ModelsGpuStorageTypes,
        labelKey: 'models.nav.storageTypes',
        icon: LucideNetwork,
        testId: 'model-center-nav-storage-types',
      },
      {
        key: 'gpuPublicKeys',
        path: Routes.ModelsGpuPublicKeys,
        labelKey: 'models.nav.publicKeys',
        icon: LucideKeyRound,
        testId: 'model-center-nav-public-keys',
      },
    ],
  },
];

export function filterModelCenterNav(
  nodes: ModelCenterNavNode[],
  canAccess: (key: ModelCenterNavKey) => boolean,
): ModelCenterNavNode[] {
  return nodes.flatMap((node) => {
    const children = node.children
      ? filterModelCenterNav(node.children, canAccess)
      : undefined;
    if (!canAccess(node.key) && (children?.length ?? 0) === 0) return [];
    return [{ ...node, children }];
  });
}

function pathMatches(path: string, pathname: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function findModelCenterActiveTrail(
  nodes: ModelCenterNavNode[],
  pathname: string,
): ModelCenterNavNode[] {
  let best: ModelCenterNavNode[] = [];
  let bestLength = -1;

  const visit = (node: ModelCenterNavNode, trail: ModelCenterNavNode[]) => {
    const nextTrail = [...trail, node];
    if (node.path && pathMatches(node.path, pathname)) {
      if (node.path.length >= bestLength) {
        best = nextTrail;
        bestLength = node.path.length;
      }
    }
    for (const child of node.children ?? []) {
      visit(child, nextTrail);
    }
  };

  for (const node of nodes) visit(node, []);
  return best;
}

export function flattenModelCenterNav(
  nodes: ModelCenterNavNode[],
): ModelCenterNavNode[] {
  return nodes.flatMap((node) => [
    node,
    ...flattenModelCenterNav(node.children ?? []),
  ]);
}
