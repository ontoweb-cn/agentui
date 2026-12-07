import { bffPath } from '@/utils/bff-base';
/**
 * 资源成员客户端（D34-A：通用资源成员模型）。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/resources/{type}/{id}/members`（经 BFF 代理）：
 * - BFF 注入 `X-Tenant-Id` / `X-User-Id` / `X-User-Role`（X8 已实施）
 * - 后端 `dataset_member` 为 `(tenant_id,dataset_id,member_id)` 唯一 → upsert 幂等，
 *   重复加入不会报错（可安全重试）
 *
 * 为什么单独一个文件：资源**列表**来自 kb-app / canvas（各自上游），
 * 而**成员关系**在 tgc-aihub-backend —— 两者上游不同，不能放同一个 service。
 *
 * 资源类型只支持 `application | dataset`（knowledge=dataset 同实体、system 无实体、
 * ontology 待 ontoweb-kg 资源级 ACL）。
 */

export const TGC_RESOURCE_API_BASE = bffPath('/tgc-aihub');

/** 可授权的资源类型（写入白名单，与后端一致）。 */
export type ResourceType = 'application' | 'dataset';

/** 成员角色（与后端 `internal/datasets` 三档一致）。 */
export type ResourceMemberRole = 'viewer' | 'editor' | 'owner';

export interface ResourceMember {
  id: number;
  resourceType: ResourceType;
  resourceId: string;
  memberId: string;
  role: ResourceMemberRole;
  grantedBy: string;
  createdAt: string;
}

interface DatasetMemberCompat {
  id: number;
  datasetId?: string;
  memberId: string;
  role: ResourceMemberRole;
  grantedBy: string;
  createdAt: string;
}

export class ResourceMemberApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ResourceMemberApiError';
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

  const response = await fetch(`${TGC_RESOURCE_API_BASE}${path}`, {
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
    throw new ResourceMemberApiError(
      env?.message ?? response.statusText ?? '请求失败',
      env?.code ?? String(response.status),
      response.status,
    );
  }
  return (env?.data ?? ({} as T)) as T;
}

/** 列出某资源的成员（只返回生效中）。 */
export async function listResourceMembers(
  type: ResourceType,
  resourceId: string,
): Promise<ResourceMember[]> {
  const data = await request<{ items?: ResourceMember[] }>(
    `/api/v1/resources/${type}/${encodeURIComponent(resourceId)}/members`,
  );
  return data.items ?? [];
}

/**
 * 通用资源接口会要求调用者先成为资源成员，导致首次管理时只能得到 403。
 * 数据集旧接口保持租户内可读，用于成员列表的兼容回退；写操作仍走通用资源接口。
 */
export async function listDatasetMembersCompat(
  resourceId: string,
): Promise<ResourceMember[]> {
  const data = await request<{ items?: DatasetMemberCompat[] }>(
    `/api/v1/datasets/${encodeURIComponent(resourceId)}/members`,
  );
  return (data.items ?? []).map((member) => ({
    id: member.id,
    resourceType: 'dataset',
    resourceId: member.datasetId || resourceId,
    memberId: member.memberId,
    role: member.role,
    grantedBy: member.grantedBy,
    createdAt: member.createdAt,
  }));
}

/** 添加/更新成员（后端 upsert 幂等；撤销后重授权会复用同一行）。 */
export async function upsertResourceMember(
  type: ResourceType,
  resourceId: string,
  memberId: string,
  role: ResourceMemberRole = 'viewer',
): Promise<ResourceMember> {
  return request<ResourceMember>(
    `/api/v1/resources/${type}/${encodeURIComponent(resourceId)}/members`,
    { method: 'POST', body: JSON.stringify({ memberId, role }) },
  );
}

/** 撤销成员（软撤销）。 */
export async function revokeResourceMember(
  type: ResourceType,
  resourceId: string,
  memberId: string,
): Promise<void> {
  await request<unknown>(
    `/api/v1/resources/${type}/${encodeURIComponent(resourceId)}/members/${encodeURIComponent(memberId)}`,
    { method: 'DELETE' },
  );
}

/** 我参与的资源 id 列表（D34-A：「已加入」态一次拉取，避免 N 次请求）。 */
export async function listMyResources(type: ResourceType): Promise<string[]> {
  const data = await request<{ items?: string[] }>(
    `/api/v1/resources/members/me?type=${type}`,
  );
  return data.items ?? [];
}

/** 批量加入的失败项（对应后端 FailedItem：`type` 是资源类型，`resourceId` 是资源 id）。 */
export interface BatchJoinFailedItem {
  type: ResourceType;
  resourceId: string;
  memberId: string;
  error: string;
}

/** 批量加入（仅管理员；替他人加成员的 G13 场景）。 */
export async function batchJoinResources(
  memberIds: string[],
  items: { type: ResourceType; id: string }[],
  role: ResourceMemberRole = 'viewer',
): Promise<{ ok: string[]; skipped: string[]; failed: BatchJoinFailedItem[] }> {
  return request('/api/v1/resources/members/batch', {
    method: 'POST',
    body: JSON.stringify({ memberIds, items, role }),
  });
}
