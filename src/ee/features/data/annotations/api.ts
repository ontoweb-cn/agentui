import { bffPath } from '@/utils/bff-base';
/**
 * 标注中心（QA 轨 F0）客户端。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/annotations/*`（经 BFF 代理）：
 * - BFF 注入 `X-Tenant-Id` / `X-User-Id` / `X-User-Role`；
 * - 信封 `{code,message,data}`，`code==='OK'` 为成功；
 * - keyset 分页 `{items,nextCursor,hasMore,total?}`。
 *
 * 契约来源：tgc-aihub-backend `internal/annotations/{handler,store}.go`。
 */

export const ANNOTATION_API_BASE = bffPath('/tgc-aihub');

export type AnnotationTaskStatus =
  | 'draft'
  | 'assigned'
  | 'annotating'
  | 'reviewing'
  | 'completed'
  | 'stopped';

export type AnnotationItemStatus =
  | 'pending'
  | 'annotating'
  | 'submitted'
  | 'approved'
  | 'rejected';

export interface AnnotationTask {
  id: number;
  title: string;
  datasetId: string;
  datasetVersionId?: number | null;
  instruction: string;
  mode: 'single' | 'split';
  reviewEnabled: boolean;
  payloadSchema?: string | null;
  snapshotMode?: 'id_only' | 'prompt';
  status: AnnotationTaskStatus;
  itemCount: number;
  createdBy: string;
  deadlineAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnnotationAssignment {
  id: number;
  taskId: number;
  userId: string;
  quota: number;
  reviewerId?: string;
  role: string;
  status: 'active' | 'closed';
  createdAt: string;
  updatedAt: string;
}

export interface AnnotationItem {
  id: number;
  taskId: number;
  datasetItemId: string;
  seq: number;
  contentSnapshot?: string | null;
  assigneeId: string;
  status: AnnotationItemStatus;
  createdAt: string;
}

export interface AnnotationRecord {
  id: number;
  taskId: number;
  itemId: number;
  annotatorId: string;
  payload?: string | null;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  round: number;
  submittedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AnnotationRecordView {
  id: number;
  itemId: number;
  seq: number;
  annotatorId: string;
  payload?: string | null;
  status: string;
  round: number;
  submittedAt?: string | null;
  contentPrompt?: string | null;
}

export interface AssigneeProgress {
  userId: string;
  quota: number;
  submitted: number;
  approved: number;
  rejected: number;
  progress: number;
  status: string;
  reviewer?: string;
  reviewProgress?: number;
  passRate?: number;
  reviewStatus?: string;
}

export interface AnnotationProgress {
  taskId: number;
  status: string;
  itemCount: number;
  reviewEnabled: boolean;
  completedItems: number;
  totalProgress: number;
  assignees: AssigneeProgress[];
}

export interface AnnotationTaskPage {
  items: AnnotationTask[];
  nextCursor: string;
  hasMore: boolean;
  total?: number;
}

export interface CreateAnnotationTaskInput {
  title: string;
  datasetId: string;
  datasetVersionId?: number | null;
  instruction?: string;
  mode?: 'single' | 'split';
  reviewEnabled?: boolean;
  itemIds: string[];
  payloadSchema?: string;
  deadlineAt?: string;
}

export interface ReviewBatchResult {
  reviewed: { id: number; recordId: number; decision: string }[];
  failed: { recordId: number; code: string; message: string }[];
}

export class AnnotationApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'AnnotationApiError';
    this.code = code;
    this.status = status;
  }
}

interface Envelope<T> {
  code?: string;
  message?: string;
  data?: T;
}

function readToken(): string | null {
  try {
    return localStorage.getItem('Authorization');
  } catch {
    return null;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = readToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', token.startsWith('Bearer ') ? token : token);
  }
  const response = await fetch(`${ANNOTATION_API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await response.text();
  let env: Envelope<T> | null = null;
  try {
    env = text ? (JSON.parse(text) as Envelope<T>) : null;
  } catch {
    env = null;
  }
  if (!response.ok || (env?.code && env.code !== 'OK')) {
    throw new AnnotationApiError(
      env?.message ?? response.statusText ?? '请求失败',
      env?.code ?? String(response.status),
      response.status,
    );
  }
  return (env?.data ?? ({} as T)) as T;
}

export function listAnnotationTasks(
  q: {
    status?: string;
    keyword?: string;
    limit?: number;
    cursor?: string;
    withTotal?: boolean;
  } = {},
  signal?: AbortSignal,
): Promise<AnnotationTaskPage> {
  const params = new URLSearchParams();
  if (q.status) params.set('status', q.status);
  if (q.keyword) params.set('keyword', q.keyword);
  if (q.limit) params.set('limit', String(q.limit));
  if (q.cursor) params.set('cursor', q.cursor);
  if (q.withTotal) params.set('withTotal', 'true');
  const qs = params.toString();
  return request<AnnotationTaskPage>(
    `/api/v1/annotations/tasks${qs ? `?${qs}` : ''}`,
    { signal },
  );
}

export function getAnnotationTask(
  id: number,
  signal?: AbortSignal,
): Promise<{ task: AnnotationTask; assignees: AnnotationAssignment[] }> {
  return request(`/api/v1/annotations/tasks/${id}`, { signal });
}

export function createAnnotationTask(
  input: CreateAnnotationTaskInput,
  signal?: AbortSignal,
): Promise<AnnotationTask> {
  return request(`/api/v1/annotations/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
    signal,
  });
}

