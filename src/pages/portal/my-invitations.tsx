/**
 * 门户 · 我的邀请：发给本人的 open 项目邀请（不含邀请 token）。
 *
 * 数据来自 GET /api/me/invitations；接受邀请仍在项目页完成（需要 invitation:accept）。
 */

import { useQuery } from '@tanstack/react-query';

import { Button } from '@/components/ui/button';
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
import { PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from './components/state';

export default function MyInvitationsPage() {
  const query = useQuery({
    queryKey: ['uid', 'me-invitations'],
    queryFn: async () => (await api.meInvitations()).data,
    retry: false,
  });

  const items = query.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="我的邀请"
        description="查看等待你确认的项目邀请。"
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

      {query.isLoading ? <LoadingState label="正在加载邀请…" /> : null}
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
              title="暂无待处理邀请"
              description="有新的项目邀请时会显示在这里。"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>项目</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>有效期至</TableHead>
                  <TableHead>使用情况</TableHead>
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
                      {item.expires_at ? formatDateTime(item.expires_at) : '长期有效'}
                    </TableCell>
                    <TableCell>
                      {item.used_count}/{item.max_uses || '不限'}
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
