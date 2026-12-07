import { Button } from '@/components/ui/button';
import { LucideRefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { useModelsAvailability } from './availability';
import { ModelsSectionState } from './components/section-state';

/**
 * `/models/*` 页面门控。硬门控只有能力开关（`useModelsAvailability.enabled`），
 * 与侧栏入口同源；健康检查降级为页内提示，避免健康源不可用时整域不可达。
 */
export function ModelsGate() {
  const { t } = useTranslation();
  const { enabled, isLoading, health } = useModelsAvailability();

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

  const healthWarning = !health.isAvailable ? (
    <div
      className="flex items-center justify-between gap-3 rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-xs text-state-warning"
      data-testid="models-health-warning"
    >
      <span>
        {health.entry?.reason
          ? t('models.gate.unavailableReason', {
              reason: health.entry.reason,
            })
          : t('models.gate.unavailableDescription')}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void health.refetch()}
      >
        <LucideRefreshCw className="size-4" />
        {t('models.actions.retry')}
      </Button>
    </div>
  ) : health.entry?.degraded || health.entry?.stale ? (
    <div className="rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-xs text-state-warning">
      {health.entry?.stale
        ? t('models.gate.stale')
        : t('models.gate.degraded')}
    </div>
  ) : null;

  return (
    <div className="space-y-3">
      {healthWarning}
      <Outlet />
    </div>
  );
}