export function updateAnnotationTask(
  id: number,
  patch: { title?: string; instruction?: string; deadlineAt?: string },
): Promise<AnnotationTask> {
  return request(`/api/v1/annotations/tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteAnnotationTask(id: number): Promise<{ deleted: number }> {
  return request(`/api/v1/annotations/tasks/${id}`, { method: 'DELETE' });
}

export function assignAnnotationTask(
  id: number,
  assignments: { userId: string; quota: number; reviewerId?: string }[],
): Promise<{ assignments: AnnotationAssignment[] }> {
  return request(`/api/v1/annotations/tasks/${id}/assignments`, {
    method: 'POST',
    body: JSON.stringify({ assignments }),
  });
}

export function cancelAnnotationAssignment(
  id: number,
  userId: string,
): Promise<unknown> {
  return request(
    `/api/v1/annotations/tasks/${id}/assignments/${encodeURIComponent(userId)}`,
    { method: 'DELETE' },
  );
}

export function closeAnnotationAssignment(
  id: number,
  userId: string,
): Promise<unknown> {
  return request(
    `/api/v1/annotations/tasks/${id}/assignments/${encodeURIComponent(userId)}/close`,
    { method: 'POST' },
  );
}

export function getAnnotationProgress(
  id: number,
  signal?: AbortSignal,
): Promise<AnnotationProgress> {
  return request(`/api/v1/annotations/tasks/${id}/progress`, { signal });
}

export function listAnnotationItems(
  id: number,
  q: { mine?: boolean; limit?: number } = {},
  signal?: AbortSignal,
): Promise<{ items: AnnotationItem[]; total: number; returned: number }> {
  const params = new URLSearchParams();
  if (q.mine) params.set('mine', 'true');
  if (q.limit) params.set('limit', String(q.limit));
  const qs = params.toString();
  return request(`/api/v1/annotations/tasks/${id}/items${qs ? `?${qs}` : ''}`, {
    signal,
  });
}

export function getMyAnnotationRecord(
  itemId: number,
  signal?: AbortSignal,
): Promise<{ record: AnnotationRecord | null }> {
  return request(`/api/v1/annotations/items/${itemId}/records/mine`, {
    signal,
  });
}

/**
 * 单条标注记录详情（审核页「详情」）。
 * 权限：本人 / 管理员 / 任务创建者 / 该标注员的审核人；其余 403。
 */
export function getAnnotationRecord(
  recordId: number,
  signal?: AbortSignal,
): Promise<AnnotationRecord> {
  return request(`/api/v1/annotations/records/${recordId}`, { signal });
}

export function saveMyAnnotationRecord(
  itemId: number,
  payload: Record<string, unknown>,
  submit: boolean,
): Promise<AnnotationRecord> {
  return request(`/api/v1/annotations/items/${itemId}/records/mine`, {
    method: 'PUT',
    body: JSON.stringify({ payload, submit }),
  });
}

export function finishMyAnnotations(
  id: number,
): Promise<{ submitted: number }> {
  return request(`/api/v1/annotations/tasks/${id}/finish`, { method: 'POST' });
}

export function stopAnnotationTask(
  id: number,
): Promise<{ taskId: number; status: string }> {
  return request(`/api/v1/annotations/tasks/${id}/stop`, { method: 'POST' });
}

export function listAnnotationRecords(
  id: number,
  q: { annotatorId?: string; limit?: number } = {},
  signal?: AbortSignal,
): Promise<{ items: AnnotationRecordView[]; returned: number }> {
  const params = new URLSearchParams();
  if (q.annotatorId) params.set('annotatorId', q.annotatorId);
  if (q.limit) params.set('limit', String(q.limit));
  const qs = params.toString();
  return request(
    `/api/v1/annotations/tasks/${id}/records${qs ? `?${qs}` : ''}`,
    { signal },
  );
}

export function reviewAnnotationRecord(
  recordId: number,
  decision: 'approved' | 'rejected',
  comment = '',
): Promise<{ id: number; decision: string; round: number }> {
  return request(`/api/v1/annotations/records/${recordId}/review`, {
    method: 'POST',
    body: JSON.stringify({ decision, comment }),
  });
}

export function reviewAnnotationBatch(
  recordIds: number[],
  decision: 'approved' | 'rejected',
  comment = '',
): Promise<ReviewBatchResult> {
  return request(`/api/v1/annotations/records/review/batch`, {
    method: 'POST',
    body: JSON.stringify({ recordIds, decision, comment }),
  });
}

/** 导出下载：浏览器直接导航到带凭据的 BFF 路径（cookie + Authorization 由 fetch 前置校验后跳转）。 */
export async function downloadAnnotationExport(
  id: number,
  format: 'jsonl' | 'csv',
): Promise<void> {
  const headers = new Headers();
  const token = readToken();
  if (token)
    headers.set('Authorization', token.startsWith('Bearer ') ? token : token);
  const response = await fetch(
    `${ANNOTATION_API_BASE}/api/v1/annotations/tasks/${id}/export?format=${format}`,
    { headers, credentials: 'include' },
  );
  if (!response.ok) {
    let message = '导出失败';
    try {
      const env = (await response.json()) as Envelope<unknown>;
      message = env.message ?? message;
    } catch {
      // 非 JSON 响应保持默认文案
    }
    throw new AnnotationApiError(
      message,
      String(response.status),
      response.status,
    );
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const match = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const filename = match
    ? decodeURIComponent(match[1])
    : `annotation-${id}.${format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** 解析条目快照里的题干（JSON {prompt}）。 */
export function itemPrompt(
  item: Pick<AnnotationItem, 'contentSnapshot'>,
): string {
  if (!item.contentSnapshot) return '';
  try {
    const v = JSON.parse(item.contentSnapshot) as { prompt?: string };
    return v.prompt ?? '';
  } catch {
    return '';
  }
}
