export interface ServicePage<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ServiceListQuery {
  keyword?: string;
  page?: number;
  pageSize?: number;
}

export interface DeploymentModelRecord {
  id: string;
  name: string;
  description?: string | null;
  state: string;
  stateMessage?: string | null;
  replicas: number;
  readyReplicas: number;
  clusterId?: string | null;
  source?: string | null;
  sourceRef?: string | null;
  huggingfaceRepoId?: string | null;
  modelScopeModelId?: string | null;
  localPath?: string | null;
  categories: string[];
  createdAt?: string | null;
  updatedAt?: string | null;
  backend?: string | null;
  backendVersion?: string | null;
  backendParameters?: string | null;
  imageName?: string | null;
  envNames: string[];
  env?: Record<string, string>;
  accessPolicy?: string | null;
  placementStrategy?: string | null;
  restartOnError?: boolean;
  revisionHistoryLimit?: number | null;
  distributedInference?: string | null;
}

export interface DeploymentInstanceRecord {
  id: string;
  name: string;
  modelId?: string | null;
  modelName?: string | null;
  state?: string | null;
  worker?: string | null;
  createdAt?: string | null;
}

export interface ModelRouteRecord {
  id: string;
  name: string;
  description?: string | null;
  categories: string[];
  targets: number;
  readyTargets: number;
  accessPolicy?: string | null;
  lbMode?: string | null;
  genericProxy?: boolean;
  meta?: Record<string, unknown>;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ModelRouteTargetRecord {
  id: string;
  routeId?: string | null;
  modelId?: string | null;
  providerId?: string | null;
  modelName?: string | null;
  overriddenModelName?: string | null;
  state?: string | null;
  weight?: number | null;
  maxRunningRequests?: number | null;
  targetType?: string | null;
  healthy?: boolean | null;
}

export interface ProviderModelRecord {
  name: string;
  category?: string | null;
}

export interface ServiceProviderRecord {
  id: string;
  name: string;
  description?: string | null;
  providerType?: string | null;
  baseUrl?: string | null;
  timeout?: number | null;
  proxyUrl?: string | null;
  proxyTimeout?: number | null;
  models: ProviderModelRecord[];
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface InferenceBackendRecord {
  id: string;
  name: string;
  builtIn: boolean;
  source?: string | null;
  enabled: boolean;
  defaultVersion?: string | null;
  frameworks: string[];
  versionConfigs?: Record<string, unknown>;
  commonParameters?: unknown;
  defaultBackendParam?: unknown;
  defaultEnv?: unknown;
  defaultRunCommand?: string | null;
  defaultEntrypoint?: string | null;
  healthCheckPath?: string | null;
  description?: string | null;
  updatedAt?: string | null;
}

export interface CacheServiceRecord {
  id: string;
  name: string;
  providerName?: string | null;
  providerVersion?: string | null;
  clusterId?: string | null;
  workerId?: string | null;
  worker?: string | null;
  workerSelector?: string | null;
  workerSelectorValue?: Record<string, unknown>;
  configKeys: string[];
  state: string;
  stateMessage?: string | null;
  healthy?: boolean | null;
  lastCheckAt?: string | null;
  restartOnError: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface CacheProviderRecord {
  name: string;
  displayName: string;
  description?: string | null;
  source?: string | null;
  versions: string[];
}

export interface DeploymentMutationPayload {
  name: string;
  source: 'huggingface' | 'model_scope' | 'local_path';
  sourceRef?: string;
  description?: string;
  categories: string[];
  clusterId?: string;
  replicas: number;
  backend?: string;
  backendVersion?: string;
  backendParameters?: string;
  imageName?: string;
  envText?: string;
  runCommand?: string;
  accessPolicy?: 'public' | 'authed' | 'allowed_principals';
  placementStrategy?: 'spread' | 'binpack';
  restartOnError?: boolean;
  revisionHistoryLimit?: number;
}

export interface RouteMutationPayload {
  name: string;
  description?: string;
  categories: string[];
  genericProxy?: boolean;
  meta?: Record<string, unknown>;
  accessPolicy?: 'public' | 'authed' | 'allowed_principals';
}

export interface RouteTargetMutationPayload {
  modelId?: string;
  providerId?: string;
  overriddenModelName?: string;
  weight?: number;
  maxRunningRequests?: number;
}

export interface ProviderMutationPayload {
  name: string;
  description?: string;
  providerType?: string;
  baseUrl?: string;
  apiKey?: string;
  timeout?: number;
  proxyUrl?: string;
  proxyTimeout?: number;
  models: ProviderModelRecord[];
}

export interface BackendMutationPayload {
  backendName: string;
  backendSource?: string;
  description?: string;
  enabled?: boolean;
  defaultVersion?: string;
  versionConfigs?: Record<string, unknown>;
  commonParameters?: unknown;
  defaultBackendParam?: unknown;
  defaultEnv?: unknown;
  defaultRunCommand?: string;
  defaultEntrypoint?: string;
  healthCheckPath?: string;
}

export interface CacheServiceMutationPayload {
  name: string;
  providerName: string;
  providerVersion?: string;
  clusterId: string;
  workerId?: string;
  workerSelector?: Record<string, unknown>;
  config?: Record<string, unknown>;
  restartOnError?: boolean;
}

export interface DeploymentQuery extends ServiceListQuery {
  clusterId?: string;
  category?: string;
  state?: string;
}
