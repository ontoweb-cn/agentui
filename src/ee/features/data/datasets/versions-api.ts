import { bffPath } from '@/utils/bff-base';
/**
 * 数据集版本客户端（#50/#52，D28-A 单源=tgc 后端）。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/datasets/{id}/versions`（经 BFF 代理）：
 * - 读：租户内可见；写（新增/删除）：仅管理员
 * - 列表是 keyset 分页：`{items, nextCursor, hasMore, total?}`
 *
 * 与「文件列表」不同：版本是数据集级历史快照记录，不依赖 kb-app。
 */

export const TGC_DATASET_API_BASE = bffPath('/tgc-aihub');

export interface DatasetVersion {
  id: number;
  datasetId: string;
  version: string;
  note: string;
  itemCount: number;
  createdBy: string;
  createdAt: string;
}

export interface VersionListPage {
  items: DatasetVersion[];
  nextCursor: string;
  hasMore: boolean;
  total?: number;
}

export class DatasetVersionApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'DatasetVersionApiError';
    this.code = code;
    this.status = status;
  }
}

interface Envelope<T> {
  code?: string | number;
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
    headers.set('Authorization', token);
  }

  const response = await fetch(`${TGC_DATASET_API_BASE}${path}`, {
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
  const code = env?.code;
  const okCode = code === undefined || code === 'OK' || code === 0;
  if (!response.ok || !okCode) {
    throw new DatasetVersionApiError(
      env?.message ?? response.statusText ?? '请求失败',
      String(code ?? response.status),
      response.status,
    );
  }
  return (env?.data ?? ({} as T)) as T;
}

/** 版本列表（keyset 分页）。 */
export async function listDatasetVersions(
  datasetId: string,
  opts: { limit?: number; cursor?: string; withTotal?: boolean } = {},
): Promise<VersionListPage> {
  const qs = new URLSearchParams();
  if (opts.limit) qs.set('limit', String(opts.limit));
  if (opts.cursor) qs.set('cursor', opts.cursor);
  if (opts.withTotal) qs.set('withTotal', '1');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const data = await request<VersionListPage>(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/versions${suffix}`,
  );
  return {
    items: data.items ?? [],
    nextCursor: data.nextCursor ?? '',
    hasMore: Boolean(data.hasMore),
    total: data.total,
  };
}

/** 新增版本（仅管理员）。同名版本 → 409。 */
export async function createDatasetVersion(
  datasetId: string,
  payload: { version: string; note?: string; itemCount?: number },
): Promise<DatasetVersion> {
  return request<DatasetVersion>(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/versions`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

/** 删除版本（仅管理员）。 */
export async function deleteDatasetVersion(
  datasetId: string,
  id: number,
): Promise<void> {
  await request<unknown>(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/versions/${id}`,
    { method: 'DELETE' },
  );
}
