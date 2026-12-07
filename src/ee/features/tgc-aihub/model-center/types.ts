export type ModelLifecycleStatus =
  | 'draft'
  | 'building'
  | 'online'
  | 'offline'
  | 'published'
  | 'unpublished'
  | 'failed'
  | 'unknown';

export type TaskLifecycleStatus =
  | 'draft'
  | 'queued'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'paused'
  | 'unknown';

export interface ModelRecord {
  id: string;
  name: string;
  displayName?: string | null;
  description?: string | null;
  status: ModelLifecycleStatus;
  rawStatus?: string | null;
  tags?: string[];
  version?: string | null;
  modelType?: string | null;
  source?: string | null;
  sourceRef?: string | null;
  contextLength?: number | null;
  clusterId?: string | null;
  replicas?: number | null;
  meta?: Record<string, unknown>;
  ownerName?: string | null;
  ownerPrincipalId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  routeId?: string | null;
  accessPolicy?: string | null;
  providerId?: string | null;
  imageUrl?: string | null;
  readOnly?: boolean;
}

export interface ModelTaskRecord {
  id: string;
  title: string;
  status: TaskLifecycleStatus;
  progress?: number | null;
  source?: string | null;
  bizType?: string | null;
  description?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
}
