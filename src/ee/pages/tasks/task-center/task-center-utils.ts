import dayjs from 'dayjs';

import {
  TaskCenterApiError,
  type TaskCapabilities,
  type TaskCapabilityKey,
  type TaskItem,
  type TaskListQuery,
} from './api';

export interface TaskCenterFilters {
  status: string;
  source: string;
  bizType: string;
  keyword: string;
}

export const EMPTY_FILTERS: TaskCenterFilters = {
  status: '',
  source: '',
  bizType: '',
  keyword: '',
};

export interface FilterOption {
  value: string;
  /** 「全部」用空串，其余为后端契约值 */
  labelKey: string;
}

export const STATUS_OPTIONS: FilterOption[] = [
  { value: '', labelKey: 'tasksCenter.filter.all' },
  { value: 'queued', labelKey: 'tasksCenter.status.queued' },
  { value: 'running', labelKey: 'tasksCenter.status.running' },
  { value: 'paused', labelKey: 'tasksCenter.status.paused' },
  { value: 'succeeded', labelKey: 'tasksCenter.status.succeeded' },
  { value: 'failed', labelKey: 'tasksCenter.status.failed' },
  { value: 'cancelled', labelKey: 'tasksCenter.status.cancelled' },
];

export const SOURCE_OPTIONS: FilterOption[] = [
  { value: '', labelKey: 'tasksCenter.filter.all' },
  { value: 'ontoweb', labelKey: 'tasksCenter.source.ontoweb' },
  { value: 'mcp', labelKey: 'tasksCenter.source.mcp' },
];

export const BIZ_TYPE_OPTIONS: FilterOption[] = [
  { value: '', labelKey: 'tasksCenter.filter.all' },
  { value: 'extract', labelKey: 'tasksCenter.bizType.extract' },
  { value: 'ontology_extract', labelKey: 'tasksCenter.bizType.ontologyExtract' },
  { value: 'jena', labelKey: 'tasksCenter.bizType.jena' },
  { value: 'annotation', labelKey: 'tasksCenter.bizType.annotation' },
  { value: 'fusion', labelKey: 'tasksCenter.bizType.fusion' },
  { value: 'reasoning', labelKey: 'tasksCenter.bizType.reasoning' },
  { value: 'transE', labelKey: 'tasksCenter.bizType.transE' },
  { value: 'migration', labelKey: 'tasksCenter.bizType.migration' },
  { value: 'sync_batch', labelKey: 'tasksCenter.bizType.syncBatch' },
  { value: 'mcp.tool', labelKey: 'tasksCenter.bizType.mcpTool' },
];

const STATUS_LABEL_KEYS: Record<string, string> = {
  queued: 'tasksCenter.status.queued',
  running: 'tasksCenter.status.running',
  paused: 'tasksCenter.status.paused',
  succeeded: 'tasksCenter.status.succeeded',
  failed: 'tasksCenter.status.failed',
  cancelled: 'tasksCenter.status.cancelled',
};

const BIZ_TYPE_LABEL_KEYS: Record<string, string> = {
  extract: 'tasksCenter.bizType.extract',
  ontology_extract: 'tasksCenter.bizType.ontologyExtract',
  jena: 'tasksCenter.bizType.jena',
  annotation: 'tasksCenter.bizType.annotation',
  fusion: 'tasksCenter.bizType.fusion',
  reasoning: 'tasksCenter.bizType.reasoning',
  transE: 'tasksCenter.bizType.transE',
  migration: 'tasksCenter.bizType.migration',
  sync_batch: 'tasksCenter.bizType.syncBatch',
};

