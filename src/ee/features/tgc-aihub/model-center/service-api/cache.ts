import { requestServiceAistack } from './client';
import { normalizeCacheService, normalizePage } from './normalize';
import type {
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
