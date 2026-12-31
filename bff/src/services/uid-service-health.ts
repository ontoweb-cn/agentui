export type ServiceHealthStatus = 'healthy' | 'unhealthy' | 'unknown';

export interface ServiceHealthEntry {
  status: ServiceHealthStatus;
  checked_at?: string | null;
  latency_ms?: number | null;
  reason?: string | null;
  degraded?: boolean;
  stale?: boolean;
  next_check_at?: string | null;
  group?: string | null;
  components?: Record<string, unknown>;
}

export interface ServiceHealthSnapshot {
  schema_version: 1;
  generated_at: string | null;
  /**
   * 健康源本身是否可用（uid `/api/system/services` 可达且鉴权通过）。
   * 与逐服务 reason 分开暴露：BFF 会对非管理员剥离 reason 诊断字段，
   * 但 `source_available=false` 需要下发给所有角色，前端据此区分
   * 「监控缺口」与「真实服务异常」。
   */
  source_available: boolean;
  services: Record<string, ServiceHealthEntry>;
}

interface CacheState {
  expiresAt: number;
  snapshot: ServiceHealthSnapshot;
}

const DEFAULT_TTL_MS = 15_000;
const DEFAULT_GRACE_MS = 90_000;
const DEFAULT_TIMEOUT_MS = 1_500;
const DEGRADED_REASONS = new Set([
  'timeout',
  'refused',
  'dns_error',
  'tls_error',
]);

function readInt(
  value: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const parsed = Number((value ?? '').trim());
  return Number.isInteger(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
}

function unknownEntry(reason: string): ServiceHealthEntry {
  return {
    status: 'unknown',
    checked_at: null,
    latency_ms: null,
    reason,
    degraded: false,
    stale: false,
  };
}

function unknownSnapshot(
  names: string[],
  reason: string,
): ServiceHealthSnapshot {
  return {
    schema_version: 1,
    generated_at: null,
    source_available: false,
    services: Object.fromEntries(
      names.map((name) => [name, unknownEntry(reason)]),
    ),
  };
}

function normalizeEntry(value: unknown): ServiceHealthEntry {
  const raw =
    value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  const reason = typeof raw.reason === 'string' ? raw.reason : null;
  return {
    status:
      raw.status === 'healthy' || raw.status === 'unhealthy'
        ? raw.status
        : 'unknown',
    checked_at: typeof raw.checked_at === 'string' ? raw.checked_at : null,
    latency_ms: typeof raw.latency_ms === 'number' ? raw.latency_ms : null,
    reason,
    degraded:
      raw.degraded === true ||
      (reason !== null && DEGRADED_REASONS.has(reason)),
    stale: raw.stale === true,
    next_check_at:
      typeof raw.next_check_at === 'string' ? raw.next_check_at : null,
    group: typeof raw.group === 'string' ? raw.group : null,
    components:
      raw.components && typeof raw.components === 'object'
        ? (raw.components as Record<string, unknown>)
        : undefined,
  };
}

function normalizeSnapshot(body: unknown): ServiceHealthSnapshot {
  const raw =
    body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const data =
    raw.data && typeof raw.data === 'object'
      ? (raw.data as Record<string, unknown>)
      : raw;
  const servicesRaw =
    data.services && typeof data.services === 'object'
      ? (data.services as Record<string, unknown>)
      : {};
  return {
    schema_version: 1,
    generated_at:
      typeof data.generated_at === 'string' ? data.generated_at : null,
    source_available: true,
    services: Object.fromEntries(
      Object.entries(servicesRaw).map(([name, value]) => [
        name,
        normalizeEntry(value),
      ]),
    ),
  };
}

export function createUidServiceHealthClient(
  env: NodeJS.ProcessEnv = process.env,
  fetchImpl: typeof fetch = fetch,
) {
  const baseUrl = (env.UID_BASE_URL ?? '').trim().replace(/\/+$/, '');
  const token = (env.UID_SERVICE_TOKEN ?? '').trim();
  const ttlMs = readInt(
    env.UID_SERVICE_HEALTH_TTL_MS,
    DEFAULT_TTL_MS,
    1_000,
    300_000,
  );
  const graceMs = readInt(
    env.UID_SERVICE_HEALTH_UNKNOWN_GRACE_MS,
    DEFAULT_GRACE_MS,
    0,
    600_000,
  );
  const timeoutMs = readInt(
    env.UID_SERVICE_HEALTH_TIMEOUT_MS,
    DEFAULT_TIMEOUT_MS,
    500,
    10_000,
  );
  const caches = new Map<string, CacheState>();
  const inflights = new Map<string, Promise<ServiceHealthSnapshot>>();
  const previousHealthy = new Map<
    string,
    { snapshot: ServiceHealthSnapshot; receivedAt: number }
  >();

  async function load(names: string[]): Promise<ServiceHealthSnapshot> {
    const requestedNames = [...new Set(names)].sort();
    const cacheKey = requestedNames.join(',') || '*';
    const now = Date.now();
    const cached = caches.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.snapshot;
    }
    const pending = inflights.get(cacheKey);
    if (pending) {
      return pending;
    }

    const inflight = (async () => {
      if (!baseUrl) {
        return unknownSnapshot(requestedNames, 'health_source_not_configured');
      }
      const query = requestedNames.length
        ? `?names=${encodeURIComponent(requestedNames.join(','))}`
        : '';
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(
          `${baseUrl}/api/system/services${query}`,
          {
            headers: {
              Accept: 'application/json',
              ...(token ? { 'X-UID-Service-Token': token } : {}),
            },
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          throw new Error(`uid service health HTTP ${response.status}`);
        }
        return normalizeSnapshot(await response.json());
      } catch {
        const previous = previousHealthy.get(cacheKey);
        if (
          previous &&
          now - previous.receivedAt <= graceMs &&
          requestedNames.length > 0
        ) {
          return {
            ...previous.snapshot,
            services: Object.fromEntries(
              requestedNames.map((name) => {
                const entry = previous.snapshot.services[name];
                return [
                  name,
                  entry?.status === 'healthy'
                    ? { ...entry, stale: true }
                    : (entry ?? unknownEntry('health_source_unavailable')),
                ];
              }),
            ),
          };
        }
        return unknownSnapshot(requestedNames, 'health_source_unavailable');
      } finally {
        clearTimeout(timer);
      }
    })();
    inflights.set(cacheKey, inflight);

    try {
      const snapshot = await inflight;
      const hasHealthy = Object.values(snapshot.services).some(
        (entry) => entry.status === 'healthy',
      );
      if (hasHealthy) {
        previousHealthy.set(cacheKey, { snapshot, receivedAt: now });
      }
      caches.set(cacheKey, { snapshot, expiresAt: now + ttlMs });
      return snapshot;
    } finally {
      inflights.delete(cacheKey);
    }
  }

  return {
    get(names: string[] = []) {
      return load(names);
    },
    async refresh(names: string[] = []) {
      const cacheKey = [...new Set(names)].sort().join(',') || '*';
      caches.delete(cacheKey);
      return load(names);
    },
  };
}

export const uidServiceHealthClient = createUidServiceHealthClient();
