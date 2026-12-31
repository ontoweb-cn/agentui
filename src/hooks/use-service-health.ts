import {
  fetchServiceHealth,
  isServiceEntryUsable,
  type ServiceHealthEntry,
  type ServiceHealthSnapshot,
} from '@/services/service-health-service';
import { useQuery } from '@tanstack/react-query';

export const SERVICE_HEALTH_QUERY_KEY = 'bff-service-health';

function pollInterval(snapshot?: ServiceHealthSnapshot): number {
  if (!snapshot) return 30_000;
  const entries = Object.values(snapshot.services);
  return entries.some(
    (entry) =>
      entry.status !== 'healthy' ||
      entry.degraded === true ||
      entry.stale === true,
  )
    ? 10_000
    : 30_000;
}

export function useServiceHealth(names?: string[]) {
  const query = useQuery({
    queryKey: [SERVICE_HEALTH_QUERY_KEY, names ?? 'all'],
    queryFn: () => fetchServiceHealth(names),
    staleTime: 15_000,
    retry: 0,
    refetchOnWindowFocus: true,
    refetchInterval: (query) => pollInterval(query.state.data),
  });

  return {
    snapshot: query.data,
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error : undefined,
    refetch: query.refetch,
  };
}

export function useServiceAvailability(service: string) {
  const health = useServiceHealth([service]);
  const entry: ServiceHealthEntry | undefined =
    health.snapshot?.services[service];
  const sourceAvailable = health.snapshot
    ? health.snapshot.sourceAvailable
    : !health.error;
  return {
    ...health,
    entry,
    sourceAvailable,
    isAvailable: isServiceEntryUsable(entry),
  };
}
