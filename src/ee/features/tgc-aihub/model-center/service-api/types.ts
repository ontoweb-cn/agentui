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
  imageName?: string | null;
  envNames: string[];
  accessPolicy?: string | null;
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
  categories: string[];
  targets: number;
  readyTargets: number;
  accessPolicy?: string | null;
  lbMode?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ModelRouteTargetRecord {
  id: string;
  routeId?: string | null;
  modelId?: string | null;
  modelName?: string | null;
  state?: string | null;
  weight?: number | null;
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
  description?: string | null;
  updatedAt?: string | null;
}

export interface CacheServiceRecord {
  id: string;
  name: string;
  providerName?: string | null;
  providerVersion?: string | null;
  clusterId?: string | null;
  worker?: string | null;
  workerSelector?: string | null;
  configKeys: string[];
  state: string;
  stateMessage?: string | null;
  healthy?: boolean | null;
  lastCheckAt?: string | null;
  restartOnError: boolean;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface DeploymentQuery extends ServiceListQuery {
  clusterId?: string;
  category?: string;
  state?: string;
}
