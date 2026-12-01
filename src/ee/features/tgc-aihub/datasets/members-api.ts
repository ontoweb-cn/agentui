/**
 * 数据集成员客户端（G13 加入项目用）。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/datasets/:id/members`（经 BFF 代理）：
 * - BFF 注入 `X-Tenant-Id` / `X-User-Id` / `X-User-Role`（X8 已实施）
 * - 后端 `dataset_member` 为 `(tenant_id,dataset_id,member_id)` 唯一 → upsert 幂等，
 *   重复加入不会报错（可安全重试）
 *
 * 为什么单独一个文件：数据集**列表**来自 kb-app（`knowledge-service.listDataset`），
 * 而**成员关系**在 tgc-aihub-backend —— 两者上游不同，不能放同一个 service（见
 * outline/b6d-g12-g13-research.md §2.3）。
 */

export const TGC_DATASET_API_BASE = '/api/bff/tgc-aihub';

/** 成员角色（与后端 `internal/datasets` 三档一致）。 */
export type DatasetMemberRole = 'viewer' | 'editor' | 'owner';

export interface DatasetMember {
  id: number;
  datasetId: string;
  memberId: string;
  role: DatasetMemberRole;
  grantedBy: string;
  createdAt: string;
}

export class DatasetMemberApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'DatasetMemberApiError';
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
  if (!response.ok || (env?.code && env.code !== 'OK')) {
    throw new DatasetMemberApiError(
      env?.message ?? response.statusText ?? '请求失败',
      env?.code ?? String(response.status),
      response.status,
    );
  }
  return (env?.data ?? ({} as T)) as T;
}

/** 列出某数据集的成员。 */
export async function listDatasetMembers(datasetId: string): Promise<DatasetMember[]> {
  const data = await request<{ items?: DatasetMember[] }>(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/members`,
  );
  return data.items ?? [];
}

/** 添加/更新成员（后端为 upsert，重复调用幂等）。 */
export async function upsertDatasetMember(
  datasetId: string,
  memberId: string,
  role: DatasetMemberRole = 'viewer',
): Promise<DatasetMember> {
  return request<DatasetMember>(
    `/api/v1/datasets/${encodeURIComponent(datasetId)}/members`,
    {
      method: 'POST',
      body: JSON.stringify({ memberId, role }),
    },
  );
}

/** 批量加入：逐个 upsert，返回成功/失败分类（不因个别失败整体抛错）。 */
export async function joinDatasets(
  datasetIds: string[],
  memberId: string,
  role: DatasetMemberRole = 'viewer',
): Promise<{
  ok: string[];
  failed: { id: string; name: string; error: string }[];
}> {
  const ok: string[] = [];
  const failed: { id: string; name: string; error: string }[] = [];
  for (const id of datasetIds) {
    try {
      await upsertDatasetMember(id, memberId, role);
      ok.push(id);
    } catch (e) {
      failed.push({ id, name: id, error: (e as Error).message || String(e) });
    }
  }
  return { ok, failed };
}
