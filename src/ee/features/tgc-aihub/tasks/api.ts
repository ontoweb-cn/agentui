import { bffPath } from '@/utils/bff-base';
/**
 * tgc-aihub 统一任务中心客户端（B6c）。
 *
 * 基址 `/api/bff/tgc-aihub`（BFF 白名单只放行 `/api/v1/**`，其余 404）：
 * - BFF 注入 `X-Tenant-Id` / `X-User-Id` / `X-User-Role` / `X-Request-Id`（X8）；
 * - 信封 `{code,message,data}`，`code==='OK'` 为成功；失败抛 TgcTaskApiError；
 * - 同源 + credentials:'include'（宿主会话）。
 *
 * 契约来源：tgc-aihub-backend `internal/tasks/service/service.go`（ListResult / DetailView /
 * EventView / OpView）与 `internal/annotations/taskcenter.go`（G4 同库源投影）。
 */

export const TGC_TASK_API_BASE = bffPath('/tgc-aihub');

/** 前端预算需大于 BFF 读超时（60s 上游读），否则看不到 BFF 的降级语义。 */
export const TGC_TASK_TIMEOUT_MS = 35_000;

export type TaskCapabilityKey =
  | 'cancel'
  | 'pause'
  | 'resume'
  | 'retry'
  | 'start'
  | 'delete';

export interface TgcTask {
  taskUid: string;
  source: string;
  origin?: string;
  domain?: string;
  bizType: string;
  externalId?: string;
  title: string;
  status: string;
  rawStatus?: string;
  paused: boolean;
  displayStatus: string;
  progress?: number | null;
  progressMsg?: string | null;
  error?: string | null;
  ownerId?: string | null;
  ownerName?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
  startedAt?: string | null;
  doneAt?: string | null;
  sourceUrl?: string | null;
  resultRef?: string | null;
  extra?: string | Record<string, unknown> | null;
  /**
   * 列表行的能力快照。后端镜像表把它存成 JSON 列，列表接口原样返回**字符串**；
   * 详情接口才解析成对象。用 `parseRowCapabilities()` 归一化后再判断，避免
   * 行内「停止」按钮在不支持的任务上仍然可点（点了必 403）。
   */
  capabilities?: string | Partial<Record<TaskCapabilityKey, boolean>>;
}

/** 把列表行的 capabilities（JSON 字符串或对象）归一化成布尔表。 */
export function parseRowCapabilities(
  task: Pick<TgcTask, 'capabilities'>,
): Partial<Record<TaskCapabilityKey, boolean>> {
  const raw = task.capabilities;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Partial<Record<TaskCapabilityKey, boolean>>)
      : {};
  } catch {
    return {};
  }
}

export interface TgcTaskSource {
  name: string;
  /**
   * 部署侧开关（ONTOWEB_SYNC_ENABLED 等）。false 时该源不会同步任何任务，
   * 前端显示「未启用」而不是「空列表」，避免把配置缺失误判为无数据。
   */
  enabled?: boolean;
  healthy: boolean;
  degraded: boolean;
  lastDiscoverAt?: string | null;
  lastError?: string | null;
}

export interface TgcTaskListResult {
  items: TgcTask[];
  nextCursor: string;
  hasMore: boolean;
  warnings?: string[];
  ownerFilterApplied?: boolean;
  sources?: TgcTaskSource[];
}

export interface TgcTaskDetail {
  task: TgcTask;
  capabilities: Partial<Record<TaskCapabilityKey, boolean>>;
  denyReasons?: Partial<Record<TaskCapabilityKey, string>>;
  extra?: Record<string, unknown>;
  degraded?: boolean;
  dataAsOf?: string | null;
}

export interface TgcTaskEvent {
  id: number;
  ts: string;
  level: string;
  event: string;
  message: string;
}

export interface TgcTaskEventResult {
  items: TgcTaskEvent[];
  nextAfterId: number;
}

export interface TgcTaskContext {
  user: { id?: string; role?: string; tenant?: string; admin?: boolean };
  visibility: string;
  operate: string;
  sources: TgcTaskSource[];
  vocab?: { domains?: string[]; sources?: string[]; statuses?: string[] };
}

export interface TgcTaskOpResult {
  taskUid: string;
  status: string;
  displayStatus: string;
  paused: boolean;
  changed: boolean;
  retried?: boolean;
  retryOf?: string;
}

export interface TgcJobCreateInput {
  template: 'llama-factory-sft' | 'model-evaluation';
  name: string;
  creator: string;
  client_request_id: string;
  project?: string;
  version?: string;
  description?: string;
  args: Record<string, unknown>;
  resources?: Record<string, unknown>;
  start: boolean;
}

