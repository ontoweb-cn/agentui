import { getAuthorization } from '@/utils/authorization-util';

import { createUid } from './ids';
import type { ModelLifecycleStatus, ModelRecord } from './types';

const AISTACK_BASE = '/api/bff/aistack';
const DEFAULT_PAGE_SIZE = 24;

export class AistackApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AistackApiError';
    this.status = status;
    this.code = code;
  }
}

export interface ModelListQuery {
  keyword?: string;
  status?: string;
  tags?: string[];
  page?: number;
  pageSize?: number;
}

export interface ModelListPage {
  items: ModelRecord[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  readOnly: boolean;
}

export interface ModelFileRecord {
  id: string;
  name: string;
  size?: number | null;
  status?: string | null;
  updatedAt?: string | null;
  source?: string | null;
  sourceRef?: string | null;
  progress?: number | null;
}

export interface ModelReleaseRecord {
  id: string;
  version?: string | null;
  image?: string | null;
  status?: string | null;
  publishedBy?: string | null;
  publishedAt?: string | null;
  note?: string | null;
}

export interface ModelInstanceRecord {
  id: string;
  name?: string | null;
  state?: string | null;
  worker?: string | null;
  createdAt?: string | null;
}

export interface ModelUsageRecord {
  id: string;
  startedAt?: string | null;
  durationMs?: number | null;
  status?: string | null;
  requestPreview?: string | null;
  responsePreview?: string | null;
  requestCount?: number | null;
  totalTokens?: number | null;
}

export interface ModelPublication {
  published: boolean;
  routeId?: string;
  accessPolicy?: string | null;
}

export interface CreateModelPayload {
  name: string;
  version?: string;
  description?: string;
  tags?: string[];
  categories?: string[];
  source: 'huggingface' | 'model_scope' | 'local_path';
  sourceRef?: string;
  contextLength?: number;
  clusterId?: string;
  replicas?: number;
}

export interface UpdateModelPayload extends Omit<
  CreateModelPayload,
  'name' | 'source'
> {
  name: string;
  source: CreateModelPayload['source'];
  meta?: Record<string, unknown>;
}

export interface CreateModelFilePayload {
  source: 'huggingface' | 'model_scope' | 'local_path';
  sourceRef: string;
  localDir?: string;
  cleanupOnDelete?: boolean;
}

export interface ExternalProviderModel {
  name: string;
  category?: string | null;
}

export interface ExternalProviderRecord {
  id: string;
  name: string;
  description?: string | null;
  providerType?: string | null;
  baseUrl?: string | null;
  models: ExternalProviderModel[];
  updatedAt?: string | null;
}

export interface CreateExternalProviderPayload {
  providerName: string;
  modelName: string;
  category?: string;
  description?: string;
  baseUrl?: string;
  apiKey?: string;
}

export interface DashboardSeriesPoint {
  timestamp: number;
  value: number;
}

export type DashboardLoadKey = 'cpu' | 'ram' | 'gpu' | 'vram';

export interface ModelDashboardSnapshot {
  clusterId: string | null;
  resourceCounts: {
    clusterCount: number;
    workerCount: number;
    gpuCount: number;
    modelCount: number;
    modelInstanceCount: number;
  };
  systemLoad: {
    current: Record<DashboardLoadKey, number>;
    history: Record<DashboardLoadKey, DashboardSeriesPoint[]>;
  };
}

export interface UsageAggregateItem {
  name: string;
  value: number;
}

export interface ModelUsageSummary {
  modelUsage: UsageAggregateItem[];
  userUsage: UsageAggregateItem[];
  totalTokens: number;
  requestCount: number;
  recordCount: number;
}

export interface PublishModelPayload {
  version: string;
  note?: string;
}

function buildQuery(query: ModelListQuery): string {
  const params = new URLSearchParams();
  if (query.keyword?.trim()) params.set('search', query.keyword.trim());

  const state = nativeStateFilter(query.status);
  if (state) params.set('state', state);
  for (const tag of query.tags ?? []) {
    if (tag.trim()) params.append('categories', tag.trim());
  }
  params.set('page', String(query.page ?? 1));
  params.set('perPage', String(query.pageSize ?? DEFAULT_PAGE_SIZE));
  return params.toString();
}

function nativeStateFilter(status?: string): string | undefined {
  if (status === 'online' || status === 'published') return 'ready';
  if (status === 'building') return 'not_ready';
  if (status === 'offline' || status === 'unpublished') return 'stopped';
  return undefined;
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
        typeof item === 'string'
          ? item
          : (asString(asRecord(item).name) ?? asString(asRecord(item).label)),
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

export function normalizeModelStatus(rawValue: unknown): ModelLifecycleStatus {
  const value = String(rawValue ?? '').toLowerCase();
  if (!value) return 'unknown';
  if (['draft', 'created', 'not_ready'].includes(value)) return 'draft';
  if (
    [
      'building',
      'provisioning',
      'pending',
      'partial',
      'downloading',
      'starting',
    ].includes(value)
  ) {
    return 'building';
  }
  if (['online', 'running', 'ready', 'serving', 'active'].includes(value)) {
    return 'online';
  }
  if (['offline', 'stopped', 'inactive'].includes(value)) return 'offline';
  if (['published', 'public', 'authed'].includes(value)) return 'published';
  if (['unpublished', 'private'].includes(value)) return 'unpublished';
  if (['failed', 'error', 'unavailable'].includes(value)) return 'failed';
  return 'unknown';
}

function modelSourceRef(raw: Record<string, unknown>): string | undefined {
  return (
    asString(raw.huggingface_repo_id) ??
    asString(raw.model_scope_model_id) ??
    asString(raw.local_path)
  );
}

export function normalizeModel(rawValue: unknown): ModelRecord {
  const raw = asRecord(rawValue);
  const meta = asRecord(raw.meta);
  const labels = asRecord(raw.labels);
  const rawStatus = asString(
    raw.state ?? raw.status ?? meta.state ?? raw.route_state,
  );
  const status = normalizeModelStatus(rawStatus);
  const categories = asStringList(raw.categories ?? raw.categories_name);
  const tags = [
    ...asStringList(raw.tags ?? meta.tags ?? labels.tags),
    ...categories,
  ];

  return {
    id: String(raw.id ?? raw.model_id ?? raw.name ?? createUid()),
    name:
      asString(raw.name) ??
      asString(raw.display_name) ??
      asString(raw.model_name) ??
      'Unnamed model',
    description:
      asString(raw.description) ?? asString(meta.description) ?? null,
    status,
    rawStatus: rawStatus ?? null,
    tags: [...new Set(tags)],
    version: asString(raw.version) ?? asString(meta.version) ?? null,
    modelType:
      asString(raw.model_type) ?? asString(raw.type) ?? categories[0] ?? null,
    source: asString(raw.source) ?? asString(meta.source) ?? null,
    sourceRef: modelSourceRef(raw) ?? null,
    contextLength:
      asNumber(raw.context_length) ??
      asNumber(meta.context_length) ??
      asNumber(meta.max_context_length),
    clusterId:
      asString(raw.cluster_id) ??
      (asNumber(raw.cluster_id) !== undefined
        ? String(asNumber(raw.cluster_id))
        : undefined) ??
      null,
    replicas: asNumber(raw.replicas),
    meta: Object.keys(meta).length > 0 ? meta : undefined,
    ownerName:
      asString(raw.owner_name) ??
      asString(raw.created_by_name) ??
      asString(asRecord(raw.created_by).name) ??
      asString(raw.owner_principal_id) ??
      (asNumber(raw.owner_principal_id) !== undefined
        ? `#${String(asNumber(raw.owner_principal_id))}`
        : undefined) ??
      null,
    ownerPrincipalId:
      asString(raw.owner_principal_id) ??
      (asNumber(raw.owner_principal_id) !== undefined
        ? String(asNumber(raw.owner_principal_id))
        : undefined) ??
      asString(raw.owner_id) ??
      asString(asRecord(raw.created_by).principal_id) ??
      null,
    createdAt: asString(raw.created_at) ?? null,
    updatedAt: asString(raw.updated_at) ?? asString(raw.modified_at) ?? null,
    routeId:
      asString(raw.route_id) ??
      asString(asRecord(raw.route).id) ??
      asString(asRecord(raw.model_route).id) ??
      null,
    accessPolicy:
      asString(raw.access_policy) ??
      asString(asRecord(raw.route).access_policy) ??
      asString(asRecord(raw.model_route).access_policy) ??
      null,
    providerId:
      asString(raw.provider_id) ?? asString(asRecord(raw.provider).id) ?? null,
  };
}

function normalizeList(body: unknown): ModelRecord[] {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const candidates = [
    record.items,
    record.models,
    data.items,
    data.models,
    Array.isArray(body) ? body : undefined,
  ];
  const list = candidates.find(Array.isArray) ?? [];
  return list.map(normalizeModel);
}

function normalizeModelPage(
  body: unknown,
  query: ModelListQuery,
): ModelListPage {
  const record = asRecord(body);
  const pagination = asRecord(record.pagination);
  const page = query.page ?? asNumber(pagination.page) ?? 1;
  const pageSize =
    query.pageSize ?? asNumber(pagination.perPage) ?? DEFAULT_PAGE_SIZE;
  const allItems = normalizeList(body);
  const items = query.status
    ? allItems.filter((item) => item.status === query.status)
    : allItems;
  return {
    items,
    page,
    pageSize,
    total: asNumber(pagination.total) ?? items.length,
    totalPages: asNumber(pagination.totalPage) ?? page,
    readOnly: false,
  };
}

function normalizeInferenceModelPage(
  body: unknown,
  query: ModelListQuery,
): ModelListPage {
  const record = asRecord(body);
  const list = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.items)
      ? record.items
      : [];
  const keyword = query.keyword?.trim().toLowerCase();
  const selectedTags = (query.tags ?? []).map((tag) => tag.toLowerCase());
  const items = list
    .map((item): ModelRecord | undefined => {
      const raw = asRecord(item);
      const id = asString(raw.id);
      if (!id) return undefined;
      return {
        id,
        name: id,
        description: null,
        status: 'online' as const,
        rawStatus: 'running',
        tags: asString(raw.owned_by) ? [String(raw.owned_by)] : [],
        source: 'AIStack inference',
        ownerName: asString(raw.owned_by) ?? null,
        readOnly: true,
      };
    })
    .filter((item): item is ModelRecord => item !== undefined)
    .filter(
      (item) =>
        !keyword ||
        item.name.toLowerCase().includes(keyword) ||
        (item.tags ?? []).some((tag) => tag.toLowerCase().includes(keyword)),
    )
    .filter(
      (item) =>
        selectedTags.length === 0 ||
        selectedTags.every((tag) =>
          (item.tags ?? []).some((candidate) =>
            candidate.toLowerCase().includes(tag),
          ),
        ),
    )
    .filter((item) => !query.status || item.status === query.status);
  const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
  const page = query.page ?? 1;
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    total: items.length,
    totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
    readOnly: true,
  };
}

