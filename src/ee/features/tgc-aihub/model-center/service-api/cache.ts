import { requestServiceAistack } from './client';
import {
  normalizeCacheProvider,
  normalizeCacheService,
  normalizeList,
  normalizePage,
} from './normalize';
import type {
  CacheProviderRecord,
  CacheServiceMutationPayload,
  CacheServiceRecord,
  ServiceListQuery,
  ServicePage,
} from './types';

export async function listCacheServices(
  query: ServiceListQuery = {},
): Promise<ServicePage<CacheServiceRecord>> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    perPage: String(query.pageSize ?? 20),
  });
  if (query.keyword?.trim()) params.set('search', query.keyword.trim());
  const body = await requestServiceAistack<unknown>(
    `/v2/cache-services?${params.toString()}`,
  );
  return normalizePage(
    body,
    query.page ?? 1,
    query.pageSize ?? 20,
    normalizeCacheService,
  );
}

export async function listCacheProviders(): Promise<CacheProviderRecord[]> {
  const body = await requestServiceAistack<unknown>(
    '/v2/cache-providers?page=1&perPage=100',
  );
  return normalizeList(body, normalizeCacheProvider);
}

function cacheServiceBody(payload: CacheServiceMutationPayload) {
  return {
    name: payload.name.trim(),
    provider_name: payload.providerName,
    provider_version: payload.providerVersion?.trim() || null,
    cluster_id: Number(payload.clusterId),
    worker_id: payload.workerId ? Number(payload.workerId) : null,
    worker_selector: payload.workerSelector ?? {},
    ...(payload.config !== undefined ? { config: payload.config } : {}),
    restart_on_error: payload.restartOnError ?? true,
  };
}

export async function createCacheService(
  payload: CacheServiceMutationPayload,
): Promise<void> {
  await requestServiceAistack('/v2/cache-services', {
    method: 'POST',
    body: JSON.stringify(cacheServiceBody(payload)),
  });
}

export async function updateCacheService(
  id: string,
  payload: CacheServiceMutationPayload,
): Promise<void> {
  await requestServiceAistack(`/v2/cache-services/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(cacheServiceBody(payload)),
  });
}

export async function deleteCacheService(id: string): Promise<void> {
  await requestServiceAistack(`/v2/cache-services/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
