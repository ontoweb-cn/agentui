import type { ModelRecord, PageResult } from '../types';
import { bffPath } from '@/utils/bff-base';

const AISTACK_BASE = bffPath('/aistack');

export class ModelsApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ModelsApiError';
    this.status = status;
    this.code = code;
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function errorMessage(body: unknown, fallback: string): string {
  const raw = asRecord(body);
  if (typeof raw.message === 'string' && raw.message.trim()) {
    return raw.message;
  }
  if (typeof raw.detail === 'string' && raw.detail.trim()) {
    return raw.detail;
  }
  if (Array.isArray(raw.detail)) {
    return raw.detail
      .map((item) => {
        const row = asRecord(item);
        return typeof row.msg === 'string' ? row.msg : '';
      })
      .filter(Boolean)
      .join('; ');
  }
  const nested = asRecord(raw.error);
  return typeof nested.message === 'string' ? nested.message : fallback;
}

export async function modelsRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(`${AISTACK_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
  const text = await response.text();
  let body: unknown = undefined;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const raw = asRecord(body);
    throw new ModelsApiError(
      errorMessage(body, response.statusText || 'Model service request failed'),
      response.status,
      typeof raw.error === 'string' ? raw.error : undefined,
    );
  }
  return body as T;
}

function listFromBody(body: unknown): ModelRecord[] {
  if (Array.isArray(body)) return body as ModelRecord[];
  const raw = asRecord(body);
  const data = asRecord(raw.data);
  const candidates = [raw.items, raw.models, data.items, data.models];
  return (candidates.find(Array.isArray) ?? []) as ModelRecord[];
}

function numberFrom(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

export function normalizePage(
  body: unknown,
  page: number,
  pageSize: number,
): PageResult<ModelRecord> {
  const raw = asRecord(body);
  const pagination = asRecord(raw.pagination);
  const items = listFromBody(body);
  const resolvedPage = numberFrom(pagination.page) ?? page;
  const resolvedPageSize = numberFrom(pagination.perPage) ?? pageSize;
  const total = numberFrom(pagination.total) ?? items.length;
  return {
    items,
    page: resolvedPage,
    pageSize: resolvedPageSize,
    total,
    totalPages: Math.max(
      1,
      Math.ceil(total / Math.max(1, resolvedPageSize)),
    ),
  };
}

export async function listResource(
  endpoint: string,
  params: {
    page: number;
    pageSize: number;
    search?: string;
    sortBy?: string;
    order?: 'asc' | 'desc';
  },
): Promise<PageResult<ModelRecord>> {
  const query = new URLSearchParams({
    page: String(params.page),
    perPage: String(params.pageSize),
  });
  if (params.search?.trim()) query.set('search', params.search.trim());
  if (params.sortBy) query.set('sort_by', params.sortBy);
  if (params.order) query.set('order', params.order);
  const body = await modelsRequest<unknown>(
    `${endpoint}?${query.toString()}`,
  );
  return normalizePage(body, params.page, params.pageSize);
}

export async function getResource(
  endpoint: string,
  id: string,
): Promise<ModelRecord> {
  return asRecord(
    await modelsRequest<unknown>(`${endpoint}/${encodeURIComponent(id)}`),
  );
}
