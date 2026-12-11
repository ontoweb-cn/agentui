/**
 * 我的工作台 · 我的成员 TAB：所属部门/团队任职关系（原我的成员页内容，
 * 门户工作台重构 R3——项目类关系归「我的项目」TAB，此处不再展示）。
 */

import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { api, errorMessage } from '@/services/uid/api';
import { Panel } from '../components/page';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from '../components/state';
import { WORKSPACE_STALE_TIME_MS } from './tabs';

const KIND_LABEL_KEY: Record<string, string> = {
  unit: 'portal.myWorkspace.kindUnit',
  team: 'portal.myWorkspace.kindTeam',
};

export function MembersTab() {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['uid', 'me-memberships'],
    queryFn: async () => (await api.meMemberships()).data,
    retry: false,
    select: (items) => items.filter((item) => item.kind !== 'project'),
    staleTime: WORKSPACE_STALE_TIME_MS,
  });

  const items = query.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      {query.isLoading ? (
        <LoadingState label={t('portal.myWorkspace.loadingMemberships')} />
      ) : null}
      {!query.isLoading && query.error ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {!query.isLoading && !query.error ? (
        <Panel bodyClassName="p-0">
          {items.length === 0 ? (
            <EmptyState
              title={t('portal.myWorkspace.noMembershipsTitle')}
              description={t('portal.myWorkspace.noMembershipsDescription')}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.myWorkspace.colType')}</TableHead>
                  <TableHead>{t('common.name')}</TableHead>
                  <TableHead>{t('portal.myWorkspace.colRole')}</TableHead>
                  <TableHead>{t('portal.myWorkspace.colStatus')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={`${item.kind}-${item.id}`}>
                    <TableCell
                      title={KIND_LABEL_KEY[item.kind] ? undefined : item.kind}
                    >
                      {t(
                        KIND_LABEL_KEY[item.kind] ??
                          'portal.myWorkspace.kindOther',
                      )}
                    </TableCell>
                    <TableCell>{item.name || `#${item.scope_id}`}</TableCell>
                    <TableCell>{item.role_code || '—'}</TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      ) : null}
    </div>
  );
}
