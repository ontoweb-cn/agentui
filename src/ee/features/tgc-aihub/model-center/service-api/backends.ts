import { requestServiceAistack } from './client';
import { normalizeInferenceBackend, normalizeList } from './normalize';
import type {
  BackendMutationPayload,
  InferenceBackendRecord,
  ServiceListQuery,
} from './types';

export async function listInferenceBackends(
  query: ServiceListQuery = {},
): Promise<InferenceBackendRecord[]> {
  const params = new URLSearchParams({
    page: String(query.page ?? 1),
    perPage: String(query.pageSize ?? 100),
  });
  if (query.keyword?.trim()) params.set('search', query.keyword.trim());
  const body = await requestServiceAistack<unknown>(
    `/v2/inference-backends?${params.toString()}`,
  );
  return normalizeList(body, normalizeInferenceBackend);
}

function backendBody(payload: BackendMutationPayload) {
  const backendSource = payload.backendSource?.trim() || 'custom';
  const rawName = payload.backendName.trim();
  const backendName =
    backendSource === 'custom' && !rawName.endsWith('-custom')
      ? `${rawName}-custom`
      : rawName;
  return {
    backend_name: backendName,
    backend_source: backendSource,
    description: payload.description?.trim() || null,
    enabled: payload.enabled ?? true,
    default_version: payload.defaultVersion?.trim() || null,
    version_configs: payload.versionConfigs ?? {},
    common_parameters: payload.commonParameters ?? null,
    default_backend_param: payload.defaultBackendParam ?? null,
    default_env: payload.defaultEnv ?? null,
    default_run_command: payload.defaultRunCommand?.trim() || null,
    default_entrypoint: payload.defaultEntrypoint?.trim() || null,
    health_check_path: payload.healthCheckPath?.trim() || null,
  };
}

export async function createInferenceBackend(
  payload: BackendMutationPayload,
): Promise<void> {
  await requestServiceAistack('/v2/inference-backends', {
    method: 'POST',
    body: JSON.stringify(backendBody(payload)),
  });
}

export async function updateInferenceBackend(
  id: string,
  payload: BackendMutationPayload,
): Promise<void> {
  await requestServiceAistack(
    `/v2/inference-backends/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(backendBody(payload)),
    },
  );
}

export async function deleteInferenceBackend(id: string): Promise<void> {
  await requestServiceAistack(
    `/v2/inference-backends/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
  );
}

export async function setInferenceBackendEnabled(
  backend: InferenceBackendRecord,
  enabled: boolean,
): Promise<void> {
  await updateInferenceBackend(backend.id, {
    backendName: backend.name,
    backendSource: backend.source ?? undefined,
    description: backend.description ?? undefined,
    enabled,
    defaultVersion: backend.defaultVersion ?? undefined,
    versionConfigs: backend.versionConfigs,
    commonParameters: backend.commonParameters,
    defaultBackendParam: backend.defaultBackendParam,
    defaultEnv: backend.defaultEnv,
    defaultRunCommand: backend.defaultRunCommand ?? undefined,
    defaultEntrypoint: backend.defaultEntrypoint ?? undefined,
    healthCheckPath: backend.healthCheckPath ?? undefined,
  });
}