function normalizeFiles(body: unknown): ModelFileRecord[] {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const list = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  return (list ?? []).map((item) => {
    const raw = asRecord(item);
    const resolvedPaths = asStringList(raw.resolved_paths);
    return {
      id: String(raw.id ?? raw.file_id ?? raw.name ?? createUid()),
      name:
        asString(raw.huggingface_repo_id) ??
        asString(raw.model_scope_model_id) ??
        asString(raw.local_path) ??
        resolvedPaths[0] ??
        `Model file ${String(raw.id ?? '')}`,
      size: asNumber(raw.size) ?? asNumber(raw.size_bytes),
      status: asString(raw.state) ?? asString(raw.status) ?? null,
      updatedAt: asString(raw.updated_at) ?? asString(raw.modified_at) ?? null,
      source: asString(raw.source) ?? null,
      sourceRef:
        asString(raw.huggingface_repo_id) ??
        asString(raw.model_scope_model_id) ??
        asString(raw.local_path) ??
        null,
      progress: asNumber(raw.download_progress),
    };
  });
}

function normalizeReleases(body: unknown): ModelReleaseRecord[] {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const list = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  return (list ?? []).map((item, index) => {
    const raw = asRecord(item);
    const spec = asRecord(raw.spec);
    return {
      id: String(raw.id ?? raw.revision_id ?? raw.revision ?? index),
      version:
        asString(raw.revision) ??
        asString(raw.version) ??
        asString(raw.tag) ??
        null,
      image: asString(raw.image) ?? asString(spec.image_name) ?? null,
      status: asString(raw.status) ?? asString(raw.state) ?? null,
      publishedBy:
        asString(raw.published_by) ??
        asString(raw.created_by_name) ??
        asString(raw.created_by) ??
        null,
      publishedAt:
        asString(raw.published_at) ?? asString(raw.created_at) ?? null,
      note: asString(raw.note) ?? asString(raw.description) ?? null,
    };
  });
}

