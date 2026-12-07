import { bffPath } from '@/utils/bff-base';

import type {
  AidevopsTeam,
  AidevopsTeamMember,
  DatasetCapabilities,
  DatasetDraft,
  DatasetItem,
  DatasetItemPage,
  DatasetKind,
  DatasetListPage,
  DatasetRow,
  PublicationStatus,
} from './types';

const BASE = bffPath('/aidevops');
const DATASET_API = `${BASE}/dataset_modelview/api`;
const TEAM_API = `${BASE}/team_modelview/api`;
const DATASET_LIST_COLUMNS = [
  'id',
  'name',
  'version',
  'label',
  'label_html',
  'describe',
  'owner',
  'path',
  'path_html',
  'download_url',
  'download_url_html',
  'features',
  'entries_num',
  'status',
  'segment',
];

export class AidevopsApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AidevopsApiError';
    this.status = status;
    this.code = code;
  }
}

export class DatasetFeatureUnavailableError extends AidevopsApiError {
  constructor(message = 'Aidevops 数据集条目接口未就绪') {
    super(message, 404, 'DATASET_ITEM_API_UNAVAILABLE');
    this.name = 'DatasetFeatureUnavailableError';
  }
}

function readToken(): string | null {
  try {
    return localStorage.getItem('Authorization');
  } catch {
    return null;
  }
}

async function request(path: string, init: RequestInit = {}): Promise<unknown> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json');
  }
  const token = readToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', token);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  } catch (error) {
    throw new AidevopsApiError(
      `Aidevops 插件不可达: ${(error as Error).message || String(error)}`,
      503,
      'AIDEVOPS_UNAVAILABLE',
    );
  }

  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!response.ok) {
    const record =
      body && typeof body === 'object'
        ? (body as Record<string, unknown>)
        : undefined;
    const message =
      String(record?.message ?? record?.msg ?? '').trim() ||
      (response.status === 404
        ? 'Aidevops 插件或接口未安装'
        : response.status === 403
          ? '无权访问 Aidevops 数据集'
          : `Aidevops 请求失败（HTTP ${response.status}）`);
    throw new AidevopsApiError(
      message,
      response.status,
      String(record?.code ?? ''),
    );
  }
  return body;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function unwrapResult(value: unknown): unknown {
  const body = asRecord(value);
  return body.result ?? body.data ?? value;
}

function listFrom(value: unknown): unknown[] {
  const result = unwrapResult(value);
  const record = asRecord(result);
  if (Array.isArray(result)) return result;
  if (Array.isArray(record.data)) return record.data;
  if (Array.isArray(record.items)) return record.items;
  const outer = asRecord(value);
  if (Array.isArray(outer.data)) return outer.data;
  return [];
}

function numberFrom(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function optionalNumberFrom(...values: unknown[]): number | null {
  for (const value of values) {
    if (value === null || value === undefined || String(value).trim() === '') {
      continue;
    }
    const number = Number(value);
    if (Number.isFinite(number) && number >= 0) return number;
  }
  return null;
}

function stringFrom(...values: unknown[]): string {
  for (const value of values) {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      return String(value);
    }
  }
  return '';
}

