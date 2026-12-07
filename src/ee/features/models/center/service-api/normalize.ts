import type {
  CacheProviderRecord,
  CacheServiceRecord,
  DeploymentInstanceRecord,
  DeploymentModelRecord,
  InferenceBackendRecord,
  ModelRouteRecord,
  ModelRouteTargetRecord,
  ProviderModelRecord,
  ServicePage,
  ServiceProviderRecord,
} from './types';

const DEFAULT_PAGE_SIZE = 20;

export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

export function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function asIdentifier(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return asString(value);
}

export function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function asBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'healthy', 'enabled'].includes(normalized)) {
      return true;
    }
    if (['false', '0', 'no', 'unhealthy', 'disabled'].includes(normalized)) {
      return false;
    }
  }
  return undefined;
}

export function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === 'string'
          ? item
          : (asString(asRecord(item).name) ??
            asString(asRecord(item).label) ??
            asString(asRecord(item).value)),
      )
      .filter((item): item is string => Boolean(item));
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function listFromBody(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  const record = asRecord(body);
  const data = asRecord(record.data);
  if (Array.isArray(record.items)) return record.items;
  if (Array.isArray(record.data)) return record.data;
  if (Array.isArray(data.items)) return data.items;
  if (Array.isArray(data.data)) return data.data;
  return [];
}

export function normalizePage<T>(
  body: unknown,
  requestedPage: number,
  requestedPageSize: number,
  mapper: (value: unknown) => T,
): ServicePage<T> {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const pagination = asRecord(
    record.pagination ?? data.pagination ?? record.page_info ?? data.page_info,
  );
  const page =
    asNumber(pagination.page) ??
    asNumber(record.page) ??
    Math.max(1, requestedPage);
  const pageSize =
    asNumber(pagination.perPage) ??
    asNumber(pagination.page_size) ??
    asNumber(record.perPage) ??
    asNumber(record.page_size) ??
    Math.max(1, requestedPageSize || DEFAULT_PAGE_SIZE);
  const total =
    asNumber(pagination.total) ??
    asNumber(record.total) ??
    asNumber(data.total) ??
    listFromBody(body).length;
  const totalPages =
    asNumber(pagination.totalPage) ??
    asNumber(pagination.total_pages) ??
    asNumber(record.totalPage) ??
    asNumber(record.total_pages) ??
    Math.max(1, Math.ceil(total / Math.max(1, pageSize)));

  return {
    items: listFromBody(body).map(mapper),
    page,
    pageSize,
    total,
    totalPages,
  };
}

export function normalizeList<T>(
  body: unknown,
  mapper: (value: unknown) => T,
): T[] {
  return listFromBody(body).map(mapper);
}

function environmentNames(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === 'string'
          ? item.split('=')[0]?.trim()
          : asString(asRecord(item).name),
      )
      .filter((item): item is string => Boolean(item));
  }
  return Object.keys(asRecord(value));
}

export function normalizeDeploymentModel(
  value: unknown,
): DeploymentModelRecord {
  const raw = asRecord(value);
  const meta = asRecord(raw.meta);
  return {
    id: String(raw.id ?? raw.model_id ?? raw.name ?? ''),
    name:
      asString(raw.name) ??
      asString(raw.display_name) ??
      asString(raw.model_name) ??
      'Unnamed model',
    description:
      asString(raw.description) ?? asString(meta.description) ?? null,
    state: asString(raw.state) ?? asString(raw.status) ?? 'unknown',
    stateMessage: asString(raw.state_message) ?? asString(raw.message) ?? null,
    replicas: asNumber(raw.replicas) ?? 0,
    readyReplicas: asNumber(raw.ready_replicas) ?? 0,
    clusterId:
      asIdentifier(raw.cluster_id) ??
      asString(raw.cluster_name) ??
      asIdentifier(meta.cluster_id) ??
      null,
    source: asString(raw.source) ?? asString(meta.source) ?? null,
    sourceRef:
      asString(raw.huggingface_repo_id) ??
      asString(raw.model_scope_model_id) ??
      asString(raw.local_path) ??
      null,
    huggingfaceRepoId: asString(raw.huggingface_repo_id) ?? null,
    modelScopeModelId: asString(raw.model_scope_model_id) ?? null,
    localPath: asString(raw.local_path) ?? null,
    categories: asStringList(raw.categories ?? raw.categories_name),
    createdAt: asString(raw.created_at) ?? null,
    updatedAt: asString(raw.updated_at) ?? null,
    backend:
      asString(raw.backend) ??
      asString(asRecord(raw.backend).name) ??
      asString(raw.backend_name) ??
      null,
    backendVersion: asString(raw.backend_version) ?? null,
    backendParameters:
      typeof raw.backend_parameters === 'string'
        ? raw.backend_parameters
        : raw.backend_parameters
          ? JSON.stringify(raw.backend_parameters)
          : null,
    imageName:
      asString(raw.image_name) ??
      asString(raw.image) ??
      asString(asRecord(raw.image).name) ??
      null,
    envNames: environmentNames(raw.env ?? raw.environment),
    env: Object.fromEntries(
      Object.entries(asRecord(raw.env ?? raw.environment)).map(
        ([key, value]) => [key, String(value ?? '')],
      ),
    ),
    accessPolicy: asString(raw.access_policy) ?? null,
    placementStrategy: asString(raw.placement_strategy) ?? null,
    restartOnError: asBoolean(raw.restart_on_error),
    revisionHistoryLimit: asNumber(raw.revision_history_limit),
    distributedInference:
      asString(raw.distributed_inference) ?? asString(raw.scheduler) ?? null,
  };
}

