import { Button } from '@/components/ui/button';
import { useQuery } from '@tanstack/react-query';
import {
  LucideActivity,
  LucideBox,
  LucideCpu,
  LucideDatabase,
  LucideRefreshCw,
  LucideServer,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { listResource } from '../api/client';
import { getModelsOverview, getUsageRank } from '../api/overview';
import { ModelsPageFrame } from '../components/page-frame';
import { ModelsSectionState } from '../components/section-state';

const METRICS = [
  { key: 'clusters', labelKey: 'models.overview.clusters', icon: LucideServer },
  { key: 'nodes', labelKey: 'models.overview.nodes', icon: LucideBox },
  { key: 'gpus', labelKey: 'models.overview.gpus', icon: LucideCpu },
  { key: 'models', labelKey: 'models.overview.models', icon: LucideDatabase },
  {
    key: 'instances',
    labelKey: 'models.overview.instances',
    icon: LucideActivity,
  },
] as const;

export function ModelsOverviewPage() {
  const { t } = useTranslation();
  const overview = useQuery({
    queryKey: ['models-overview'],
    queryFn: getModelsOverview,
    retry: false,
  });
  const usage = useQuery({
    queryKey: ['models-usage-rank'],
    queryFn: getUsageRank,
    retry: false,
  });
  const deployments = useQuery({
    queryKey: ['models-overview-deployments'],
    queryFn: () =>
      listResource('/v2/models', { page: 1, pageSize: 5 }),
    retry: false,
  });
  const maxUsage = Math.max(
    1,
    ...(usage.data ?? []).map((item) => item.value),
  );

  return (
    <ModelsPageFrame
      title={t('models.overview.title')}
      description={t('models.overview.description')}
      actions={
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            void overview.refetch();
            void usage.refetch();
            void deployments.refetch();
          }}
        >
          <LucideRefreshCw className="size-4" />
          {t('models.actions.refresh')}
        </Button>
      }
    >
      <div className="space-y-4">
        {overview.isLoading ? (
          <ModelsSectionState
            kind="loading"
            title={t('models.common.loading')}
          />
        ) : overview.isError ? (
          <ModelsSectionState
            kind="error"
            title={t('models.overview.loadFailed')}
            description={(overview.error as Error).message}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void overview.refetch()}
              >
                {t('models.actions.retry')}
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {METRICS.map((metric) => {
              const Icon = metric.icon;
              return (
                <article
                  key={metric.key}
                  className="rounded-lg border border-border-button bg-bg-card/30 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs text-text-secondary">
                      {t(metric.labelKey)}
                    </span>
                    <Icon className="size-4 text-text-secondary" />
                  </div>
                  <strong className="mt-3 block text-2xl font-medium text-text-primary">
                    {overview.data?.resourceCounts[metric.key] ?? 0}
                  </strong>
                </article>
              );
            })}
          </div>
        )}

        <div className="grid gap-4 xl:grid-cols-2">
          <section className="rounded-lg border border-border-button bg-bg-card/30 p-4">
            <h3 className="text-sm font-medium text-text-primary">
              {t('models.overview.usageRank')}
            </h3>
            {usage.isError ? (
              <p className="mt-3 text-xs text-state-error">
                {t('models.overview.usageUnavailable')}
              </p>
            ) : (usage.data ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-text-secondary">
                {t('models.overview.noUsage')}
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {(usage.data ?? []).map((item) => (
                  <div key={item.name} className="grid gap-1">
                    <div className="flex justify-between gap-3 text-xs">
                      <span className="truncate text-text-secondary">
                        {item.name}
                      </span>
                      <span className="text-text-primary">{item.value}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-bg-base">
                      <div
                        className="h-full rounded-full bg-accent-primary"
                        style={{
                          width: `${Math.max(
                            2,
                            (item.value / maxUsage) * 100,
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-border-button bg-bg-card/30 p-4">
            <h3 className="text-sm font-medium text-text-primary">
              {t('models.overview.activeDeployments')}
            </h3>
            {deployments.isError ? (
              <p className="mt-3 text-xs text-state-error">
                {t('models.overview.deploymentsUnavailable')}
              </p>
            ) : (deployments.data?.items ?? []).length === 0 ? (
              <p className="mt-3 text-xs text-text-secondary">
                {t('models.overview.noDeployments')}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border-button">
                {(deployments.data?.items ?? []).map((item, index) => (
                  <li
                    key={String(item.id ?? index)}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span className="truncate text-text-primary">
                      {String(item.name ?? item.id ?? '-')}
                    </span>
                    <span className="shrink-0 text-xs text-text-secondary">
                      {String(item.state ?? item.status ?? '-')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </ModelsPageFrame>
  );
}
