import { requestServiceAistack } from './client';
import { normalizePage, normalizeServiceProvider } from './normalize';
import type {
  ProviderMutationPayload,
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

function providerBody(payload: ProviderMutationPayload) {
  const providerType = payload.providerType?.trim() || 'openai';
  const apiKey = payload.apiKey?.trim();
  return {
    name: payload.name.trim(),
    description: payload.description?.trim() || null,
    timeout: payload.timeout ?? 120,
    proxy_url: payload.proxyUrl?.trim() || null,
    proxy_timeout: payload.proxyTimeout ?? null,
    config: {
      type: providerType,
      openaiCustomUrl: payload.baseUrl?.trim() || null,
    },
    models: payload.models
      .map((model) => ({
        name: model.name.trim(),
        category: model.category?.trim() || 'llm',
      }))
      .filter((model) => Boolean(model.name)),
    ...(apiKey ? { api_tokens: [{ input: apiKey }] } : {}),
  };
}

export async function createServiceProvider(
  payload: ProviderMutationPayload,
): Promise<void> {
  if (!payload.apiKey?.trim()) {
    throw new Error('Provider API key is required');
  }
  await requestServiceAistack('/v2/model-providers', {
    method: 'POST',
    body: JSON.stringify(providerBody(payload)),
  });
}

export async function updateServiceProvider(
  id: string,
  payload: ProviderMutationPayload,
): Promise<void> {
  await requestServiceAistack(`/v2/model-providers/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(providerBody(payload)),
  });
}

export async function deleteServiceProvider(id: string): Promise<void> {
  await requestServiceAistack(`/v2/model-providers/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function testServiceProviderModel(
  id: string,
  modelName: string,
): Promise<unknown> {
  return requestServiceAistack(
    `/v2/model-providers/${encodeURIComponent(id)}/test-model`,
    {
      method: 'POST',
      body: JSON.stringify({
        model_name: modelName,
      }),
    },
  );
}
