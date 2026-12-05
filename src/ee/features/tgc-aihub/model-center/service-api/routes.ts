import { requestServiceAistack } from './client';
import {
  normalizeList,
  normalizeModelRoute,
  normalizeModelRouteTarget,
  normalizePage,
} from './normalize';
import type {
  ModelRouteRecord,
  ModelRouteTargetRecord,
  ServiceListQuery,
  ServicePage,
} from './types';

function queryString(query: ServiceListQuery): string {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    perPage: String(query.pageSize ?? 20),
  });
  if (query.keyword?.trim()) params.set('search', query.keyword.trim());
  return params.toString();
}

export async function listModelRoutes(
  query: ServiceListQuery = {},
): Promise<ServicePage<ModelRouteRecord>> {
  const body = await requestServiceAistack<unknown>(
    `/v2/model-routes?${queryString(query)}`,
  );
  return normalizePage(
    body,
    query.page ?? 1,
    query.pageSize ?? 20,
    normalizeModelRoute,
  );
}

export async function listModelRouteTargets(
  routeId: string,
): Promise<ModelRouteTargetRecord[]> {
  const params = new URLSearchParams({
    route_id: routeId,
    page: '1',
    perPage: '100',
  });
  const body = await requestServiceAistack<unknown>(
    `/v2/model-route-targets?${params.toString()}`,
  );
  return normalizeList(body, normalizeModelRouteTarget);
}
