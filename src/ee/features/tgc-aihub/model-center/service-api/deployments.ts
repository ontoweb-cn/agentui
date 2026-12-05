import { requestServiceAistack } from './client';
import {
  normalizeDeploymentInstance,
  normalizeDeploymentModel,
  normalizePage,
} from './normalize';
import type {
  DeploymentInstanceRecord,
  DeploymentModelRecord,
  DeploymentQuery,
  ServicePage,
} from './types';

function queryString(query: DeploymentQuery): string {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    perPage: String(query.pageSize ?? 20),
  });
  if (query.keyword?.trim()) params.set('search', query.keyword.trim());
  if (query.clusterId) params.set('cluster_id', query.clusterId);
  if (query.category) params.set('categories', query.category);
  if (query.state) params.set('state', query.state);
  return params.toString();
}

export async function listDeploymentModels(
  query: DeploymentQuery = {},
): Promise<ServicePage<DeploymentModelRecord>> {
  const body = await requestServiceAistack<unknown>(
    `/v2/models?${queryString(query)}`,
  );
  return normalizePage(
    body,
    query.page ?? 1,
    query.pageSize ?? 20,
    normalizeDeploymentModel,
  );
}

export async function listDeploymentInstances(
  query: DeploymentQuery = {},
): Promise<ServicePage<DeploymentInstanceRecord>> {
  const body = await requestServiceAistack<unknown>(
    `/v2/model-instances?${queryString(query)}`,
  );
  return normalizePage(
    body,
    query.page ?? 1,
    query.pageSize ?? 20,
    normalizeDeploymentInstance,
  );
}
