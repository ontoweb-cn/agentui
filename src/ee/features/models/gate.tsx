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
      <ModelsSectionState kind="loading" title={t('models.common.loading')} />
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

  // 健康源本身不可用（uid 未提供 /api/system/services）只是监控缺口，
  // 不代表模型服务异常：页面照常可用，不展示告警条，避免「能用却一直报错」。
  // sourceAvailable=false 是 BFF 下发给所有角色的非敏感信号；reason 仅在
  // 管理员视角保留，不能再作为唯一判据（普通角色会被剥离 reason）。
  const healthSourceMissing =
    health.sourceAvailable === false ||
    (health.entry?.reason ?? '').startsWith('health_source');

  function renderHealthWarning() {
    if (healthSourceMissing || health.isLoading) {
      return null;
    }
    if (!health.isAvailable) {
      return (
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
      );
    }
    if (health.entry?.degraded || health.entry?.stale) {
      return (
        <div className="rounded-md border border-state-warning/30 bg-state-warning/5 px-3 py-2 text-xs text-state-warning">
          {health.entry?.stale
            ? t('models.gate.stale')
            : t('models.gate.degraded')}
        </div>
      );
    }
    return null;
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-3">
      {renderHealthWarning()}
      <div className="min-h-0 min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
