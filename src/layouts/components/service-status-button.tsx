import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useServiceHealth } from '@/hooks/use-service-health';
import { cn } from '@/lib/utils';
import {
  refreshServiceHealth,
  type ServiceHealthEntry,
} from '@/services/service-health-service';
import { LucideActivity, LucideRefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

type AggregateTone = 'healthy' | 'warning' | 'unknown';

function aggregateTone(
  entries: ServiceHealthEntry[],
  requestFailed: boolean,
): AggregateTone {
  if (requestFailed) return 'unknown';
  if (entries.length === 0) return 'unknown';
  if (
    entries.some(
      (entry) =>
        entry.status === 'unhealthy' ||
        entry.degraded ||
        entry.stale,
    )
  ) {
    return 'warning';
  }
  if (entries.some((entry) => entry.status === 'unknown')) {
    return 'unknown';
  }
  return 'healthy';
}

function statusTone(entry: ServiceHealthEntry): AggregateTone {
  if (
    entry.status === 'unhealthy' ||
    entry.degraded ||
    entry.stale
  ) {
    return 'warning';
  }
  return entry.status === 'healthy' ? 'healthy' : 'unknown';
}

function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function ServiceStatusButton({
  variant = 'icon',
}: {
  /** icon:顶栏图标按钮;row:窄屏菜单抽屉里的整行按钮 */
  variant?: 'icon' | 'row';
} = {}) {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const health = useServiceHealth();
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string>();
  const entries = useMemo(
    () => Object.values(health.snapshot?.services ?? {}),
    [health.snapshot],
  );
  const tone = aggregateTone(entries, Boolean(health.error));

  if (featuresLoading || features?.['intellect-uid'] !== true) {
    return null;
  }

  const handleRefresh = async () => {
    setRefreshing(true);
    setRefreshError(undefined);
    try {
      await refreshServiceHealth();
      await health.refetch();
    } catch (error) {
      setRefreshError(
        error instanceof Error
          ? error.message
          : t('header.serviceStatus.refreshFailed'),
      );
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <Button
        variant="ghost"
        size={variant === 'icon' ? 'icon' : 'default'}
        className={cn(
          variant === 'row' && 'h-11 w-full justify-start gap-3 px-3 text-base',
        )}
        aria-label={t('header.serviceStatus.open')}
        title={t('header.serviceStatus.open')}
        data-testid="service-status-button"
        onClick={() => setOpen(true)}
      >
        <span className="relative inline-flex">
          <LucideActivity className="size-4" />
          <span
            className={cn(
              'absolute -end-1 -top-0.5 size-2 rounded-full border-2 border-bg-base',
              tone === 'healthy' && 'bg-state-success',
              tone === 'warning' && 'bg-state-warning',
              tone === 'unknown' && 'bg-text-secondary',
            )}
            aria-hidden="true"
          />
        </span>
        {variant === 'row' && <span>{t('header.serviceStatus.title')}</span>}
      </Button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-[min(520px,96vw)] max-w-none overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{t('header.serviceStatus.title')}</SheetTitle>
            <SheetDescription>
              {t('header.serviceStatus.description')}
            </SheetDescription>
          </SheetHeader>

          <div className="mt-5 flex items-center justify-between gap-3">
            <span className="text-xs text-text-secondary">
              {health.snapshot?.generatedAt
                ? t('header.serviceStatus.checkedAt', {
                    time: formatTimestamp(health.snapshot.generatedAt),
                  })
                : t('header.serviceStatus.noSnapshot')}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
            >
              <LucideRefreshCw
                className={cn('size-4', refreshing && 'animate-spin')}
              />
              {t('header.serviceStatus.refresh')}
            </Button>
          </div>

          {refreshError ? (
            <p className="mt-3 text-xs text-state-error">{refreshError}</p>
          ) : null}
          {health.error ? (
            <p className="mt-3 text-xs text-state-error">
              {t('header.serviceStatus.loadFailed')}
            </p>
          ) : null}

          {entries.length === 0 ? (
            <p className="mt-6 rounded-md border border-dashed border-border-button px-4 py-8 text-center text-sm text-text-secondary">
              {health.error
                ? t('header.serviceStatus.unavailable')
                : t('header.serviceStatus.empty')}
            </p>
          ) : (
            <ul className="mt-5 divide-y divide-border-button rounded-lg border border-border-button">
              {entries.map((entry) => {
                const entryTone = statusTone(entry);
                return (
                  <li key={entry.name} className="space-y-2 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            entryTone === 'healthy' &&
                              'bg-state-success',
                            entryTone === 'warning' &&
                              'bg-state-warning',
                            entryTone === 'unknown' &&
                              'bg-text-secondary',
                          )}
                          aria-hidden="true"
                        />
                        <strong className="truncate text-sm font-medium text-text-primary">
                          {entry.name}
                        </strong>
                      </div>
                      <span className="shrink-0 text-xs text-text-secondary">
                        {t(`header.serviceStatus.status.${entry.status}`)}
                        {entry.degraded
                          ? ` · ${t('header.serviceStatus.degraded')}`
                          : ''}
                        {entry.stale
                          ? ` · ${t('header.serviceStatus.stale')}`
                          : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                      <span>
                        {t('header.serviceStatus.latency', {
                          value: entry.latencyMs ?? '-',
                        })}
                      </span>
                      <span>
                        {t('header.serviceStatus.lastCheck', {
                          value: formatTimestamp(entry.checkedAt),
                        })}
                      </span>
                      {entry.reason ? (
                        <span>
                          {t('header.serviceStatus.reason', {
                            value: entry.reason,
                          })}
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
