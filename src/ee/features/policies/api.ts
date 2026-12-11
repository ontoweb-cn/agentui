/**
 * 策略域客户端：敏感词与成长记录。
 *
 * 打 `tgc-aihub-backend` 的 `/api/v1/policies/*`（经 BFF 代理）：
 * - 敏感词：读写均仅管理员；导入为 multipart（≤10MB），模板/导出为 CSV 下载。
 * - 成长记录：读要求已登录身份；写仅管理员。
 *
 * 契约来源：tgc-aihub-backend `internal/policies/{handler,store}.go`。
 */

import { tgcDownload, tgcRequest } from '@/utils/tgc-api-client';

const BASE = '/api/v1/policies';

export interface PageResult<T> {
  items: T[];
  nextCursor?: string;
  hasMore: boolean;
  total?: number;
}

export interface SensitiveWord {
  id: number;
  word: string;
  category: string;
  enabled: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface GrowthRecord {
  id: number;
  appId: string;
  version: string;
  publisher: string;
  publishedAt: string;
  summary: string;
  snapshot?: string | null;
  createdAt: string;
}

export interface ListSensitiveWordQuery {
  keyword?: string;
  enabled?: boolean;
  limit?: number;
  cursor?: string;
  withTotal?: boolean;
}

export interface ListGrowthRecordQuery {
  appId?: string;
  limit?: number;
  cursor?: string;
  withTotal?: boolean;
}

export interface SensitiveWordInput {
  word: string;
  category?: string;
  enabled?: boolean;
}

export interface CreateGrowthRecordInput {
  appId: string;
  version: string;
  summary?: string;
  publishedAt?: string;
  snapshot?: unknown;
}

function toQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
});

// ---------- 敏感词 ----------

export const listSensitiveWords = (q: ListSensitiveWordQuery = {}) =>
  tgcRequest<PageResult<SensitiveWord>>(
    `${BASE}/sensitive-words${toQuery({
      keyword: q.keyword,
      enabled: q.enabled === undefined ? undefined : q.enabled ? '1' : '0',
      limit: q.limit,
      cursor: q.cursor,
      withTotal: q.withTotal ? '1' : undefined,
    })}`,
  );

export const addSensitiveWords = (words: SensitiveWordInput[]) =>
  tgcRequest<{ affected: number }>(
    `${BASE}/sensitive-words`,
    json({
      words: words.map((word) => ({
        word: word.word,
        category: word.category ?? '',
        enabled: word.enabled ?? true,
      })),
    }),
  );

export const deleteSensitiveWords = (ids: number[]) =>
  tgcRequest<{ deleted: number }>(`${BASE}/sensitive-words`, {
    method: 'DELETE',
    body: JSON.stringify({ ids }),
  });

export const setSensitiveWordEnabled = (id: number, enabled: boolean) =>
  tgcRequest<{ id: number; enabled: boolean }>(
    `${BASE}/sensitive-words/${id}`,
    { method: 'PATCH', body: JSON.stringify({ enabled }) },
  );

/** multipart 导入；后端也兼容裸 CSV body。 */
export const importSensitiveWords = (file: File) => {
  const form = new FormData();
  form.append('file', file);
  return tgcRequest<{ affected: number }>(`${BASE}/sensitive-words/import`, {
    method: 'POST',
    body: form,
  });
};

/** 下载 CSV：先校验响应再落盘，4xx 时页面内提示而不是跳走。 */
export const downloadSensitiveWordsTemplate = () =>
  tgcDownload(
    `${BASE}/sensitive-words/template`,
    'sensitive-words-template.csv',
  );

export const downloadSensitiveWordsExport = () =>
  tgcDownload(`${BASE}/sensitive-words/export`, 'sensitive-words.csv');

// ---------- 成长记录 ----------

export const listGrowthRecords = (q: ListGrowthRecordQuery = {}) =>
  tgcRequest<PageResult<GrowthRecord>>(
    `${BASE}/growth-records${toQuery({
      appId: q.appId,
      limit: q.limit,
      cursor: q.cursor,
      withTotal: q.withTotal ? '1' : undefined,
    })}`,
  );

export const getGrowthRecord = (id: number) =>
  tgcRequest<GrowthRecord>(`${BASE}/growth-records/${id}`);

export const createGrowthRecord = (input: CreateGrowthRecordInput) =>
  tgcRequest<GrowthRecord>(`${BASE}/growth-records`, json(input));

export const deleteGrowthRecord = (id: number) =>
  tgcRequest<{ deleted: number }>(`${BASE}/growth-records/${id}`, {
    method: 'DELETE',
  });
