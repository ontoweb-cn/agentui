/**
 * 我的工作台 · 概览 TAB：三张计数卡（原跳转行为改为 TAB 内切换，重构 R2）。
 *
 * 数据来自 GET /api/me/summary，后端按当前 person 聚合，不依赖数据范围。
 */

import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import { api, errorMessage } from '@/services/uid/api';
import { ErrorState, LoadingState } from '../components/state';
import type { TabKey } from './tabs';
import { WORKSPACE_STALE_TIME_MS } from './tabs';

export function OverviewTab({
  onOpenTab,
}: {
  onOpenTab: (tab: TabKey) => void;
}) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['uid', 'me-summary'],
    queryFn: async () => (await api.meSummary()).data,
    retry: false,
    staleTime: WORKSPACE_STALE_TIME_MS,
  });

  const summary = query.data;
  const cards = [
    {
      key: 'projects' as const,
      tab: 'projects' as const,
      labelKey: 'portal.myWorkspace.cardProjects',
      noteKey: 'portal.myWorkspace.cardProjectsNote',
    },
    {
      key: 'units' as const,
      tab: 'members' as const,
      labelKey: 'portal.myWorkspace.cardUnits',
      noteKey: 'portal.myWorkspace.cardUnitsNote',
    },
    {
      key: 'invitations' as const,
      tab: 'invitations' as const,
      labelKey: 'portal.myWorkspace.cardInvitations',
      noteKey: 'portal.myWorkspace.cardInvitationsNote',
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      {query.isLoading ? (
        <LoadingState label={t('portal.myWorkspace.loadingSummary')} />
      ) : null}
      {!query.isLoading && query.error ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {!query.isLoading && !query.error && summary ? (
        <section className="grid gap-3 sm:grid-cols-3">
          {cards.map((card) => (
            <button
              key={card.key}
              type="button"
              data-testid={`my-workspace-card-${card.tab}`}
              onClick={() => onOpenTab(card.tab)}
              className="rounded-lg border border-border-button bg-bg-card p-4 text-left transition-colors hover:border-accent-primary"
            >
              <span className="text-xs text-text-secondary">
                {t(card.labelKey)}
              </span>
              <strong className="mt-1 block text-2xl font-semibold text-text-primary">
                {summary[card.key] ?? 0}
              </strong>
              <span className="mt-1 block text-xs text-text-tertiary">
                {t(card.noteKey)}
              </span>
            </button>
          ))}
        </section>
      ) : null}
    </div>
  );
}
