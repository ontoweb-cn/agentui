import { requestServiceAistack } from './client';
import { normalizeInferenceBackend, normalizeList } from './normalize';
import type { InferenceBackendRecord, ServiceListQuery } from './types';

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