/** 后端错误码 → 文案 key（无命中时用后端 message）。 */
export const ERROR_MESSAGE_KEYS: Record<string, string> = {
  INVALID_TASK_UID: 'tasksCenter.error.invalidParams',
  INVALID_SOURCE: 'tasksCenter.error.invalidParams',
  INVALID_LIMIT: 'tasksCenter.error.invalidParams',
  TASK_NOT_FOUND: 'tasksCenter.error.notFound',
  FORBIDDEN_TASK: 'tasksCenter.error.forbidden',
  NOT_SUPPORTED: 'tasksCenter.error.notSupported',
  INVALID_STATE: 'tasksCenter.error.invalidState',
  MCP_INVALID_STATE: 'tasksCenter.error.executorState',
  MCP_UNAVAILABLE: 'tasksCenter.error.executorUnavailable',
  TIMEOUT: 'tasksCenter.error.timeout',
};

export function statusLabelKey(status?: string | null): string {
  return STATUS_LABEL_KEYS[status ?? ''] ?? 'tasksCenter.status.unknown';
}

export function bizTypeLabelKey(bizType?: string | null): string {
  if (!bizType) {
    return 'tasksCenter.bizType.unknown';
  }
  if (BIZ_TYPE_LABEL_KEYS[bizType]) {
    return BIZ_TYPE_LABEL_KEYS[bizType];
  }
  // MCP 业务类型为 mcp.<tool>，统一归入「MCP 工具」
  return bizType.startsWith('mcp.') ? 'tasksCenter.bizType.mcpTool' : 'tasksCenter.bizType.unknown';
}

export function sourceLabelKey(source?: string | null): string {
  return source === 'mcp' ? 'tasksCenter.source.mcp' : 'tasksCenter.source.ontoweb';
}

export type BadgeVariant = 'default' | 'secondary' | 'success' | 'destructive' | 'outline';

export function statusBadgeVariant(status?: string | null): BadgeVariant {
  switch (status) {
    case 'succeeded':
      return 'success';
    case 'failed':
      return 'destructive';
    case 'running':
      return 'default';
    case 'paused':
      return 'outline';
    default:
      return 'secondary';
  }
}

/** 筛选条件 → 后端查询参数（空值自动省略）。 */
export function toListQuery(filters: TaskCenterFilters): TaskListQuery {
  const keyword = filters.keyword.trim();
  return {
    status: filters.status || undefined,
    source: filters.source || undefined,
    bizType: filters.bizType || undefined,
    keyword: keyword || undefined,
    limit: 20,
  };
}

/** 游标分页追加：按 taskUid 去重，同编号以新数据为准。 */
export function mergeTaskItems(previous: TaskItem[], next: TaskItem[]): TaskItem[] {
  const merged = new Map<string, TaskItem>();
  previous.forEach((item) => merged.set(item.taskUid, item));
  next.forEach((item) => merged.set(item.taskUid, item));
  return [...merged.values()];
}

/** 进度文案：百分比 > 进度描述 > 「—」。 */
export function formatProgress(item: Pick<TaskItem, 'progress' | 'progressMsg'>): string {
  if (typeof item.progress === 'number' && Number.isFinite(item.progress)) {
    return `${Math.max(0, Math.min(100, Math.round(item.progress)))}%`;
  }
  if (item.progressMsg) {
    return item.progressMsg;
  }
  return '—';
}

export function formatDateTime(value?: string | null): string {
  if (!value) {
    return '—';
  }
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : '—';
}

/** 能力矩阵 → 需要展示的按钮顺序（取消/暂停/恢复/重试）。 */
export function availableOperations(
  capabilities?: TaskCapabilities | null,
): TaskCapabilityKey[] {
  if (!capabilities) {
    return [];
  }
  return (['cancel', 'pause', 'resume', 'retry'] as TaskCapabilityKey[]).filter(
    (key) => capabilities[key] === true,
  );
}

/** 统一错误 → 用户可读文案；未知错误使用兜底 key。 */
export function describeTaskCenterError(
  error: unknown,
  translate: (key: string) => string,
): string {
  if (error instanceof TaskCenterApiError) {
    const key = ERROR_MESSAGE_KEYS[error.code];
    if (key) {
      return translate(key);
    }
    return error.message || translate('tasksCenter.error.generic');
  }
  return translate('tasksCenter.error.generic');
}
