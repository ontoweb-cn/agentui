import { useQuery } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/ui/button';
import { Routes } from '@/constants/routes';
import {
  ADMIN_DASHBOARD_PERMISSIONS,
  api,
  errorMessage,
} from '@/services/uid/api';
import {
  formatCount,
  formatDateTime,
  hasPermission,
  statusLabel,
} from '@/services/uid/format';
import { PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from './components/state';
import { useMe } from './hooks';

// labelKey/noteKey 在渲染期经 t() 解析（词条见 src/pages/portal/locales）。
const CARDS: Array<{
  key:
    | 'units'
    | 'persons'
    | 'projects'
    | 'classes'
    | 'pending_jobs'
    | 'manual_jobs';
  labelKey: string;
  noteKey: string;
}> = [
  {
    key: 'units',
    labelKey: 'portal.dashboard.cardUnits',
    noteKey: 'portal.dashboard.cardUnitsNote',
  },
  {
    key: 'persons',
    labelKey: 'portal.dashboard.cardPersons',
    noteKey: 'portal.dashboard.cardPersonsNote',
  },
  {
    key: 'projects',
    labelKey: 'portal.dashboard.cardProjects',
    noteKey: 'portal.dashboard.cardProjectsNote',
  },
  {
    key: 'classes',
    labelKey: 'portal.dashboard.cardClasses',
    noteKey: 'portal.dashboard.cardClassesNote',
  },
  {
    key: 'pending_jobs',
    labelKey: 'portal.dashboard.cardPendingJobs',
    noteKey: 'portal.dashboard.cardPendingJobsNote',
  },
  {
    key: 'manual_jobs',
    labelKey: 'portal.dashboard.cardManualJobs',
    noteKey: 'portal.dashboard.cardManualJobsNote',
  },
];

export default function DashboardPage() {
  const { t } = useTranslation();
  const me = useMe();
  // 管理面工作台只对持有任一管理读权限的主体有意义；仅基线权限的普通用户
  // 改落到「我的工作台」（个人项目/部门/邀请计数）。
  const canViewAdminDashboard = ADMIN_DASHBOARD_PERMISSIONS.some((permission) =>
    hasPermission(me.permissions, permission),
  );
  const query = useQuery({
    queryKey: ['uid', 'dashboard-summary'],
    queryFn: async () => (await api.dashboardSummary()).data,
    enabled: canViewAdminDashboard,
    retry: false,
  });

  if (!canViewAdminDashboard) {
    return <Navigate to={Routes.PortalMyWorkspace} replace />;
  }

  const summary = query.data;
  const reconcile = summary?.reconcile ?? null;
  const scopes = summary?.scopes ?? me.scopes;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.nav.dashboard')}
        description={t('portal.dashboard.description')}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {t('portal.dashboard.refresh')}
          </Button>
        }
      />

      {query.isLoading ? (
        <LoadingState label={t('portal.dashboard.loading')} />
      ) : null}
      {!query.isLoading && query.error ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {!query.isLoading && !query.error && summary ? (
        <>
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {CARDS.map((card) => (
              <article
                key={card.key}
                className="rounded-lg border border-border-button bg-bg-card p-4"
              >
                <span className="text-xs text-text-secondary">
                  {t(card.labelKey)}
                </span>
                <strong className="mt-1 block text-2xl font-semibold text-text-primary">
                  {formatCount(summary[card.key])}
                </strong>
                <span className="mt-1 block text-xs text-text-tertiary">
                  {t(card.noteKey)}
                </span>
              </article>
            ))}
          </section>

          <Panel
            title={t('portal.dashboard.reconcileStatus')}
            extra={
              reconcile?.status ? (
                <StatusBadge status={reconcile.status} />
              ) : null
            }
          >
            {reconcile ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.dashboard.status')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {statusLabel(reconcile.status)}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.dashboard.diffCount')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {formatCount(reconcile.diffs)}
                  </strong>
                </div>
                <div>
                  <span className="block text-xs text-text-secondary">
                    {t('portal.dashboard.lastRun')}
                  </span>
                  <strong className="mt-1 block text-sm text-text-primary">
                    {formatDateTime(
                      reconcile.last_run_at ?? reconcile.last_run,
                    )}
                  </strong>
                </div>
              </div>
            ) : (
              <EmptyState
                title={t('portal.dashboard.noReconcileTitle')}
                description={t('portal.dashboard.noReconcileDescription')}
              />
            )}
          </Panel>

          <Panel title={t('portal.dashboard.scopeTitle')}>
            {scopes.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {scopes.map((scope, index) => (
                  <li
                    key={`${scope.unit_id ?? 'all'}-${scope.path ?? index}`}
                    className="flex flex-wrap items-center gap-2 rounded-md bg-bg-secondary px-3 py-2 text-sm"
                  >
                    <span className="font-medium text-text-primary">
                      {scope.all ? t('portal.dashboard.allSchool') : scope.name}
                    </span>
                    {scope.path ? (
                      <code className="text-xs text-text-secondary">
                        {scope.path}
                      </code>
                    ) : null}
                    {scope.all ? null : (
                      <span className="text-xs text-text-tertiary">
                        {scope.include_descendants
                          ? t('portal.dashboard.includeDescendants')
                          : t('portal.dashboard.thisUnitOnly')}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                title={t('portal.dashboard.noScopeTitle')}
                description={t('portal.dashboard.noScopeDescription')}
              />
            )}
          </Panel>
        </>
      ) : null}
    </div>
  );
}
