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
  RouteMutationPayload,
  RouteTargetMutationPayload,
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

function routeBody(
  payload: RouteMutationPayload,
  targets: Array<Record<string, unknown>> = [],
) {
  return {
    name: payload.name.trim(),
    description: payload.description?.trim() || null,
    categories: payload.categories,
    generic_proxy: payload.genericProxy ?? false,
    targets,
    ...(payload.meta ? { meta: payload.meta } : {}),
  };
}

function targetBody(payload: RouteTargetMutationPayload) {
  return {
    ...(payload.modelId ? { model_id: Number(payload.modelId) } : {}),
    ...(payload.providerId ? { provider_id: Number(payload.providerId) } : {}),
    ...(payload.overriddenModelName
      ? { overridden_model_name: payload.overriddenModelName }
      : {}),
    ...(payload.weight !== undefined ? { weight: payload.weight } : {}),
    ...(payload.maxRunningRequests !== undefined
      ? { max_running_requests: payload.maxRunningRequests }
      : {}),
  };
}

export async function createModelRoute(
  payload: RouteMutationPayload,
): Promise<string | undefined> {
  const body = await requestServiceAistack<unknown>('/v2/model-routes', {
    method: 'POST',
    body: JSON.stringify(routeBody(payload)),
  });
  const record = normalizeModelRoute(body);
  if (payload.accessPolicy) {
    await updateModelRouteAccess(record.id, payload.accessPolicy);
  }
  return record.id;
}

export async function updateModelRoute(
  id: string,
  payload: RouteMutationPayload,
): Promise<void> {
  const targets = await listModelRouteTargets(id);
  await requestServiceAistack(`/v2/model-routes/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(
      routeBody(
        payload,
        targets.map((target) => ({
          id: target.id ? Number(target.id) : null,
          model_id: target.modelId ? Number(target.modelId) : null,
          provider_id: target.providerId ? Number(target.providerId) : null,
          overridden_model_name: target.overriddenModelName ?? null,
          weight: target.weight ?? 0,
          max_running_requests: target.maxRunningRequests ?? null,
        })),
      ),
    ),
  });
  if (payload.accessPolicy) {
    await updateModelRouteAccess(id, payload.accessPolicy);
  }
}

export async function deleteModelRoute(id: string): Promise<void> {
  await requestServiceAistack(`/v2/model-routes/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function addModelRouteTargets(
  routeId: string,
  targets: RouteTargetMutationPayload[],
): Promise<void> {
  await requestServiceAistack(
    `/v2/model-routes/${encodeURIComponent(routeId)}/add-targets`,
    {
      method: 'POST',
      body: JSON.stringify(targets.map(targetBody)),
    },
  );
}

export async function updateModelRouteTarget(
  id: string,
  payload: RouteTargetMutationPayload,
): Promise<void> {
  await requestServiceAistack(
    `/v2/model-route-targets/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(targetBody(payload)),
    },
  );
}

export async function deleteModelRouteTarget(id: string): Promise<void> {
  await requestServiceAistack(
    `/v2/model-route-targets/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export async function updateModelRouteAccess(
  id: string,
  accessPolicy: 'public' | 'authed' | 'allowed_principals',
): Promise<void> {
  await requestServiceAistack(
    `/v2/model-routes/${encodeURIComponent(id)}/access`,
    {
      method: 'POST',
      body: JSON.stringify({
        access_policy: accessPolicy,
        users: [],
      }),
    },
  );
}