export function normalizeDeploymentInstance(
  value: unknown,
): DeploymentInstanceRecord {
  const raw = asRecord(value);
  const id = String(raw.id ?? raw.instance_id ?? raw.name ?? '');
  return {
    id,
    name: asString(raw.name) ?? asString(raw.instance_name) ?? `Instance ${id}`,
    modelId:
      asIdentifier(raw.model_id) ??
      asIdentifier(asRecord(raw.model).id) ??
      null,
    modelName:
      asString(raw.model_name) ??
      asString(asRecord(raw.model).name) ??
      asString(raw.name) ??
      null,
    state: asString(raw.state) ?? asString(raw.status) ?? null,
    worker:
      asString(raw.worker_name) ??
      asString(raw.worker) ??
      asString(asRecord(raw.worker).name) ??
      null,
    createdAt: asString(raw.created_at) ?? null,
  };
}

function listLength(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  return asNumber(value) ?? 0;
}

export function normalizeModelRoute(value: unknown): ModelRouteRecord {
  const raw = asRecord(value);
  return {
    id: String(raw.id ?? raw.route_id ?? raw.name ?? ''),
    name: asString(raw.name) ?? 'Unnamed route',
    description: asString(raw.description) ?? null,
    categories: asStringList(raw.categories ?? raw.categories_name),
    targets: listLength(raw.targets ?? raw.target_count),
    readyTargets: listLength(raw.ready_targets ?? raw.ready_target_count),
    accessPolicy: asString(raw.access_policy) ?? null,
    lbMode: asString(raw.lb_mode) ?? null,
    genericProxy: asBoolean(raw.generic_proxy) ?? false,
    meta:
      Object.keys(asRecord(raw.meta)).length > 0
        ? asRecord(raw.meta)
        : undefined,
    createdAt: asString(raw.created_at) ?? null,
    updatedAt: asString(raw.updated_at) ?? null,
  };
}

export function normalizeModelRouteTarget(
  value: unknown,
): ModelRouteTargetRecord {
  const raw = asRecord(value);
  return {
    id: String(raw.id ?? raw.target_id ?? raw.model_id ?? ''),
    routeId: asIdentifier(raw.route_id) ?? null,
    modelId:
      asIdentifier(raw.model_id) ??
      asIdentifier(asRecord(raw.model).id) ??
      null,
    providerId:
      asIdentifier(raw.provider_id) ??
      asIdentifier(asRecord(raw.provider).id) ??
      null,
    modelName:
      asString(raw.model_name) ??
      asString(asRecord(raw.model).name) ??
      asString(raw.name) ??
      null,
    overriddenModelName: asString(raw.overridden_model_name) ?? null,
    state: asString(raw.state) ?? asString(raw.status) ?? null,
    weight: asNumber(raw.weight),
    maxRunningRequests: asNumber(raw.max_running_requests),
    targetType: asString(raw.target_type) ?? null,
    healthy: asBoolean(raw.healthy),
  };
}

function normalizeProviderModel(value: unknown): ProviderModelRecord {
  const raw = asRecord(value);
  return {
    name: asString(raw.name) ?? asString(raw.id) ?? '',
    category: asString(raw.category) ?? null,
  };
}

