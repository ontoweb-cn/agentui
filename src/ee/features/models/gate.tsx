import { Button } from '@/components/ui/button';
import { LucideRefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { useModelsAvailability } from './availability';
import { ModelsSectionState } from './components/section-state';

/**
 * `/models/*` 页面门控。判定统一走 `useModelsAvailability`，与侧栏菜单同源，
 * 避免出现「菜单可见但页面不可用」。
 */
export function ModelsGate() {
  const { t } = useTranslation();
  const { enabled, available, isLoading, health } = useModelsAvailability();

  if (isLoading) {
    return (
      <ModelsSectionState
        kind="loading"
        title={t('models.common.loading')}
      />
    );
  }

  if (!enabled) {
    return (
      <ModelsSectionState
        kind="disabled"
        title={t('models.gate.disabledTitle')}
        description={t('models.gate.disabledDescription')}
      />
    );
  }

  if (!available) {
    return (
      <ModelsSectionState
        kind="disabled"
        title={t('models.gate.unavailableTitle')}
        description={
          health.entry?.reason
            ? t('models.gate.unavailableReason', {
                reason: health.entry.reason,
              })
            : t('models.gate.unavailableDescription')
        }
        action={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void health.refetch()}
          >
            <LucideRefreshCw className="size-4" />
            {t('models.actions.retry')}
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      {health.entry?.degraded || health.entry?.stale ? (
        <div className="rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-xs text-state-warning">
          {health.entry?.stale
            ? t('models.gate.stale')
            : t('models.gate.degraded')}
        </div>
      ) : null}
      <Outlet />
    </div>
  );
}
