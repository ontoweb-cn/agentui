import { requestServiceAistack } from './client';
import { normalizePage, normalizeServiceProvider } from './normalize';
import type {
  ServiceListQuery,
  ServicePage,
  ServiceProviderRecord,
} from './types';

export async function listServiceProviders(
  query: ServiceListQuery = {},
): Promise<ServicePage<ServiceProviderRecord>> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    perPage: String(query.pageSize ?? 20),
  });
  if (query.keyword?.trim()) params.set('search', query.keyword.trim());
  const body = await requestServiceAistack<unknown>(
    `/v2/model-providers?${params.toString()}`,
  );
  return normalizePage(
    body,
    query.page ?? 1,
    query.pageSize ?? 20,
    normalizeServiceProvider,
  );
}
