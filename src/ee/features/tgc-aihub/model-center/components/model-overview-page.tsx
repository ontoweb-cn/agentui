import { Button } from '@/components/ui/button';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useQuery } from '@tanstack/react-query';
import { LucideRefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { getModelDashboard, getModelUsageSummary } from '../api';
import { modelCenterKeys } from '../query-keys';
import { ModelUsageChart } from './model-overview/model-usage-chart';
import { formatUpdatedAt } from './model-overview/overview-utils';
import { OverviewSummaryCards } from './model-overview/summary-cards';
import { SystemLoadChart } from './model-overview/system-load-chart';
import { UserTokenRanking } from './model-overview/user-token-ranking';
import { UtilizationGauges } from './model-overview/utilization-gauges';
import { ModelCenterSectionState } from './section-state';

const USAGE_DAYS = 30;

export function ModelOverviewPage({
  showHeading = true,
}: {
  showHeading?: boolean;
}) {
  const { t } = useTranslation();
  const { features, isLoading: featuresLoading } = useFeatureFlags();
  const enabled = features?.aistack === true;
  const dashboardQuery = useQuery({
    queryKey: modelCenterKeys.overview(),
    queryFn: getModelDashboard,
    enabled,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
  const usageQuery = useQuery({
    queryKey: modelCenterKeys.overviewUsage(USAGE_DAYS),
    queryFn: () => getModelUsageSummary(USAGE_DAYS),
    enabled,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const refresh = () => {
    void dashboardQuery.refetch();
    void usageQuery.refetch();
  };

  if (featuresLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.common.loading')}
      />
    );
  }

  if (!enabled) {
    return (
      <ModelCenterSectionState
        kind="disabled"
        title={t('tgcAihub.modelCenter.featureDisabled.aistackTitle')}
        description={t(
          'tgcAihub.modelCenter.featureDisabled.aistackDescription',
        )}
      />
    );
  }

  if (dashboardQuery.isLoading) {
    return (
      <ModelCenterSectionState
        kind="loading"
        title={t('tgcAihub.modelCenter.management.overview.loading')}
      />
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <ModelCenterSectionState
        kind="error"
        title={t('tgcAihub.modelCenter.management.overview.loadFailed')}
        description={(dashboardQuery.error as Error | null)?.message}
        action={
          <Button variant="outline" size="sm" onClick={refresh}>
            <LucideRefreshCw className="size-4" />
            {t('tgcAihub.modelCenter.common.retry')}
          </Button>
        }
      />
    );
  }

  const updatedAt =
    Math.max(dashboardQuery.dataUpdatedAt, usageQuery.dataUpdatedAt) || 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className={showHeading ? undefined : 'hidden'}>
          <h3 className="text-lg font-medium text-text-primary">
            {t('tgcAihub.modelCenter.management.overview.title')}
          </h3>
          <p className="mt-1 text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.management.overview.updatedAt', {
              time: formatUpdatedAt(updatedAt),
            })}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          {!showHeading ? (
            <span className="text-xs text-text-secondary">
              {t('tgcAihub.modelCenter.management.overview.updatedAt', {
                time: formatUpdatedAt(updatedAt),
              })}
            </span>
          ) : null}
          <span className="rounded-md border border-border-button bg-bg-card px-3 py-1.5 text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.management.overview.allClusters')}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={dashboardQuery.isFetching || usageQuery.isFetching}
            data-testid="model-overview-refresh"
          >
            <LucideRefreshCw
              className={
                dashboardQuery.isFetching || usageQuery.isFetching
                  ? 'size-4 animate-spin'
                  : 'size-4'
              }
            />
            {t('tgcAihub.modelCenter.common.refresh')}
          </Button>
        </div>
      </div>

      <OverviewSummaryCards snapshot={dashboardQuery.data} label={t} />

      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(340px,1fr)]">
        <SystemLoadChart
          snapshot={dashboardQuery.data}
          title={t('tgcAihub.modelCenter.management.overview.systemLoad')}
          label={t}
        />
        <UtilizationGauges snapshot={dashboardQuery.data} label={t} />
      </div>

      <div>
        <h4 className="mb-3 text-base font-medium text-text-primary">
          {t('tgcAihub.modelCenter.management.overview.last30Days')}
        </h4>
        {usageQuery.isLoading ? (
          <ModelCenterSectionState
            kind="loading"
            title={t('tgcAihub.modelCenter.common.loading')}
          />
        ) : usageQuery.isError ? (
          <ModelCenterSectionState
            kind="error"
            title={t(
              'tgcAihub.modelCenter.management.overview.usageLoadFailed',
            )}
            description={(usageQuery.error as Error | null)?.message}
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => void usageQuery.refetch()}
              >
                {t('tgcAihub.modelCenter.common.retry')}
              </Button>
            }
          />
        ) : (
          <div className="grid min-w-0 gap-5 xl:grid-cols-2">
            <ModelUsageChart
              summary={usageQuery.data}
              title={t('tgcAihub.modelCenter.management.overview.modelUsage')}
              otherLabel={t('tgcAihub.modelCenter.management.overview.other')}
              unknownLabel={t(
                'tgcAihub.modelCenter.management.overview.unknownModel',
              )}
              emptyLabel={t(
                'tgcAihub.modelCenter.management.overview.emptyUsage',
              )}
            />
            <UserTokenRanking
              summary={usageQuery.data}
              title={t(
                'tgcAihub.modelCenter.management.overview.userTokenTop10',
              )}
              emptyLabel={t(
                'tgcAihub.modelCenter.management.overview.emptyUsage',
              )}
              unknownLabel={t(
                'tgcAihub.modelCenter.management.overview.unknownUser',
              )}
            />
          </div>
        )}
      </div>
    </div>
  );
}
