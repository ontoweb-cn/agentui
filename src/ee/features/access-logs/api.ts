/**
 * 组件访问日志客户端（用户设置 → 访问日志，仅管理员）。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/accesslogs/*`（经 BFF 代理）：
 * 列表 / 详情 / 清理（早于某时间）。写入端点属组件上报通道，前端不使用。
 */

import { tgcRequest } from '@/utils/tgc-api-client';
import type { PageResult } from '@/ee/features/policies/api';

const BASE = '/api/v1/accesslogs';

export type AccessLogStatus = 'ok' | 'error' | 'timeout';

export interface AccessLog {
  id: number;
  componentId: string;
  name: string;
  startedAt: string;
  durationMs: number;
  status: AccessLogStatus;
  request?: string | null;
  response?: string | null;
  userId: string;
  createdAt?: string;
}

export interface ListAccessLogQuery {
  componentId?: string;
  status?: AccessLogStatus | '';
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
  withTotal?: boolean;
}

export const listAccessLogs = (q: ListAccessLogQuery = {}) => {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries({
    componentId: q.componentId,
    status: q.status,
    from: q.from,
    to: q.to,
    limit: q.limit,
    cursor: q.cursor,
    withTotal: q.withTotal ? '1' : undefined,
  })) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return tgcRequest<PageResult<AccessLog>>(
    `${BASE}${qs ? `?${qs}` : ''}`,
  );
};

export const getAccessLog = (id: number) =>
  tgcRequest<AccessLog>(`${BASE}/${id}`);

export const purgeAccessLogs = (before: string) =>
  tgcRequest<{ deleted: number }>(
    `${BASE}/_purge?before=${encodeURIComponent(before)}`,
    { method: 'POST' },
  );
