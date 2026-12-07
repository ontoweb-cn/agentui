import { getAuthorization } from '@/utils/authorization-util';
import { bffPath } from '@/utils/bff-base';

export interface DatasetOption {
  id: string;
  name: string;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/**
 * Load selectable datasets through the existing BFF proxy.
 *
 * The old knowledge page exposes this as `/proxy/v1/datasets`; keeping the same
 * path avoids inventing a second dataset catalog contract.
 */
export async function listDatasetOptions(
  keyword = '',
): Promise<DatasetOption[]> {
  const params = new URLSearchParams({
    page: '1',
    page_size: '200',
  });
  if (keyword.trim()) params.set('keywords', keyword.trim());
  const headers = new Headers({ Accept: 'application/json' });
  const authorization = getAuthorization();
  if (authorization) headers.set('Authorization', authorization);

  const response = await fetch(
    bffPath(`/proxy/v1/datasets?${params.toString()}`),
    { headers, credentials: 'include' },
  );
  if (!response.ok) {
    throw new Error(`Dataset list failed: ${response.status}`);
  }
  const payload = asRecord(await response.json());
  const data = asRecord(payload.data);
  const candidates = [
    payload.data,
    data.data,
    payload.kbs,
    payload.items,
    data.items,
  ];
  const list = candidates.map(asArray).find((items) => items.length > 0) ?? [];
  return list
    .map((item): DatasetOption | undefined => {
      const record = asRecord(item);
      const id = String(record.id ?? record.dataset_id ?? '').trim();
      const name = String(record.name ?? record.title ?? '').trim();
      return id && name ? { id, name } : undefined;
    })
    .filter((item): item is DatasetOption => Boolean(item));
}