function normalizeInstances(body: unknown): ModelInstanceRecord[] {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const list = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  return (list ?? []).map((item) => {
    const raw = asRecord(item);
    return {
      id: String(raw.id ?? raw.instance_id ?? raw.name ?? createUid()),
      name:
        asString(raw.name) ??
        asString(raw.model_name) ??
        asString(raw.instance_name) ??
        null,
      state: asString(raw.state) ?? asString(raw.status) ?? null,
      worker: asString(raw.worker_name) ?? asString(raw.worker) ?? null,
      createdAt: asString(raw.created_at) ?? null,
    };
  });
}

function normalizeUsage(body: unknown): ModelUsageRecord[] {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const list = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  return (list ?? []).map((item, index) => {
    const raw = asRecord(item);
    const date = asRecord(raw.date);
    return {
      id: String(raw.id ?? raw.request_id ?? index),
      startedAt:
        asString(date.value) ??
        asString(raw.started_at) ??
        asString(raw.created_at) ??
        asString(raw.last_active) ??
        null,
      durationMs: asNumber(raw.duration_ms) ?? asNumber(raw.latency_ms),
      status: asString(raw.status) ?? asString(raw.state) ?? null,
      requestPreview:
        asString(raw.request_preview) ?? asString(raw.request_message) ?? null,
      responsePreview:
        asString(raw.response_preview) ??
        asString(raw.response_message) ??
        null,
      requestCount: asNumber(raw.api_requests) ?? asNumber(raw.request_count),
      totalTokens: asNumber(raw.total_tokens),
    };
  });
}

