import type { ResourceConfig } from './types';

const common = {
  name: { key: 'name', labelKey: 'models.columns.name', width: 'min-w-56' },
  state: {
    key: 'state',
    labelKey: 'models.columns.status',
    width: 'w-28',
    kind: 'status' as const,
  },
  updatedAt: {
    key: 'updated_at',
    labelKey: 'models.columns.updatedAt',
    width: 'w-44',
    kind: 'date' as const,
  },
};

export const MODEL_RESOURCE_CONFIGS = {
  // deployments / routes / providers / backends / kvCache 已由模型中心的
  // 「服务管理」页面（带操作）取代，v0.9 删除对应只读列表页与配置。
  market: {
    key: 'market',
    titleKey: 'models.market.title',
    descriptionKey: 'models.market.description',
    endpoint: '/v2/my-models',
    emptyKey: 'models.market.empty',
    columns: [
      common.name,
      { key: 'id', labelKey: 'models.columns.id', width: 'w-24' },
      common.state,
      { key: 'source', labelKey: 'models.columns.source' },
      common.updatedAt,
    ],
  },
  benchmark: {
    key: 'benchmark',
    titleKey: 'models.benchmark.title',
    descriptionKey: 'models.benchmark.description',
    endpoint: '/v2/benchmarks',
    emptyKey: 'models.benchmark.empty',
    columns: [
      common.name,
      { key: 'profile', labelKey: 'models.columns.profile' },
      common.state,
      { key: 'created_at', labelKey: 'models.columns.createdAt', kind: 'date' },
    ],
  },
  files: {
    key: 'files',
    titleKey: 'models.files.title',
    descriptionKey: 'models.files.description',
    endpoint: '/v2/model-files',
    emptyKey: 'models.files.empty',
    columns: [
      {
        key: 'name',
        labelKey: 'models.columns.name',
        width: 'min-w-64',
      },
      { key: 'source', labelKey: 'models.columns.source' },
      { key: 'state', labelKey: 'models.columns.status', kind: 'status' },
      { key: 'size', labelKey: 'models.columns.size', kind: 'number' },
      common.updatedAt,
    ],
  },
  gpuInstances: {
    key: 'gpuInstances',
    titleKey: 'models.gpuInstances.title',
    descriptionKey: 'models.gpuInstances.description',
    endpoint: '/v2/gpu-instances',
    emptyKey: 'models.gpuInstances.empty',
    columns: [
      common.name,
      { key: 'instance_type', labelKey: 'models.columns.instanceType' },
      { key: 'cluster_id', labelKey: 'models.columns.cluster' },
      common.state,
      common.updatedAt,
    ],
  },
  instanceTypes: {
    key: 'instanceTypes',
    titleKey: 'models.instanceTypes.title',
    descriptionKey: 'models.instanceTypes.description',
    endpoint: '/v2/gpu-instance-types/aggregated',
    emptyKey: 'models.instanceTypes.empty',
    columns: [
      common.name,
      { key: 'accelerator', labelKey: 'models.columns.accelerator' },
      { key: 'vram', labelKey: 'models.columns.vram', kind: 'number' },
      common.state,
    ],
  },
  templates: {
    key: 'templates',
    titleKey: 'models.templates.title',
    descriptionKey: 'models.templates.description',
    endpoint: '/v2/gpu-instance-templates',
    emptyKey: 'models.templates.empty',
    columns: [
      common.name,
      { key: 'image', labelKey: 'models.columns.image' },
      common.updatedAt,
    ],
  },
  storage: {
    key: 'storage',
    titleKey: 'models.storage.title',
    descriptionKey: 'models.storage.description',
    endpoint: '/v2/gpu-instance-persistent-volumes',
    emptyKey: 'models.storage.empty',
    columns: [
      common.name,
      { key: 'storage_type', labelKey: 'models.columns.storageType' },
      { key: 'capacity', labelKey: 'models.columns.capacity' },
      common.state,
    ],
  },
  storageTypes: {
    key: 'storageTypes',
    titleKey: 'models.storageTypes.title',
    descriptionKey: 'models.storageTypes.description',
    endpoint: '/v2/gpu-instance-persistent-volume-types',
    emptyKey: 'models.storageTypes.empty',
    columns: [
      common.name,
      { key: 'provider', labelKey: 'models.columns.provider' },
      common.updatedAt,
    ],
  },
  publicKeys: {
    key: 'publicKeys',
    titleKey: 'models.publicKeys.title',
    descriptionKey: 'models.publicKeys.description',
    endpoint: '/v2/gpu-instance-ssh-public-keys',
    emptyKey: 'models.publicKeys.empty',
    columns: [
      common.name,
      { key: 'fingerprint', labelKey: 'models.columns.fingerprint' },
      common.updatedAt,
    ],
  },
} satisfies Record<string, ResourceConfig>;

export type ModelResourceKey = keyof typeof MODEL_RESOURCE_CONFIGS;
