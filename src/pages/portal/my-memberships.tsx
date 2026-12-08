/**
 * 门户 · 我的成员：本人 active 的部门/团队与项目成员关系。
 *
 * 数据来自 GET /api/me/memberships（服务端按当前 person 过滤，不需要数据范围）。
 */

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Routes } from '@/constants/routes';
import { api, errorMessage } from '@/services/uid/api';
import { PageHeader, Panel } from './components/page';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from './components/state';

const KIND_LABEL: Record<string, string> = {
  unit: '任职部门',
  team: '团队',
  project: '项目',
};

export default function MyMembershipsPage() {
  const query = useQuery({
    queryKey: ['uid', 'me-memberships'],
    queryFn: async () => (await api.meMemberships()).data,
    retry: false,
  });

  const items = query.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="我的成员"
        description="查看你当前所属的部门、团队与参与的项目。"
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

      {query.isLoading ? <LoadingState label="正在加载成员关系…" /> : null}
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
              title="暂无成员关系"
              description="你还没有加入任何部门、团队或项目。"
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>类型</TableHead>
                  <TableHead>名称</TableHead>
                  <TableHead>角色</TableHead>
                  <TableHead>状态</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => (
                  <TableRow key={`${item.kind}-${item.id}`}>
                    <TableCell>{KIND_LABEL[item.kind] ?? item.kind}</TableCell>
                    <TableCell>
                      {item.kind === 'project' ? (
                        <Link
                          to={`${Routes.PortalProjects}/${item.scope_id}`}
                          className="text-accent-primary hover:underline"
                        >
                          {item.name || `#${item.scope_id}`}
                        </Link>
                      ) : (
                        item.name || `#${item.scope_id}`
                      )}
                    </TableCell>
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
