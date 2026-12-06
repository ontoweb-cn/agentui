import { requestServiceAistack } from './client';
import {
  normalizeDeploymentInstance,
  normalizeDeploymentModel,
  normalizePage,
} from './normalize';
import type {
  DeploymentInstanceRecord,
  DeploymentModelRecord,
  DeploymentMutationPayload,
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

function parseKeyValueText(value?: string): Record<string, string> {
  if (!value?.trim()) return {};
  return Object.fromEntries(
    value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf('=');
        return separator >= 0
          ? [line.slice(0, separator).trim(), line.slice(separator + 1)]
          : [line, ''];
      })
      .filter(([key]) => Boolean(key)),
  );
}

function sourceField(
  source: DeploymentMutationPayload['source'],
  sourceRef?: string,
) {
  return source === 'huggingface'
    ? { huggingface_repo_id: sourceRef || null }
    : source === 'model_scope'
      ? { model_scope_model_id: sourceRef || null }
      : { local_path: sourceRef || null };
}

function deploymentBody(payload: DeploymentMutationPayload) {
  return {
    name: payload.name.trim(),
    source: payload.source,
    ...sourceField(payload.source, payload.sourceRef?.trim()),
    description: payload.description?.trim() || null,
    categories: payload.categories,
    cluster_id: payload.clusterId ? Number(payload.clusterId) : null,
    replicas: payload.replicas,
    backend: payload.backend?.trim() || null,
    backend_version: payload.backendVersion?.trim() || null,
    backend_parameters: payload.backendParameters?.trim() || null,
    image_name: payload.imageName?.trim() || null,
    env: parseKeyValueText(payload.envText),
    run_command: payload.runCommand?.trim() || null,
    access_policy: payload.accessPolicy ?? 'authed',
    placement_strategy: payload.placementStrategy ?? 'spread',
    restart_on_error: payload.restartOnError ?? true,
    revision_history_limit: payload.revisionHistoryLimit ?? 10,
  };
}

export async function createDeployment(
  payload: DeploymentMutationPayload,
): Promise<DeploymentModelRecord> {
  const body = await requestServiceAistack<unknown>('/v2/models', {
    method: 'POST',
    body: JSON.stringify(deploymentBody(payload)),
  });
  return normalizePage({ items: [body] }, 1, 1, normalizeDeploymentModel)
    .items[0];
}

export async function updateDeployment(
  id: string,
  payload: DeploymentMutationPayload,
): Promise<void> {
  await requestServiceAistack(`/v2/models/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(deploymentBody(payload)),
  });
}

export async function deleteDeployment(id: string): Promise<void> {
  await requestServiceAistack(`/v2/models/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function restartDeployment(id: string): Promise<void> {
  await requestServiceAistack(`/v2/models/${encodeURIComponent(id)}/restart`, {
    method: 'POST',
  });
}

export async function stopModelInstance(
  id: string,
  confirm = true,
): Promise<void> {
  if (confirm) {
    await requestServiceAistack(
      `/v2/model-instances/${encodeURIComponent(id)}/stop-confirmation`,
      { method: 'POST' },
    );
  }
  await requestServiceAistack(`/v2/model-instances/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
