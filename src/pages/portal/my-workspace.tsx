/**
 * 门户 · 我的工作台：普通用户自助视图（仅本人数据）。
 *
 * 不依赖任何数据范围：计数来自 GET /api/me/summary，后端按当前 person 聚合。
 */

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import { Routes } from '@/constants/routes';
import { api, errorMessage } from '@/services/uid/api';
import { PageHeader, Panel } from './components/page';
import { ErrorState, LoadingState } from './components/state';
import { useMe } from './hooks';

export default function MyWorkspacePage() {
  const me = useMe();
  const query = useQuery({
    queryKey: ['uid', 'me-summary'],
    queryFn: async () => (await api.meSummary()).data,
    retry: false,
  });

  const summary = query.data;
  const cards = [
    {
      key: 'projects' as const,
      label: '我的项目',
      note: '我作为成员参与的项目',
      to: Routes.PortalProjects,
    },
    {
      key: 'units' as const,
      label: '我的部门',
      note: '我所属的部门与团队',
      to: Routes.PortalMyMemberships,
    },
    {
      key: 'invitations' as const,
      label: '待处理邀请',
      note: '等待我确认的项目邀请',
      to: Routes.PortalMyInvitations,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`你好，${me.person.name || me.person.person_no || '用户'}`}
        description="这里是你的个人工作台，汇总你参与的项目、部门与邀请。"
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            刷新
          </Button>
        }
      />

      {query.isLoading ? <LoadingState label="正在加载个人数据…" /> : null}
      {!query.isLoading && query.error ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {!query.isLoading && !query.error && summary ? (
        <section className="grid gap-3 sm:grid-cols-3">
          {cards.map((card) => (
            <Link
              key={card.key}
              to={card.to}
              className="rounded-lg border border-border-button bg-bg-card p-4 transition-colors hover:border-accent-primary"
            >
              <span className="text-xs text-text-secondary">{card.label}</span>
              <strong className="mt-1 block text-2xl font-semibold text-text-primary">
                {summary[card.key] ?? 0}
              </strong>
              <span className="mt-1 block text-xs text-text-tertiary">
                {card.note}
              </span>
            </Link>
          ))}
        </section>
      ) : null}

      <Panel title="快捷入口">
        <div className="flex flex-wrap gap-2">
          <Button asLink to={Routes.PortalProjects} variant="outline" size="sm">
            我的项目
          </Button>
          <Button
            asLink
            to={Routes.PortalMyMemberships}
            variant="outline"
            size="sm"
          >
            我的成员
          </Button>
          <Button
            asLink
            to={Routes.PortalMyInvitations}
            variant="outline"
            size="sm"
          >
            我的邀请
          </Button>
          <Button asLink to={Routes.PortalProfile} variant="outline" size="sm">
            个人资料
          </Button>
        </div>
      </Panel>
    </div>
  );
}
