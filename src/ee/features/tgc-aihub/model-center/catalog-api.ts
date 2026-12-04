import { getAuthorization } from '@/utils/authorization-util';
import { bffPath } from '@/utils/bff-base';

import type { ModelListQuery } from './api';
import type { ModelRecord } from './types';

const AIHUB_BASE = '/api/bff/aihub';
const DEFAULT_PAGE_SIZE = 24;

export interface CatalogHardware {
  arch?: string;
  accelerator?: string;
  accelerator_model?: string;
  vram_gb?: number | null;
  framework?: string;
  runtime?: string;
  source?: string;
}

export interface CatalogModelRecord extends ModelRecord {
  catalogId: string;
  label: string;
  field: string;
  domains: string[];
  spec: Record<string, unknown>;
  hardware?: CatalogHardware;
  rawAssets?: string;
  rawDocumentation?: string;
}

export interface CatalogModelQuery extends ModelListQuery {
  arch?: string;
  accelerator?: string;
  minVram?: number;
}

export interface CatalogModelPage {
  items: CatalogModelRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) =>
        typeof item === 'string' ? item : asString(asRecord(item).name),
      )
      .filter((item): item is string => Boolean(item));
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function buildImageUrl(name: string, pic?: string): string | null {
  if (!pic) return null;
  if (/^https?:\/\//i.test(pic)) return pic;
  const path = pic
    .split('/')
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/');
  return bffPath(
    `/aihub/static/deep-learning/${encodeURIComponent(name)}/${path}`,
  );
}

export function normalizeCatalogModel(rawValue: unknown): CatalogModelRecord {
  const raw = asRecord(rawValue);
  const spec = asRecord(raw.spec);
  const hardware = asRecord(raw.hardware);
  const name = asString(raw.name) ?? String(raw.id ?? '');
  const label = asString(raw.label) ?? name;
  const field = asString(raw.field) ?? 'models';
  const domains = asStringList(raw.domains);
  const contextLength =
    asNumber(spec.context_length) ??
    asNumber(spec.max_context_length) ??
    asNumber(spec.max_model_len);
  const tags = [
    field,
    ...domains,
    asString(hardware.accelerator),
    asString(hardware.arch),
  ].filter((item): item is string => Boolean(item));

  return {
    id: String(raw.id ?? name),
    catalogId: String(raw.id ?? name),
    name,
    displayName: label,
    label,
    description: asString(raw.description) ?? null,
    status: 'published',
    rawStatus: asString(raw.status) ?? null,
    tags: [...new Set(tags)],
    version:
      asString(spec.version) ??
      asString(spec.revision) ??
      asString(spec.tag) ??
      null,
    modelType: field,
    source: 'intellect-aihub',
    sourceRef: asString(spec.repository) ?? asString(spec.repo_id) ?? null,
    contextLength: contextLength ?? null,
    ownerName:
      asString(spec.publisher) ??
      asString(spec.vendor) ??
      asString(spec.organization) ??
      null,
    createdAt: null,
    updatedAt: asString(raw.updated_at) ?? null,
    imageUrl: buildImageUrl(name, asString(raw.pic)),
    field,
    domains,
    spec,
    hardware: {
      arch: asString(hardware.arch),
      accelerator: asString(hardware.accelerator),
      accelerator_model: asString(hardware.accelerator_model),
      vram_gb: asNumber(hardware.vram_gb),
      framework: asString(hardware.framework),
      runtime: asString(hardware.runtime),
      source: asString(hardware.source),
    },
    rawAssets: asString(raw.images),
    rawDocumentation: asString(raw.doc),
  };
}

async function requestCatalog<T>(path: string): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  const authorization = getAuthorization();
  if (authorization) headers.set('Authorization', authorization);
  const response = await fetch(`${AIHUB_BASE}${path}`, {
    headers,
    credentials: 'include',
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const record = asRecord(body);
    throw new Error(
      asString(record.message) ?? response.statusText ?? 'AIHub request failed',
    );
  }
  return body as T;
}

function buildCatalogQuery(query: CatalogModelQuery): string {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    page_size: String(query.pageSize ?? DEFAULT_PAGE_SIZE),
  });
  if (query.keyword?.trim()) params.set('q', query.keyword.trim());
  if (query.tags?.length) params.set('domains', query.tags.join(','));
  if (query.arch && query.arch !== 'all') params.set('arch', query.arch);
  if (query.accelerator && query.accelerator !== 'all') {
    params.set('accelerator', query.accelerator);
  }
  if (query.minVram != null) params.set('min_vram', String(query.minVram));
  return params.toString();
}

export async function listCatalogModels(
  query: CatalogModelQuery = {},
): Promise<CatalogModelPage> {
  const body = await requestCatalog<unknown>(
    `/markets/models/all/all?${buildCatalogQuery(query)}`,
  );
  const record = asRecord(body);
  const items = Array.isArray(record.items)
    ? record.items.map(normalizeCatalogModel)
    : [];
  const page = asNumber(record.page) ?? query.page ?? 1;
  const pageSize =
    asNumber(record.page_size) ?? query.pageSize ?? DEFAULT_PAGE_SIZE;
  const total = asNumber(record.total) ?? items.length;
  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / Math.max(1, pageSize))),
  };
}

export async function getCatalogModel(
  assetId: string,
): Promise<CatalogModelRecord> {
  return normalizeCatalogModel(
    await requestCatalog(`/assets/${encodeURIComponent(assetId)}`),
  );
}