export interface TgcJobCreateResult {
  task_id: number;
  name: string;
  client_request_id: string;
  deduplicated: boolean;
  status: string;
  run_id?: string;
}

export interface TgcTaskListQuery {
  source?: string;
  domain?: string;
  bizType?: string;
  status?: string;
  owner?: 'all' | 'me';
  keyword?: string;
  cursor?: string;
  limit?: number;
}

export class TgcTaskApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'TgcTaskApiError';
    this.code = code;
    this.status = status;
  }
}

interface Envelope {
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
  if (token.startsWith('Bearer ')) return token;
  return token.split('.').length === 3 ? `Bearer ${token}` : token;
}

async function requestTgcTask<T>(
  path: string,
  init: RequestInit = {},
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
  const timer = setTimeout(() => controller.abort(), TGC_TASK_TIMEOUT_MS);
  const callerSignal = init.signal;
  const relayAbort = () => controller.abort();
  if (callerSignal) {
    if (callerSignal.aborted) controller.abort();
    else callerSignal.addEventListener('abort', relayAbort);
  }

  try {
    const response = await fetch(`${TGC_TASK_API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });
    const text = await response.text();
    let envelope: Envelope | null = null;
    try {
      envelope = text ? (JSON.parse(text) as Envelope) : null;
    } catch {
      envelope = null;
    }
    if (!response.ok || (envelope?.code && envelope.code !== 'OK')) {
      throw new TgcTaskApiError(
        envelope?.message ?? response.statusText ?? '请求失败',
        envelope?.code ?? String(response.status),
        response.status,
      );
    }
    return (envelope?.data ?? ({} as T)) as T;
  } catch (error) {
    if ((error as { name?: string } | null)?.name === 'AbortError') {
      throw new TgcTaskApiError('请求超时', 'TIMEOUT', 504);
    }
    throw error;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', relayAbort);
  }
}

const TASK_QUERY_PARAM_NAMES: Partial<Record<keyof TgcTaskListQuery, string>> =
  {
    bizType: 'biz_type',
  };

export function toTgcTaskQueryString(q: TgcTaskListQuery): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === '' || v === 'all') continue;
    const queryName = TASK_QUERY_PARAM_NAMES[k as keyof TgcTaskListQuery] ?? k;
    params.set(queryName, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : '';
}

export function getTaskContext(signal?: AbortSignal): Promise<TgcTaskContext> {
  return requestTgcTask<TgcTaskContext>('/api/v1/tasks/context', { signal });
}

export function listTgcTasks(
  q: TgcTaskListQuery = {},
  signal?: AbortSignal,
): Promise<TgcTaskListResult> {
  return requestTgcTask<TgcTaskListResult>(
    `/api/v1/tasks${toTgcTaskQueryString(q)}`,
    { signal },
  );
}

export function getTgcTask(
  uid: string,
  signal?: AbortSignal,
): Promise<TgcTaskDetail> {
  return requestTgcTask<TgcTaskDetail>(
    `/api/v1/tasks/${encodeURIComponent(uid)}`,
    { signal },
  );
}

export function refreshTgcTask(
  uid: string,
  signal?: AbortSignal,
): Promise<TgcTaskDetail> {
  return requestTgcTask<TgcTaskDetail>(
    `/api/v1/tasks/${encodeURIComponent(uid)}/refresh`,
    { method: 'POST', signal },
  );
}

export function getTgcTaskEvents(
  uid: string,
  afterId = 0,
  limit = 50,
  signal?: AbortSignal,
): Promise<TgcTaskEventResult> {
  const qs = `?after_id=${afterId}&limit=${limit}`;
  return requestTgcTask<TgcTaskEventResult>(
    `/api/v1/tasks/${encodeURIComponent(uid)}/events${qs}`,
    { signal },
  );
}

export function operateTgcTask(
  uid: string,
  op: TaskCapabilityKey,
  signal?: AbortSignal,
): Promise<TgcTaskOpResult> {
  return requestTgcTask<TgcTaskOpResult>(
    `/api/v1/tasks/${encodeURIComponent(uid)}/${op}`,
    { method: 'POST', signal },
  );
}

export function createTgcJob(
  input: TgcJobCreateInput,
  signal?: AbortSignal,
): Promise<TgcJobCreateResult> {
  return requestTgcTask<TgcJobCreateResult>('/api/v1/tasks/jobs', {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  });
}
