import { bffPath } from '@/utils/bff-base';

export type ServiceHealthStatus = 'healthy' | 'unhealthy' | 'unknown';

export interface ServiceHealthEntry {
  name: string;
  status: ServiceHealthStatus;
  checkedAt?: string | null;
  latencyMs?: number | null;
  reason?: string | null;
  degraded?: boolean;
  stale?: boolean;
  nextCheckAt?: string | null;
  group?: string | null;
  components?: Record<string, unknown>;
}

export interface ServiceHealthSnapshot {
  schemaVersion: number;
  generatedAt?: string | null;
  /** 健康源本身是否可用；false 表示监控缺口，不代表下游服务异常。 */
  sourceAvailable: boolean;
  services: Record<string, ServiceHealthEntry>;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : {};
}

function normalizeStatus(value: unknown): ServiceHealthStatus {
  return value === 'healthy' || value === 'unhealthy' ? value : 'unknown';
}

function normalizeEntry(name: string, value: unknown): ServiceHealthEntry {
  const raw = asRecord(value);
  return {
    name,
    status: normalizeStatus(raw.status),
    checkedAt: typeof raw.checked_at === 'string' ? raw.checked_at : null,
    latencyMs: typeof raw.latency_ms === 'number' ? raw.latency_ms : null,
    reason: typeof raw.reason === 'string' ? raw.reason : null,
    degraded: raw.degraded === true,
    stale: raw.stale === true,
    nextCheckAt:
      typeof raw.next_check_at === 'string' ? raw.next_check_at : null,
    group: typeof raw.group === 'string' ? raw.group : null,
    components: asRecord(raw.components),
  };
}

export function normalizeServiceHealth(body: unknown): ServiceHealthSnapshot {
  const envelope = asRecord(body);
  const data = asRecord(envelope.data ?? body);
  const services = Object.fromEntries(
    Object.entries(asRecord(data.services)).map(([name, value]) => [
      name,
      normalizeEntry(name, value),
    ]),
  );
  return {
    schemaVersion:
      typeof data.schema_version === 'number' ? data.schema_version : 1,
    generatedAt:
      typeof data.generated_at === 'string' ? data.generated_at : null,
    // 旧版 BFF 未下发该字段时按「源可用」处理，保持既有告警行为。
    sourceAvailable:
      typeof data.source_available === 'boolean' ? data.source_available : true,
    services,
  };
}

export async function fetchServiceHealth(
  names?: string[],
): Promise<ServiceHealthSnapshot> {
  const query = names?.length
    ? `?names=${encodeURIComponent(names.join(','))}`
    : '';
  const response = await fetch(bffPath(`/service-health${query}`), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Service health request failed (${response.status})`);
  }
  return normalizeServiceHealth(await response.json());
}

export async function refreshServiceHealth(
  names?: string[],
): Promise<ServiceHealthSnapshot> {
  const query = names?.length
    ? `?names=${encodeURIComponent(names.join(','))}`
    : '';
  const response = await fetch(bffPath(`/service-health/refresh${query}`), {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      | { message?: unknown }
      | undefined;
    throw new Error(
      typeof body?.message === 'string'
        ? body.message
        : `Service health refresh failed (${response.status})`,
    );
  }
  return normalizeServiceHealth(await response.json());
}

export function isServiceEntryUsable(
  entry: ServiceHealthEntry | undefined,
): boolean {
  if (!entry) return false;
  if (entry.status === 'healthy') return true;
  if (entry.degraded) return true;
  return entry.status === 'unknown' && entry.stale === true;
}
