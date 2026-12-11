/**
 * 我的工作台 · 我的成员 TAB：所属部门/团队任职关系（原我的成员页内容，
 * 门户工作台重构 R3——项目类关系归「我的项目」TAB，此处不再展示）。
 */

import { useQuery } from '@tanstack/react-query';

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

const KIND_LABEL: Record<string, string> = {
  unit: '任职部门',
  team: '团队',
};

/** 未知 kind（uid 契约未来扩展）显示「其他」，原始码经 title 保留可查（评审 CR-14）。 */
function kindLabel(kind: string): string {
  return KIND_LABEL[kind] ?? '其他';
}

export function MembersTab() {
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
              description="你还没有加入任何部门或团队。"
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
                    <TableCell
                      title={KIND_LABEL[item.kind] ? undefined : item.kind}
                    >
                      {kindLabel(item.kind)}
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
