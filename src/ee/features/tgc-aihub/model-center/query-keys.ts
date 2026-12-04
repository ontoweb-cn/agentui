import type { ModelListQuery } from './api';

export const modelCenterKeys = {
  all: ['model-center'] as const,
  myModels: (query: ModelListQuery) =>
    [...modelCenterKeys.all, 'my-models', query] as const,
  externalProviders: () =>
    [...modelCenterKeys.all, 'my-models', 'external-providers'] as const,
  serviceModels: (query: ModelListQuery) =>
    [...modelCenterKeys.all, 'management', 'service', query] as const,
  catalogModels: (query: ModelListQuery) =>
    [...modelCenterKeys.all, 'management', 'catalog', query] as const,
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
