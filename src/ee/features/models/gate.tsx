import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useServiceAvailability } from '@/hooks/use-service-health';
import { LucideRefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { ModelsSectionState } from './components/section-state';

export function ModelsGate() {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const health = useServiceAvailability('aistack');

  if (featuresLoading || health.isLoading) {
    return (
      <ModelsSectionState
        kind="loading"
        title={t('models.common.loading')}
      />
    );
  }

  if (
    features?.aistack !== true ||
    features?.['intellect-uid'] !== true
  ) {
    return (
      <ModelsSectionState
        kind="disabled"
        title={t('models.gate.disabledTitle')}
        description={t('models.gate.disabledDescription')}
      />
    );
  }

  if (!health.isAvailable) {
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