function normalizeExternalProviders(body: unknown): ExternalProviderRecord[] {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const list = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  return (list ?? []).map((item) => {
    const raw = asRecord(item);
    const config = asRecord(raw.config);
    return {
      id: String(raw.id ?? createUid()),
      name: asString(raw.name) ?? 'External provider',
      description: asString(raw.description) ?? null,
      providerType: asString(config.type) ?? null,
      baseUrl:
        asString(config.openaiCustomUrl) ??
        asString(config.base_url) ??
        asString(raw.proxy_url) ??
        null,
      models: (Array.isArray(raw.models) ? raw.models : [])
        .map((model) => {
          const value = asRecord(model);
          return {
            name: asString(value.name) ?? '',
            category: asString(value.category) ?? null,
          };
        })
        .filter((model) => Boolean(model.name)),
      updatedAt: asString(raw.updated_at) ?? null,
    };
  });
}

const LOAD_KEYS: DashboardLoadKey[] = ['cpu', 'ram', 'gpu', 'vram'];

function normalizeSeries(value: unknown): DashboardSeriesPoint[] {
  return (Array.isArray(value) ? value : [])
    .map((item) => {
      const raw = asRecord(item);
      const timestamp = asNumber(raw.timestamp);
      const pointValue = asNumber(raw.value);
      return timestamp !== undefined && pointValue !== undefined
        ? { timestamp, value: pointValue }
        : undefined;
    })
    .filter((item): item is DashboardSeriesPoint => Boolean(item))
    .sort((a, b) => a.timestamp - b.timestamp);
}

export function normalizeModelDashboard(body: unknown): ModelDashboardSnapshot {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const source = Object.keys(data).length > 0 ? data : record;
  const counts = asRecord(source.resource_counts);
  const load = asRecord(source.system_load);
  const current = asRecord(load.current);
  const history = asRecord(load.history);
  return {
    clusterId: asString(source.cluster_id) ?? null,
    resourceCounts: {
      clusterCount: asNumber(counts.cluster_count) ?? 0,
      workerCount: asNumber(counts.worker_count) ?? 0,
      gpuCount: asNumber(counts.gpu_count) ?? 0,
      modelCount: asNumber(counts.model_count) ?? 0,
      modelInstanceCount: asNumber(counts.model_instance_count) ?? 0,
    },
    systemLoad: {
      current: Object.fromEntries(
        LOAD_KEYS.map((key) => [key, asNumber(current[key]) ?? 0]),
      ) as Record<DashboardLoadKey, number>,
      history: Object.fromEntries(
        LOAD_KEYS.map((key) => [key, normalizeSeries(history[key])]),
      ) as Record<DashboardLoadKey, DashboardSeriesPoint[]>,
    },
  };
}

