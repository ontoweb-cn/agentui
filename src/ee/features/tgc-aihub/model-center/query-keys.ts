import type { ModelListQuery } from './api';
import type { DeploymentQuery, ServiceListQuery } from './service-api/types';

export const modelCenterKeys = {
  all: ['model-center'] as const,
  myModels: (query: ModelListQuery) =>
    [...modelCenterKeys.all, 'my-models', query] as const,
  externalProviders: () =>
    [...modelCenterKeys.all, 'my-models', 'external-providers'] as const,
  serviceModels: (query: ModelListQuery) =>
    [...modelCenterKeys.all, 'management', 'service', query] as const,
  deployments: (query: DeploymentQuery) =>
    [...modelCenterKeys.all, 'management', 'deployments', query] as const,
  deploymentLists: () =>
    [...modelCenterKeys.all, 'management', 'deployments'] as const,
  deploymentInstances: (query: DeploymentQuery) =>
    [
      ...modelCenterKeys.all,
      'management',
      'deployment-instances',
      query,
    ] as const,
  routes: (query: ServiceListQuery) =>
    [...modelCenterKeys.all, 'management', 'routes', query] as const,
  routeLists: () => [...modelCenterKeys.all, 'management', 'routes'] as const,
  routeTargets: (routeId?: string) =>
    [
      ...modelCenterKeys.all,
      'management',
      'route-targets',
      routeId ?? null,
    ] as const,
  providers: (query: ServiceListQuery) =>
    [...modelCenterKeys.all, 'management', 'providers', query] as const,
  providerLists: () =>
    [...modelCenterKeys.all, 'management', 'providers'] as const,
  inferenceBackends: (query: ServiceListQuery) =>
    [
      ...modelCenterKeys.all,
      'management',
      'inference-backends',
      query,
    ] as const,
  inferenceBackendLists: () =>
    [...modelCenterKeys.all, 'management', 'inference-backends'] as const,
  cacheServices: (query: ServiceListQuery) =>
    [...modelCenterKeys.all, 'management', 'cache-services', query] as const,
  cacheServiceLists: () =>
    [...modelCenterKeys.all, 'management', 'cache-services'] as const,
  cacheProviders: () =>
    [...modelCenterKeys.all, 'management', 'cache-providers'] as const,
  catalogModels: (query: ModelListQuery) =>
    [...modelCenterKeys.all, 'management', 'catalog', query] as const,
  overview: () => [...modelCenterKeys.all, 'management', 'overview'] as const,
  overviewUsage: (days: number) =>
    [...modelCenterKeys.all, 'management', 'overview', 'usage', days] as const,
  detail: (modelId?: string) =>
    [...modelCenterKeys.all, 'detail', modelId ?? null] as const,
  publication: (modelId?: string) =>
    [...modelCenterKeys.all, 'publication', modelId ?? null] as const,
  files: (modelId?: string, search?: string) =>
    [...modelCenterKeys.all, 'files', modelId ?? null, search ?? ''] as const,
  releases: (modelId?: string) =>
    [...modelCenterKeys.all, 'releases', modelId ?? null] as const,
  instances: (modelId?: string) =>
    [...modelCenterKeys.all, 'instances', modelId ?? null] as const,
  usage: (modelId?: string) =>
    [...modelCenterKeys.all, 'usage', modelId ?? null] as const,
  jobs: (kind: 'fineTuning' | 'evaluation', filters: object) =>
    [...modelCenterKeys.all, 'jobs', kind, filters] as const,
  jobLists: (kind: 'fineTuning' | 'evaluation') =>
    [...modelCenterKeys.all, 'jobs', kind] as const,
  jobDetail: (taskUid?: string | null) =>
    [...modelCenterKeys.all, 'job-detail', taskUid ?? null] as const,
  jobEvents: (taskUid?: string | null) =>
    [...modelCenterKeys.all, 'job-events', taskUid ?? null] as const,
};
