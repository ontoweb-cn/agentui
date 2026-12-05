import { Routes } from '@/constants/routes';
import {
  LucideBot,
  LucideBoxes,
  LucideGauge,
  LucideLayers3,
  LucideRoute,
  LucideServer,
  LucideSlidersHorizontal,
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
  | 'evaluation';

export interface ModelCenterNavNode {
  key: ModelCenterNavKey;
  path?: string;
  labelKey: string;
  icon: LucideIcon;
  children?: ModelCenterNavNode[];
  defaultOpen?: boolean;
  testId: string;
}

export const MODEL_CENTER_NAV: ModelCenterNavNode[] = [
  {
    key: 'overview',
    path: Routes.AihubModelsOverview,
    labelKey: 'tgcAihub.modelCenter.nav.overview',
    icon: LucideGauge,
    testId: 'model-center-nav-overview',
  },
  {
    key: 'models',
    path: Routes.AihubModelsMyModels,
    labelKey: 'tgcAihub.modelCenter.nav.models',
    icon: LucideBot,
    defaultOpen: true,
    testId: 'model-center-nav-models',
    children: [
      {
        key: 'myModels',
        path: Routes.AihubModelsMyModels,
        labelKey: 'tgcAihub.modelCenter.nav.myModels',
        icon: LucideLayers3,
        testId: 'model-center-nav-my-models',
      },
      {
        key: 'management',
        path: Routes.AihubModelsManagementService,
        labelKey: 'tgcAihub.modelCenter.nav.management',
        icon: LucideLayers3,
        testId: 'model-center-nav-management',
        children: [
          {
            key: 'service',
            path: Routes.AihubModelsManagementService,
            labelKey: 'tgcAihub.modelCenter.nav.service',
            icon: LucideServer,
            testId: 'model-center-nav-service',
          },
          {
            key: 'deployments',
            path: Routes.AihubModelsManagementDeployments,
            labelKey: 'tgcAihub.modelCenter.nav.deployments',
            icon: LucideBoxes,
            testId: 'model-center-nav-deployments',
          },
          {
            key: 'routes',
            path: Routes.AihubModelsManagementRoutes,
            labelKey: 'tgcAihub.modelCenter.nav.routes',
            icon: LucideRoute,
            testId: 'model-center-nav-routes',
          },
          {
            key: 'providers',
            path: Routes.AihubModelsManagementProviders,
            labelKey: 'tgcAihub.modelCenter.nav.providers',
            icon: LucideWebhook,
            testId: 'model-center-nav-providers',
          },
          {
            key: 'inferenceBackends',
            path: Routes.AihubModelsManagementInferenceBackends,
            labelKey: 'tgcAihub.modelCenter.nav.inferenceBackends',
            icon: LucideSlidersHorizontal,
            testId: 'model-center-nav-inference-backends',
          },
          {
            key: 'cacheServices',
            path: Routes.AihubModelsManagementCacheServices,
            labelKey: 'tgcAihub.modelCenter.nav.cacheServices',
            icon: LucideZap,
            testId: 'model-center-nav-cache-services',
          },
        ],
      },
      {
        key: 'evaluation',
        path: Routes.AihubModelsEvaluation,
        labelKey: 'tgcAihub.modelCenter.nav.evaluation',
        icon: LucideGauge,
        testId: 'model-center-nav-evaluation',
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