function parseUsageDate(value: unknown): Date | undefined {
  const text = asString(value);
  if (!text) return undefined;
  const parsed = new Date(text.includes('T') ? text : `${text}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export function summarizeModelUsage(
  body: unknown,
  now = new Date(),
  days = 30,
): ModelUsageSummary {
  const record = asRecord(body);
  const data = asRecord(record.data);
  const rows = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - Math.max(1, days) + 1);
  const models = new Map<string, number>();
  const users = new Map<string, number>();
  let totalTokens = 0;
  let requestCount = 0;
  let recordCount = 0;

  for (const item of rows ?? []) {
    const raw = asRecord(item);
    const date = parseUsageDate(raw.date);
    if (date && date < cutoff) continue;
    const promptTokens = asNumber(raw.prompt_token_count) ?? 0;
    const completionTokens = asNumber(raw.completion_token_count) ?? 0;
    const tokens =
      asNumber(raw.total_tokens) ?? promptTokens + completionTokens;
    if (!Number.isFinite(tokens) || tokens <= 0) continue;
    const modelName =
      asString(raw.model_name) ?? asString(raw.model_route_name) ?? 'unknown';
    const userName =
      asString(raw.user_name) ?? asString(raw.consumer_name) ?? 'unknown';
    models.set(modelName, (models.get(modelName) ?? 0) + tokens);
    users.set(userName, (users.get(userName) ?? 0) + tokens);
    totalTokens += tokens;
    requestCount += asNumber(raw.request_count) ?? 0;
    recordCount += 1;
  }

  const aggregate = (source: Map<string, number>): UsageAggregateItem[] =>
    [...source.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

  return {
    modelUsage: aggregate(models),
    userUsage: aggregate(users),
    totalTokens,
    requestCount,
    recordCount,
  };
}

async function requestAistack<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  const authorization = getAuthorization();
  if (authorization) headers.set('Authorization', authorization);

  const response = await fetch(`${AISTACK_BASE}${path}`, {
    ...init,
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
    throw new AistackApiError(
      asString(record.message) ??
        response.statusText ??
        'AIStack request failed',
      response.status,
      asString(record.error) ?? asString(record.code),
    );
  }
  return body as T;
}

function detailPath(modelId: string): string {
  return `/v2/models/${encodeURIComponent(modelId)}`;
}

export async function listMyModels(
  query: ModelListQuery = {},
): Promise<ModelListPage> {
  try {
    const body = await requestAistack(`/v2/models?${buildQuery(query)}`);
    return normalizeModelPage(body, query);
  } catch (error) {
    if (error instanceof AistackApiError && error.status === 403) {
      const body = await requestAistack('/v1/models');
      return normalizeInferenceModelPage(body, query);
    }
    throw error;
  }
}

export async function listModels(
  query: ModelListQuery = {},
): Promise<ModelListPage> {
  try {
    const body = await requestAistack(`/v2/models?${buildQuery(query)}`);
    return normalizeModelPage(body, query);
  } catch (error) {
    if (error instanceof AistackApiError && error.status === 403) {
      const body = await requestAistack('/v1/models');
      return normalizeInferenceModelPage(body, query);
    }
    throw error;
  }
}

export async function getModel(modelId: string): Promise<ModelRecord> {
  return normalizeModel(await requestAistack(detailPath(modelId)));
}

function modelCreateBody(payload: CreateModelPayload) {
  const sourceFields = modelSourceFields(payload.source, payload.sourceRef);
  return {
    source: payload.source,
    ...sourceFields,
    name: payload.name,
    description: payload.description || null,
    categories: payload.categories ?? payload.tags ?? [],
    cluster_id: Number(payload.clusterId || 1),
    replicas: payload.replicas ?? 1,
    meta: {
      ...(payload.version ? { version: payload.version } : {}),
      ...(payload.contextLength
        ? { context_length: payload.contextLength }
        : {}),
    },
  };
}

function modelSourceFields(
  source: CreateModelPayload['source'],
  sourceRef?: string,
) {
  return source === 'huggingface'
    ? { huggingface_repo_id: sourceRef || null }
    : source === 'model_scope'
      ? { model_scope_model_id: sourceRef || null }
      : { local_path: sourceRef || null };
}

function modelUpdateBody(payload: UpdateModelPayload) {
  const meta = {
    ...(payload.meta ?? {}),
    ...(payload.version !== undefined ? { version: payload.version } : {}),
    ...(payload.contextLength !== undefined
      ? { context_length: payload.contextLength }
      : {}),
  };
  return {
    source: payload.source,
    ...modelSourceFields(payload.source, payload.sourceRef),
    name: payload.name,
    ...(payload.description !== undefined
      ? { description: payload.description || null }
      : {}),
    ...(payload.categories !== undefined || payload.tags !== undefined
      ? { categories: payload.categories ?? payload.tags ?? [] }
      : {}),
    ...(payload.replicas !== undefined ? { replicas: payload.replicas } : {}),
    ...(payload.clusterId ? { cluster_id: Number(payload.clusterId) } : {}),
    ...(Object.keys(meta).length > 0 ? { meta } : {}),
  };
}

export async function createModel(
  payload: CreateModelPayload,
): Promise<ModelRecord> {
  const body = await requestAistack('/v2/models', {
    method: 'POST',
    body: JSON.stringify(modelCreateBody(payload)),
  });
  return normalizeModel(body);
}

export async function deleteModel(modelId: string): Promise<void> {
  await requestAistack(detailPath(modelId), { method: 'DELETE' });
}

export async function listExternalProviders(): Promise<
  ExternalProviderRecord[]
> {
  const body = await requestAistack('/v2/model-providers?page=1&perPage=100');
  return normalizeExternalProviders(body);
}

export async function getModelDashboard(): Promise<ModelDashboardSnapshot> {
  return normalizeModelDashboard(
    await requestAistack<unknown>('/v2/dashboard'),
  );
}

export async function getModelUsageSummary(
  days = 30,
  now = new Date(),
): Promise<ModelUsageSummary> {
  const body = await requestAistack<unknown>('/v2/dashboard/usage');
  return summarizeModelUsage(body, now, days);
}

export async function createExternalProvider(
  payload: CreateExternalProviderPayload,
): Promise<ExternalProviderRecord> {
  const body = await requestAistack('/v2/model-providers', {
    method: 'POST',
    body: JSON.stringify({
      name: payload.providerName,
      description: payload.description || null,
      config: {
        type: 'openai',
        openaiCustomUrl: payload.baseUrl || null,
      },
      models: [
        {
          name: payload.modelName,
          category: payload.category || 'llm',
        },
      ],
      ...(payload.apiKey ? { api_tokens: [{ input: payload.apiKey }] } : {}),
    }),
  });
  return normalizeExternalProviders([body])[0];
}

export async function updateModel(
  modelId: string,
  payload: UpdateModelPayload,
): Promise<ModelRecord> {
  const body = await requestAistack(detailPath(modelId), {
    method: 'PUT',
    body: JSON.stringify(modelUpdateBody(payload)),
  });
  return normalizeModel(body);
}

export async function listModelFiles(
  search?: string,
): Promise<ModelFileRecord[]> {
  const params = new URLSearchParams({
    page: '1',
    perPage: '100',
  });
  if (search?.trim()) params.set('search', search.trim());
  const body = await requestAistack(`/v2/model-files?${params.toString()}`);
  return normalizeFiles(body);
}

export async function createModelFile(
  payload: CreateModelFilePayload,
): Promise<void> {
  await requestAistack('/v2/model-files', {
    method: 'POST',
    body: JSON.stringify({
      source: payload.source,
      ...(payload.source === 'huggingface'
        ? { huggingface_repo_id: payload.sourceRef }
        : payload.source === 'model_scope'
          ? { model_scope_model_id: payload.sourceRef }
          : { local_path: payload.sourceRef }),
      local_dir: payload.localDir || null,
      cleanup_on_delete: payload.cleanupOnDelete ?? false,
    }),
  });
}

export async function deleteModelFile(fileId: string): Promise<void> {
  await requestAistack(`/v2/model-files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}

export async function listModelReleases(
  modelId: string,
): Promise<ModelReleaseRecord[]> {
  const body = await requestAistack(
    `${detailPath(modelId)}/revisions?page=1&perPage=100`,
  );
  return normalizeReleases(body);
}

export async function listModelInstances(
  modelId: string,
): Promise<ModelInstanceRecord[]> {
  const body = await requestAistack(
    `/v2/model-instances?model_id=${encodeURIComponent(modelId)}&page=1&perPage=100`,
  );
  return normalizeInstances(body);
}

export async function listModelUsage(
  modelId: string,
): Promise<ModelUsageRecord[]> {
  const routeId = await findModelRouteId(modelId);
  if (!routeId) return [];
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 30);
  const body = await requestAistack('/v2/usage/breakdown', {
    method: 'POST',
    body: JSON.stringify({
      start_date: start.toISOString().slice(0, 10),
      end_date: end.toISOString().slice(0, 10),
      filters: {
        routes: [
          {
            identity: {
              value: {},
              current: { route_id: Number(routeId) },
            },
          },
        ],
      },
      group_by: ['date'],
      sort_by: '-total_tokens',
      page: 1,
      perPage: 31,
    }),
  });
  return normalizeUsage(body);
}

