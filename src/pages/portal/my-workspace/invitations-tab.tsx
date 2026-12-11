/**
 * 我的工作台 · 我的邀请 TAB：发给本人的 open 项目邀请（原我的邀请页内容）。
 *
 * 数据来自 GET /api/me/invitations；接受邀请仍在项目页完成（需要 invitation:accept）。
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
import { formatDateTime } from '@/services/uid/format';
import { Panel } from '../components/page';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from '../components/state';
import { WORKSPACE_STALE_TIME_MS } from './tabs';

export function InvitationsTab() {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['uid', 'me-invitations'],
    queryFn: async () => (await api.meInvitations()).data,
    retry: false,
    staleTime: WORKSPACE_STALE_TIME_MS,
  });

  const items = query.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      {query.isLoading ? (
        <LoadingState label={t('portal.myWorkspace.loadingInvitations')} />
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
              title={t('portal.myWorkspace.noInvitationsTitle')}
              description={t('portal.myWorkspace.noInvitationsDescription')}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('portal.myWorkspace.colProject')}</TableHead>
                  <TableHead>{t('portal.myWorkspace.colStatus')}</TableHead>
                  <TableHead>{t('portal.myWorkspace.colExpiresAt')}</TableHead>
                  <TableHead>{t('portal.myWorkspace.colUsage')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      {item.project_name || `#${item.project_id}`}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                    <TableCell>
                      {item.expires_at
                        ? formatDateTime(item.expires_at)
                        : t('portal.myWorkspace.noExpiry')}
                    </TableCell>
                    <TableCell>
                      {item.used_count}/
                      {item.max_uses || t('portal.myWorkspace.unlimited')}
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
