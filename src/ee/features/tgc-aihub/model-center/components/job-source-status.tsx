import type { TgcTaskSource } from '../../tasks/api';
import { useTranslation } from 'react-i18next';

export function JobSourceStatus({
  sources,
  warnings,
  ownerFilterApplied,
}: {
  sources?: TgcTaskSource[];
  warnings?: string[];
  ownerFilterApplied?: boolean;
}) {
  const { t } = useTranslation();
  const visibleSources = sources ?? [];
  const visibleWarnings = warnings ?? [];

  if (
    visibleSources.length === 0 &&
    visibleWarnings.length === 0 &&
    ownerFilterApplied !== false
  ) {
    return null;
  }

  return (
    <section
      className="rounded-lg border border-border-button bg-bg-card/30 px-3 py-2"
      aria-label={t('tgcAihub.modelCenter.jobs.sourceStatus')}
      data-testid="job-source-status"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="font-medium text-text-primary">
          {t('tgcAihub.modelCenter.jobs.sourceStatus')}
        </span>
        {visibleSources.map((source) => {
          const statusKey = !source.enabled
            ? 'sourceDisabled'
            : source.degraded || !source.healthy
              ? 'sourceDegraded'
              : 'sourceHealthy';
          return (
            <span
              key={source.name}
              className="rounded-sm border border-border-button px-2 py-0.5 text-text-secondary"
              title={source.lastError || source.lastDiscoverAt || undefined}
            >
              {source.name}: {t(`tgcAihub.modelCenter.jobs.${statusKey}`)}
            </span>
          );
        })}
        {ownerFilterApplied === false ? (
          <span className="text-state-warning">
            {t('tgcAihub.modelCenter.jobs.ownerFilterUnavailable')}
          </span>
        ) : null}
        {visibleWarnings.map((warning) => (
          <span key={warning} className="text-state-warning">
            {warning}
          </span>
        ))}
      </div>
    </section>
  );
}
