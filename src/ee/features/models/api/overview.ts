import { modelsRequest } from './client';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

export interface ModelsOverview {
  resourceCounts: Record<string, number>;
  raw: Record<string, unknown>;
}

export async function getModelsOverview(): Promise<ModelsOverview> {
  const body = asRecord(await modelsRequest<unknown>('/v2/dashboard'));
  const counts = asRecord(
    body.resource_counts ?? asRecord(body.data).resource_counts,
  );
  return {
    resourceCounts: Object.fromEntries(
      Object.entries(counts)
        .map(([key, value]) => [key, Number(value)] as const)
        .filter(([, value]) => Number.isFinite(value)),
    ),
    raw: body,
  };
}

export interface UsageRankItem {
  name: string;
  value: number;
}

export async function getUsageRank(): Promise<UsageRankItem[]> {
  const body = asRecord(
    await modelsRequest<unknown>('/v2/dashboard/usage/stats'),
  );
  const data = asRecord(body.data);
  const candidates = [
    body.items,
    body.stats,
    data.items,
    data.stats,
  ].find(Array.isArray);
  return ((candidates ?? []) as unknown[])
    .map((item) => {
      const row = asRecord(item);
      const name = String(
        row.model_name ??
          row.name ??
          row.user_name ??
          row.label ??
          '-',
      );
      const value = Number(
        row.total_tokens ?? row.tokens ?? row.requests ?? row.value ?? 0,
      );
      return { name, value: Number.isFinite(value) ? value : 0 };
    })
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);
}
