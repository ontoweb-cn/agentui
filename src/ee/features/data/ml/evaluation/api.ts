/**
 * aidevops 门户 API 客户端（评估任务）。
 *
 * 经 BFF `/api/bff/aidevops/api/v1/portal/*` 转 upstream `/api/v1/portal/*`：
 * BFF 负责登录态、超时与写权限（AIDEVOPS_ALLOW_WRITE），前端只依赖会话。
 * 契约来源：intellect-aidevops `myapp/frontend/src/pages/PortalJobs/api.ts`（portal-ui v1.1）。
 */

import { bffPath } from '@/utils/bff-base';

const BASE = bffPath('/aidevops/api/v1/portal');
const TIMEOUT_MS = 30_000;

export class PortalApiError extends Error {
  readonly code: string;

  constructor(message: string, code = 'PORTAL_ERROR') {
    super(message);
    this.name = 'PortalApiError';
    this.code = code;
  }
}

/** 能力未启用 / 服务不可达：页面据此展示「去 aidevops 打开」的兜底。 */
export function isPortalUnavailable(error: unknown): boolean {
  return (
    error instanceof PortalApiError &&
    [
      'AIDEVOPS_DISABLED',
      'AIDEVOPS_UNAVAILABLE',
      'AIDEVOPS_UPSTREAM_ERROR',
      '503',
      '502',
    ].includes(error.code)
  );
}

export function portalErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '请求失败';
}

interface Envelope<T> {
  status?: number;
  message?: string;
  result?: T;
  code?: string;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  try {
    const response = await fetch(`${BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });
    const text = await response.text();
    let body: Envelope<T> | null = null;
    try {
      body = text ? (JSON.parse(text) as Envelope<T>) : null;
    } catch {
      body = null;
    }
    if (!response.ok) {
      throw new PortalApiError(
        body?.message ?? `请求失败（HTTP ${response.status}）`,
        String(body?.code ?? response.status),
      );
    }
    if (body && typeof body.status === 'number' && body.status !== 0) {
      throw new PortalApiError(body.message || '请求失败', String(body.status));
    }
    return (body?.result ?? body) as T;
  } catch (error) {
    if ((error as { name?: string }).name === 'AbortError') {
      throw new PortalApiError('请求超时', 'TIMEOUT');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export interface PortalProject {
  id: number;
  name: string;
}

export interface PortalContext {
  enabled: boolean;
  username: string;
  is_admin: boolean;
  default_project: string;
  projects: PortalProject[];
}

export interface SchemaField {
  type: string;
  item_type?: string;
  label?: string;
  require?: number;
  choice?: Array<string | number>;
  range?: string;
  default?: unknown;
  placeholder?: string;
  describe?: string;
  editable?: number;
  sub_args?: Record<string, SchemaField>;
}

export type TemplateArgs = Record<string, Record<string, SchemaField>>;

export interface PortalTemplate {
  name: string;
  describe: string;
  image?: string | null;
  args: TemplateArgs;
  version: string;
  content_hash: string;
}

export interface PortalTask {
  task_id: number;
  name: string;
  template: string;
  creator: string;
  version?: string;
  description?: string;
  status: string;
  raw_status?: string;
  created_on?: string;
  changed_on?: string;
  run_id?: string;
  outputs?: string | null;
  metrics_ref?: Record<string, string> | null;
  tasks?: string[];
}

export interface ProgressInfo {
  available: boolean;
  reason?: string;
  phase?: string;
  samples_done?: number;
  samples_total?: number;
  percent?: number;
  updated_at?: string;
  source?: string;
  raw?: unknown;
}

export interface MetricsInfo {
  available: boolean;
  reason?: string;
  metrics?: Record<string, number | null>;
  per_class?: unknown;
  dataset?: Record<string, unknown>;
  finished_at?: string;
  source?: string;
  auc_note?: string;
  raw?: unknown;
}

export interface TaskCreatePayload {
  template: string;
  name: string;
  creator: string;
  client_request_id: string;
  project: string;
  version?: string;
  description?: string;
  args: Record<string, unknown>;
  resources: Record<string, unknown>;
}

export interface TaskCreateResult {
  task_id: number;
  name: string;
  client_request_id: string;
  deduplicated: boolean;
  status: string;
  version?: string;
  description?: string;
  run_id?: string;
}

export interface TaskLogsResult {
  task_id: number;
  status: string;
  logs: string | null;
  ref: {
    run_id?: string;
    argo_id?: string;
    tail?: number;
    view_url?: string;
    snippet?: string | null;
  } | null;
}

export interface TaskListQuery {
  project?: string;
  template?: string;
  status?: string;
  creator?: string;
  limit?: number;
  offset?: number;
}

export interface TaskListResult {
  items: PortalTask[];
  total: number;
  limit: number;
  offset: number;
  truncated?: boolean;
}

function toQuery(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query as Record<string, unknown>)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function getContext(): Promise<PortalContext> {
  return request<PortalContext>('/context');
}

export function listTemplates(): Promise<PortalTemplate[]> {
  return request<{ items: PortalTemplate[] }>('/templates').then(
    (result) => result.items ?? [],
  );
}

export function listTasks(query: TaskListQuery = {}): Promise<TaskListResult> {
  return request<TaskListResult>(`/tasks${toQuery(query)}`);
}

export function getTask(taskId: number): Promise<PortalTask> {
  return request<PortalTask>(`/tasks/${taskId}`);
}

export function getProgress(taskId: number): Promise<ProgressInfo> {
  return request<ProgressInfo>(`/tasks/${taskId}/progress`);
}

export function getMetrics(taskId: number): Promise<MetricsInfo> {
  return request<MetricsInfo>(`/tasks/${taskId}/metrics`);
}

export function getLogs(taskId: number, tail = 200): Promise<TaskLogsResult> {
  return request<TaskLogsResult>(`/tasks/${taskId}/logs${toQuery({ tail })}`);
}

export function createTask(
  payload: TaskCreatePayload,
): Promise<TaskCreateResult> {
  return request<TaskCreateResult>('/tasks', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function startTask(
  taskId: number,
): Promise<{ task_id: number; status: string; run_id?: string }> {
  return request(`/tasks/${taskId}/start`, { method: 'POST', body: '{}' });
}

export function stopTask(
  taskId: number,
): Promise<{ task_id: number; status: string }> {
  return request(`/tasks/${taskId}/stop`, { method: 'POST', body: '{}' });
}