async function listModelRouteTargets(
  modelId: string,
): Promise<Record<string, unknown>[]> {
  const body = await requestAistack(
    `/v2/model-route-targets?model_id=${encodeURIComponent(modelId)}&page=1&perPage=100`,
  );
  const record = asRecord(body);
  const data = asRecord(record.data);
  const list = [record.items, data.items, Array.isArray(body) ? body : []].find(
    Array.isArray,
  ) as unknown[] | undefined;
  return (list ?? []).map(asRecord);
}

async function findModelRouteId(modelId: string): Promise<string | undefined> {
  const targets = await listModelRouteTargets(modelId);
  const activeTarget = targets.find(
    (target) => String(target.state ?? '').toLowerCase() === 'active',
  );
  return asString((activeTarget ?? targets[0])?.route_id);
}

export async function getModelPublication(
  modelId: string,
): Promise<ModelPublication> {
  const targets = await listModelRouteTargets(modelId);
  const activeTarget = targets.find(
    (target) => String(target.state ?? '').toLowerCase() === 'active',
  );
  const routeId = asString((activeTarget ?? targets[0])?.route_id);
  if (!routeId) return { published: false };
  const route = asRecord(
    await requestAistack(`/v2/model-routes/${encodeURIComponent(routeId)}`),
  );
  const accessPolicy = asString(route.access_policy) ?? null;
  return {
    published:
      Boolean(activeTarget) &&
      ['public', 'authed'].includes(String(accessPolicy ?? '')),
    routeId,
    accessPolicy,
  };
}