export function normalizeServiceProvider(
  value: unknown,
): ServiceProviderRecord {
  const raw = asRecord(value);
  const config = asRecord(raw.config);
  return {
    id: String(raw.id ?? raw.provider_id ?? raw.name ?? ''),
    name: asString(raw.name) ?? 'Unnamed provider',
    description: asString(raw.description) ?? null,
    providerType:
      asString(config.type) ??
      asString(raw.provider_type) ??
      asString(raw.type) ??
      null,
    baseUrl:
      asString(config.openaiCustomUrl) ??
      asString(config.base_url) ??
      asString(raw.base_url) ??
      null,
    timeout: asNumber(raw.timeout),
    proxyUrl: asString(raw.proxy_url) ?? null,
    proxyTimeout: asNumber(raw.proxy_timeout),
    models: (Array.isArray(raw.models) ? raw.models : [])
      .map(normalizeProviderModel)
      .filter((model) => Boolean(model.name)),
    createdAt: asString(raw.created_at) ?? null,
    updatedAt: asString(raw.updated_at) ?? null,
  };
}

export function normalizeInferenceBackend(
  value: unknown,
): InferenceBackendRecord {
  const raw = asRecord(value);
  const frameworkMap = raw.framework_index_map;
  const frameworks = Array.isArray(frameworkMap)
    ? asStringList(frameworkMap)
    : Object.keys(asRecord(frameworkMap));
  const name =
    asString(raw.backend_name) ??
    asString(raw.name) ??
    asString(raw.backend) ??
    'Unnamed backend';
  return {
    id: String(raw.id ?? name),
    name,
    builtIn: asBoolean(raw.is_built_in) ?? false,
    source: asString(raw.backend_source) ?? asString(raw.source) ?? null,
    enabled: asBoolean(raw.enabled) ?? false,
    defaultVersion:
      asString(raw.default_version) ?? asString(raw.version) ?? null,
    frameworks,
    versionConfigs: asRecord(raw.version_configs),
    commonParameters: raw.common_parameters ?? null,
    defaultBackendParam: raw.default_backend_param ?? null,
    defaultEnv: raw.default_env ?? null,
    defaultRunCommand: asString(raw.default_run_command) ?? null,
    defaultEntrypoint: asString(raw.default_entrypoint) ?? null,
    healthCheckPath: asString(raw.health_check_path) ?? null,
    description: asString(raw.description) ?? null,
    updatedAt: asString(raw.updated_at) ?? null,
  };
}

function compactRecord(value: unknown): string | null {
  const record = asRecord(value);
  const entries = Object.entries(record);
  if (!entries.length) return null;
  return entries.map(([key, item]) => `${key}: ${String(item)}`).join(', ');
}

export function normalizeCacheService(value: unknown): CacheServiceRecord {
  const raw = asRecord(value);
  return {
    id: String(raw.id ?? raw.name ?? ''),
    name: asString(raw.name) ?? 'Unnamed cache service',
    providerName: asString(raw.provider_name) ?? null,
    providerVersion: asString(raw.provider_version) ?? null,
    clusterId: asIdentifier(raw.cluster_id) ?? null,
    workerId: asIdentifier(raw.worker_id) ?? null,
    worker:
      asIdentifier(raw.worker_id) ??
      asString(raw.worker_name) ??
      asString(asRecord(raw.worker).name) ??
      null,
    workerSelector: compactRecord(raw.worker_selector),
    workerSelectorValue:
      Object.keys(asRecord(raw.worker_selector)).length > 0
        ? asRecord(raw.worker_selector)
        : undefined,
    configKeys: Object.keys(asRecord(raw.config)),
    state: asString(raw.state) ?? asString(raw.status) ?? 'unknown',
    stateMessage: asString(raw.state_message) ?? null,
    healthy: asBoolean(raw.healthy),
    lastCheckAt:
      asString(raw.last_check_at) ?? asString(raw.last_checked_at) ?? null,
    restartOnError: asBoolean(raw.restart_on_error) ?? false,
    createdAt: asString(raw.created_at) ?? null,
    updatedAt: asString(raw.updated_at) ?? null,
  };
}

export function normalizeCacheProvider(value: unknown): CacheProviderRecord {
  const raw = asRecord(value);
  const description = raw.description;
  const localizedDescription =
    typeof description === 'string'
      ? description
      : (asString(asRecord(description)['zh-CN']) ??
        asString(asRecord(description).default));
  return {
    name: asString(raw.name) ?? 'Unnamed cache provider',
    displayName:
      asString(raw.display_name) ??
      asString(raw.name) ??
      'Unnamed cache provider',
    description: localizedDescription ?? null,
    source: asString(raw.source) ?? null,
    versions: Object.keys(asRecord(raw.versions)),
  };
}

export function compactProviderModels(
  models: ProviderModelRecord[],
  limit = 2,
): { visible: ProviderModelRecord[]; hiddenCount: number } {
  return {
    visible: models.slice(0, limit),
    hiddenCount: Math.max(0, models.length - limit),
  };
}