function objectFromJson(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value !== 'string' || !value.trim()) return {};
  try {
    const parsed = JSON.parse(value) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function uiMetadataFrom(raw: Record<string, unknown>): Record<string, unknown> {
  const features = objectFromJson(raw.features);
  return asRecord(features._agentui);
}

function kindFrom(
  raw: Record<string, unknown>,
  features: Record<string, unknown>,
  uiMetadata: Record<string, unknown>,
): DatasetKind {
  const value = stringFrom(
    uiMetadata.datasetType,
    raw.dataset_type,
    raw.datasetType,
    raw.type,
  ).toLowerCase();
  if (['qa', 'prompt_response', 'prompt-response'].includes(value)) return 'qa';
  if (['text', 'plain_text', 'plain-text'].includes(value)) return 'text';
  if (['ranking', 'multi_response', 'multi-response'].includes(value))
    return 'ranking';

  const featureTypes =
    `${JSON.stringify(features)} ${stringFrom(raw.file_type)}`.toLowerCase();
  if (
    featureTypes.includes('multi_response') ||
    featureTypes.includes('multi-response') ||
    featureTypes.includes('"responses"')
  ) {
    return 'ranking';
  }
  if (featureTypes.includes('response') || featureTypes.includes('question'))
    return 'qa';
  if (featureTypes.includes('txt') || featureTypes.includes('text'))
    return 'text';
  return 'unknown';
}

function publicationStatusFrom(
  raw: Record<string, unknown>,
  uiMetadata: Record<string, unknown>,
): PublicationStatus {
  const value = stringFrom(
    uiMetadata.publicationStatus,
    raw.publication_status,
    raw.publicationStatus,
    raw.published_status,
  ).toLowerCase();
  if (['draft', '草稿'].includes(value)) return 'draft';
  if (['annotating', '标注中'].includes(value)) return 'annotating';
  if (['published', '已发布'].includes(value)) return 'published';
  if (['offline', '已下线'].includes(value)) return 'offline';
  return 'unknown';
}

function normalizeDataset(value: unknown): DatasetRow {
  const raw = asRecord(value);
  const id = stringFrom(raw.id);
  const name = stringFrom(raw.name, id);
  const features = objectFromJson(raw.features);
  const uiMetadata = uiMetadataFrom(raw);
  const children = Array.isArray(raw.children)
    ? raw.children.map(normalizeDataset)
    : undefined;
  return {
    id,
    name,
    label: stringFrom(raw.label, raw.label_text, name),
    description: stringFrom(raw.describe, raw.description),
    version: stringFrom(raw.version, 'latest'),
    kind: kindFrom(raw, features, uiMetadata),
    publicationStatus: publicationStatusFrom(raw, uiMetadata),
    status: stringFrom(raw.status),
    itemCount: optionalNumberFrom(
      raw.entries_num,
      raw.entriesNum,
      raw.item_count,
      raw.itemCount,
    ),
    owner: stringFrom(raw.owner),
    createdAt: stringFrom(
      raw.created_on,
      raw.created_at,
      raw.createdAt,
      raw.create_time,
    ),
    storageUri: stringFrom(raw.storage_uri, raw.storageUri) || undefined,
    path: stringFrom(raw.path) || undefined,
    downloadUrl: stringFrom(raw.download_url, raw.downloadUrl) || undefined,
    children,
    raw,
  };
}

function normalizeItem(value: unknown, index: number): DatasetItem {
  const raw = asRecord(value);
  const rowIndex = numberFrom(raw.rowIndex ?? raw.row_index ?? raw.id ?? index);
  const responses = Array.isArray(raw.responses)
    ? raw.responses.map((value, responseIndex) => {
        const response = asRecord(value);
        return {
          id: stringFrom(response.id, responseIndex),
          content: stringFrom(
            response.content,
            response.text,
            response.response,
          ),
          rank: optionalNumberFrom(response.rank) ?? undefined,
        };
      })
    : undefined;
  const response = stringFrom(raw.response, raw.answer, raw.output);
  return {
    itemId: stringFrom(
      raw.itemId,
      raw.item_id,
      raw.rowId,
      raw.row_id,
      rowIndex,
    ),
    rowIndex,
    prompt: stringFrom(raw.prompt, raw.question, raw.input),
    response,
    responses,
    annotationStatus: (stringFrom(
      raw.annotationStatus,
      raw.annotation_status,
    ) ||
      (response || responses?.some((item) => item.content)
        ? 'annotated'
        : 'unannotated')) as DatasetItem['annotationStatus'],
    updatedAt:
      stringFrom(raw.updatedAt, raw.updated_at, raw.updated_on) || undefined,
  };
}

function datasetForm(
  filters: Record<string, string>,
  page: number,
  pageSize: number,
) {
  return encodeURIComponent(
    JSON.stringify({
      filters: Object.entries(filters)
        .filter(([, value]) => value !== '')
        .map(([col, value]) => ({ col, opr: 'ct', value })),
      page: Math.max(0, page - 1),
      page_size: pageSize,
      order_column: 'id',
      order_direction: 'desc',
      columns: DATASET_LIST_COLUMNS,
    }),
  );
}

export async function listDatasets(
  params: {
    page?: number;
    pageSize?: number;
    name?: string;
    label?: string;
    description?: string;
    version?: string;
  } = {},
): Promise<DatasetListPage> {
  const page = params.page ?? 1;
  const pageSize = params.pageSize ?? 20;
  const form = datasetForm(
    {
      name: params.name ?? '',
      label: params.label ?? '',
      describe: params.description ?? '',
      version: params.version ?? '',
    },
    page,
    pageSize,
  );
  const body = await request(`${DATASET_API}/?form_data=${form}`);
  const rows = listFrom(body).map(normalizeDataset);
  const result = asRecord(unwrapResult(body));
  const total = numberFrom(result.count ?? result.total ?? rows.length);
  return { items: rows, total };
}

export async function getDataset(id: string): Promise<DatasetRow> {
  const body = await request(`${DATASET_API}/${encodeURIComponent(id)}`);
  return normalizeDataset(unwrapResult(body));
}

function toApiPayload(draft: DatasetDraft) {
  const features = objectFromJson(draft.features);
  const uiMetadata = asRecord(features._agentui);
  features._agentui = {
    ...uiMetadata,
    schemaVersion: 1,
    datasetType: draft.kind,
    publicationStatus: draft.publicationStatus,
  };
  return {
    name: draft.name.trim(),
    label: draft.label.trim(),
    describe: draft.description.trim(),
    version: draft.version.trim() || 'latest',
    owner: draft.owner.trim() || '*',
    path: draft.path?.trim() ?? '',
    download_url: draft.downloadUrl?.trim() ?? '',
    features: JSON.stringify(features, null, 2),
  };
}

export async function createDataset(draft: DatasetDraft): Promise<DatasetRow> {
  const body = await request(`${DATASET_API}/`, {
    method: 'POST',
    body: JSON.stringify(toApiPayload(draft)),
  });
  return normalizeDataset(unwrapResult(body));
}

export async function updateDataset(
  id: string,
  draft: DatasetDraft,
): Promise<DatasetRow> {
  const body = await request(`${DATASET_API}/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(toApiPayload(draft)),
  });
  return normalizeDataset(unwrapResult(body));
}

export async function deleteDataset(id: string): Promise<void> {
  await request(`${DATASET_API}/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function listDatasetVersions(
  dataset: DatasetRow,
): Promise<DatasetRow[]> {
  const page = await listDatasets({
    page: 1,
    pageSize: 100,
    name: dataset.name,
  });
  const items = page.items.filter((row) => row.name === dataset.name);
  const children = items.flatMap((row) => row.children ?? []);
  const unique = new Map<string, DatasetRow>();
  for (const row of [...items, ...children]) {
    if (row.name === dataset.name) unique.set(row.id, row);
  }
  return [...unique.values()].sort((a, b) => Number(b.id) - Number(a.id));
}

export async function createDatasetVersion(input: {
  dataset: DatasetRow;
  version: string;
}): Promise<DatasetRow> {
  return createDataset({
    name: input.dataset.name,
    label: input.dataset.label,
    description: input.dataset.description,
    version: input.version,
    kind: input.dataset.kind === 'unknown' ? 'text' : input.dataset.kind,
    publicationStatus:
      input.dataset.publicationStatus === 'unknown'
        ? 'draft'
        : input.dataset.publicationStatus,
    owner: input.dataset.owner,
    path: input.dataset.path,
    downloadUrl: input.dataset.downloadUrl,
    storageUri: input.dataset.storageUri,
    features: input.dataset.raw?.features as
      | Record<string, unknown>
      | string
      | undefined,
  });
}

export async function deleteDatasetVersion(id: string): Promise<void> {
  await deleteDataset(id);
}

export async function listDatasetItems(params: {
  datasetId: string;
  version: string;
  segment?: string;
  page?: number;
  pageSize?: number;
  status?: string;
}): Promise<DatasetItemPage> {
  const query = new URLSearchParams({
    datasetId: params.datasetId,
    version: params.version,
    segment: params.segment ?? '',
    page: String(params.page ?? 1),
    pageSize: String(params.pageSize ?? 100),
  });
  if (params.status && params.status !== 'all')
    query.set('status', params.status);
  try {
    const body = await request(`${DATASET_API}/items?${query.toString()}`);
    const rows = listFrom(body);
    const record = asRecord(unwrapResult(body));
    return {
      items: rows.map(normalizeItem),
      total: numberFrom(record.total ?? rows.length),
      supported: true,
    };
  } catch (error) {
    if (
      error instanceof AidevopsApiError &&
      (error.status === 404 ||
        error.status === 405 ||
        (error.status === 501 && error.code === 'UPSTREAM_NOT_IMPLEMENTED'))
    ) {
      return {
        items: [],
        total: 0,
        supported: false,
        reason: 'Aidevops 数据集条目接口未就绪',
      };
    }
    throw error;
  }
}

export async function saveDatasetItem(input: {
  datasetId: string;
  version: string;
  segment?: string;
  itemId: string;
  prompt: string;
  response: string;
}): Promise<void> {
  await request(`${DATASET_API}/items/${encodeURIComponent(input.itemId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      datasetId: input.datasetId,
      version: input.version,
      segment: input.segment ?? '',
      prompt: input.prompt,
      response: input.response,
    }),
  });
}

export async function createDatasetItem(input: {
  datasetId: string;
  version: string;
  segment?: string;
  prompt: string;
  response: string;
}): Promise<void> {
  await request(`${DATASET_API}/items`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function deleteDatasetItem(input: {
  datasetId: string;
  version: string;
  segment?: string;
  itemId: string;
}): Promise<void> {
  const query = new URLSearchParams({
    datasetId: input.datasetId,
    version: input.version,
    segment: input.segment ?? '',
  });
  await request(
    `${DATASET_API}/items/${encodeURIComponent(input.itemId)}?${query.toString()}`,
    { method: 'DELETE' },
  );
}

export async function importDatasetItems(input: {
  datasetId: string;
  version: string;
  segment?: string;
  items: { prompt: string; response: string }[];
}): Promise<void> {
  await request(`${DATASET_API}/items/import`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function listAidevopsTeams(): Promise<AidevopsTeam[]> {
  const form = encodeURIComponent(
    JSON.stringify({
      filters: [],
      page: 0,
      page_size: 200,
      order_column: 'name',
      order_direction: 'asc',
    }),
  );
  const body = await request(`${TEAM_API}/?form_data=${form}`);
  return listFrom(body).map((value) => {
    const raw = asRecord(value);
    return {
      id: numberFrom(raw.id),
      name: stringFrom(raw.name, raw.id),
      description: stringFrom(raw.describe, raw.description) || undefined,
      enabled: raw.enabled === undefined ? undefined : Boolean(raw.enabled),
    };
  });
}

export async function listAidevopsTeamMembers(
  teamId: number,
): Promise<AidevopsTeamMember[]> {
  const body = await request(`${TEAM_API}/_member?team_id=${teamId}`);
  return listFrom(body).map((value) => {
    const raw = asRecord(value);
    return {
      teamId: numberFrom(raw.team_id ?? raw.teamId),
      userId: stringFrom(raw.user_id, raw.userId),
      username: stringFrom(raw.username, raw.user_id, raw.userId),
      role: stringFrom(raw.role, 'member'),
    };
  });
}

export async function getDatasetCapabilities(): Promise<DatasetCapabilities> {
  const body = await request(`${DATASET_API}/_info`);
  const info = asRecord(unwrapResult(body));
  const permissions = Array.isArray(info.permissions)
    ? info.permissions.map(String)
    : [];
  return {
    canAdd: permissions.includes('can_add'),
    canEdit: permissions.includes('can_edit'),
    canDelete: permissions.includes('can_delete'),
    permissions,
  };
}

export function isAidevopsUnavailable(error: unknown): boolean {
  return (
    error instanceof AidevopsApiError &&
    (error.status === 401 ||
      error.status === 403 ||
      error.status === 404 ||
      error.status === 405 ||
      error.status >= 500)
  );
}