export async function testExternalModel(
  providerId: string,
  modelName: string,
  payload: Record<string, unknown>,
): Promise<unknown> {
  return requestAistack(
    `/v2/model-providers/${encodeURIComponent(providerId)}/test-model`,
    {
      method: 'POST',
      body: JSON.stringify({
        model_name: modelName,
        ...payload,
      }),
    },
  );
}

function extractEntityId(body: unknown): string | undefined {
  const record = asRecord(body);
  const data = asRecord(record.data);
  return asString(record.id) ?? asString(data.id);
}

async function resolveModelRouteId(model: ModelRecord): Promise<string> {
  if (model.routeId) return model.routeId;
  const routeId = await findModelRouteId(model.id);
  if (!routeId) {
    throw new AistackApiError(
      'Model route not found',
      404,
      'MODEL_ROUTE_NOT_FOUND',
    );
  }
  return routeId;
}

export async function publishModel(
  model: ModelRecord,
  payload: PublishModelPayload,
): Promise<void> {
  const routeBody = await requestAistack('/v2/model-routes', {
    method: 'POST',
    body: JSON.stringify({
      name: `${model.name}-${payload.version}`,
      description: payload.note || null,
      categories: model.modelType ? [model.modelType] : [],
      targets: [
        {
          model_id: Number(model.id),
          weight: 100,
        },
      ],
    }),
  });
  const routeId = extractEntityId(routeBody);
  if (!routeId) {
    throw new AistackApiError(
      'Model route id missing',
      502,
      'MODEL_ROUTE_ID_MISSING',
    );
  }
  await requestAistack(
    `/v2/model-routes/${encodeURIComponent(routeId)}/access`,
    {
      method: 'POST',
      body: JSON.stringify({
        access_policy: 'authed',
      }),
    },
  );
}

export async function unpublishModel(model: ModelRecord): Promise<void> {
  const routeId = await resolveModelRouteId(model);
  await requestAistack(
    `/v2/model-routes/${encodeURIComponent(routeId)}/access`,
    {
      method: 'POST',
      body: JSON.stringify({
        access_policy: 'allowed_principals',
        principals: [],
      }),
    },
  );
}
