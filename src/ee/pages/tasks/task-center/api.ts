import { bffPath } from '@/utils/bff-base';
/**
 * ONTOWEB 统一任务中心客户端（宿主页 A3）。
 *
 * - 基址固定 `/api/bff/kg`（P3）：统一走宿主代理，由 BFF 注入租户/用户头并隔离宿主凭据；
 *   不再读取 `VITE_ONTOWEB_API_BASE`，避免与旧 `/sy` 通道口径不一；
 * - 同源 + credentials:'include'（cookie 会话），回退 localStorage Authorization；
 * - 统一解包 Result{success,code,message,data}，失败抛 TaskCenterApiError；
 * - 契约见 docs/taskcenter-host-manual.md §4/§5 与后端 TaskCenterDtos。
 */

export const API_BASE = bffPath('/kg');

export const REQUEST_TIMEOUT_MS = 20000;

export type TaskCapabilityKey = 'cancel' | 'pause' | 'resume' | 'retry';

export type TaskCapabilities = Record<TaskCapabilityKey, boolean>;

export interface TaskItem {
  taskUid: string;
  source: string;
  bizType: string;
  title: string;
  status: string;
  paused: boolean;
  displayStatus: string;
  progress?: number | null;
  progressMsg?: string | null;
  ownerId?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
  startedAt?: string | null;
  doneAt?: string | null;
  error?: string | null;
}

export interface TaskDetail extends TaskItem {
  tenantId?: string | null;
  spaceType?: string | null;
  spaceId?: string | null;
  resultRef?: string | null;
  idemKey?: string | null;
  retryOf?: string | null;
  counters?: Record<string, number> | null;
  capabilities: TaskCapabilities;
  /** 能力为 false 的原因（RK-05，仅回传不可用键） */
  denyReasons?: Partial<Record<TaskCapabilityKey, string>> | null;
  /** true=详情读自镜像快照（MCP 不可用降级，RK-04） */
  degraded?: boolean;
  /** 镜像快照同步时间（降级时提示数据新鲜度） */
  dataAsOf?: string | null;
}

export interface TaskListResult {
  items: TaskItem[];
  nextCursor: string | null;
  hasMore: boolean;
  warnings: string[];
  /** true=本次结果非全集（本地池/MCP 触顶，RK-03） */
  truncated?: boolean;
  /** 本次生效的单表池上限 */
  poolLimit?: number;
}

export interface TaskEvent {
  id: number;
  ts?: string | null;
  level?: string | null;
  event?: string | null;
  message?: string | null;
}

export interface TaskEventPage {
  items: TaskEvent[];
  nextAfterId: number;
  note?: string | null;
}

export interface TaskOperationResult {
  taskUid: string;
  status: string;
  displayStatus: string;
  paused: boolean;
  changed?: boolean;
  retried?: boolean;
  retryOf?: string | null;
}

export interface TaskListQuery {
  status?: string;
  bizType?: string;
  source?: string;
  spaceType?: string;
  spaceId?: string;
  ownerId?: string;
  keyword?: string;
  createdFrom?: string;
  createdTo?: string;
  cursor?: string;
  limit?: number;
}

export class TaskCenterApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'TaskCenterApiError';
    this.code = code;
    this.status = status;
  }
}

interface ResultEnvelope {
  success?: boolean;
  code?: string;
  message?: string;
  data?: unknown;
}

function readToken(): string | null {
  try {
    return localStorage.getItem('Authorization');
  } catch {
    return null;
  }
}

function withBearer(token: string): string {
  if (token.startsWith('Bearer ')) {
    return token;
  }
  return token.split('.').length === 3 ? `Bearer ${token}` : token;
}

function buildSearch(
  params: Record<string, string | number | undefined | null>,
): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

export async function request<T>(
  path: string,
  init: RequestInit = {},
  allowRetry = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = readToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', withBearer(token));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });

    if (response.status === 401 && allowRetry) {
      return await request<T>(path, init, false);
    }

    const text = await response.text();
    let envelope: ResultEnvelope | null = null;
    try {
      envelope = text ? (JSON.parse(text) as ResultEnvelope) : null;
    } catch {
      envelope = null;
    }

    if (!response.ok || envelope?.success === false) {
      throw new TaskCenterApiError(
        envelope?.message ?? response.statusText ?? 'Request failed',
        envelope?.code ?? String(response.status),
        response.status,
      );
    }

    if (envelope && typeof envelope === 'object' && 'data' in envelope) {
      return envelope.data as T;
    }
    return envelope as T;
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new TaskCenterApiError('Request timeout', 'TIMEOUT', 504);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function listTasks(
  query: TaskListQuery = {},
  cursor?: string | null,
): Promise<TaskListResult> {
  const search = buildSearch({
    status: query.status,
    biz_type: query.bizType,
    source: query.source,
    space_type: query.spaceType,
    space_id: query.spaceId,
    owner_id: query.ownerId,
    keyword: query.keyword,
    created_from: query.createdFrom,
    created_to: query.createdTo,
    cursor: cursor ?? query.cursor,
    limit: query.limit,
  });
  return request<TaskListResult>(`/api/taskcenter/tasks${search}`);
}

export function getTask(taskUid: string): Promise<TaskDetail> {
  return request<TaskDetail>(
    `/api/taskcenter/tasks/${encodeURIComponent(taskUid)}`,
  );
}

export function getTaskEvents(
  taskUid: string,
  afterId = 0,
  limit = 50,
): Promise<TaskEventPage> {
  return request<TaskEventPage>(
    `/api/taskcenter/tasks/${encodeURIComponent(taskUid)}/events${buildSearch({
      after_id: afterId,
      limit,
    })}`,
  );
}

export function operateTask(
  taskUid: string,
  operation: TaskCapabilityKey,
): Promise<TaskOperationResult> {
  return request<TaskOperationResult>(
    `/api/taskcenter/tasks/${encodeURIComponent(taskUid)}/${operation}`,
    { method: 'POST' },
  );
}
