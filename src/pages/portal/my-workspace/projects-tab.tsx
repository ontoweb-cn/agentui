/**
 * 我的工作台 · 我的项目 TAB：内联展示已加入/我管理的项目（重构 R4）。
 *
 * 数据来自 GET /api/me/memberships 过滤 kind=project；role_code=owner 标记
 * 「我管理」，其余为「已加入」。详情仍跳开发专区项目管理（管理功能不迁移）。
 */

import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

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
import { hasPermission } from '@/services/uid/format';
import { Panel } from '../components/page';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from '../components/state';
import { useMe } from '../hooks';
import { WORKSPACE_STALE_TIME_MS } from './tabs';

/** role_code → 徽章：owner 视为「我管理」，其余一律「已加入」。 */
function ownershipBadge(roleCode?: string): {
  labelKey: string;
  managed: boolean;
} {
  const role = (roleCode ?? '').toLowerCase();
  return role.includes('owner') || role.includes('manage')
    ? { labelKey: 'portal.myWorkspace.roleManaged', managed: true }
    : { labelKey: 'portal.myWorkspace.roleJoined', managed: false };
}

export function ProjectsTab() {
  const { t } = useTranslation();
  const me = useMe();
  // 「查看详情」跳开发专区项目详情页，后端 requireAny(project:read|read:own|read:member)——
  // 无任一权限点的用户隐藏链接，避免点击后 403（基线核实结论，2026-12-10）。
  const canViewDetail = [
    'project:read',
    'project:read:own',
    'project:read:member',
  ].some((permission) => hasPermission(me.permissions, permission));
  const query = useQuery({
    queryKey: ['uid', 'me-memberships'],
    queryFn: async () => (await api.meMemberships()).data,
    retry: false,
    select: (items) => items.filter((item) => item.kind === 'project'),
    staleTime: WORKSPACE_STALE_TIME_MS,
  });

  const items = query.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      {query.isLoading ? (
        <LoadingState label={t('portal.myWorkspace.loadingProjects')} />
      ) : null}
      {!query.isLoading && query.error ? (
        <ErrorState
          message={errorMessage(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {!query.isLoading && !query.error ? (
        <div data-testid="my-projects-list">
          <Panel bodyClassName="p-0">
            {items.length === 0 ? (
              <EmptyState
                title={t('portal.myWorkspace.noProjectsTitle')}
                description={t('portal.myWorkspace.noProjectsDescription')}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('portal.myWorkspace.colProject')}</TableHead>
                    <TableHead>{t('portal.myWorkspace.colMyRole')}</TableHead>
                    <TableHead>{t('portal.myWorkspace.colStatus')}</TableHead>
                    <TableHead>{t('portal.myWorkspace.colDetail')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const badge = ownershipBadge(item.role_code);
                    return (
                      <TableRow key={`${item.kind}-${item.id}`}>
                        <TableCell>
                          {item.name || `#${item.scope_id}`}
                        </TableCell>
                        <TableCell>
                          <span
                            className={
                              badge.managed
                                ? 'rounded-md bg-state-success/10 px-2 py-0.5 text-xs text-state-success'
                                : 'rounded-md bg-bg-secondary px-2 py-0.5 text-xs text-text-secondary'
                            }
                            data-testid="my-project-role-badge"
                          >
                            {t(badge.labelKey)}
                            {badge.managed && item.role_code
                              ? t('portal.myWorkspace.roleCodeSuffix', {
                                  code: item.role_code,
                                })
                              : ''}
                          </span>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={item.status} />
                        </TableCell>
                        <TableCell>
                          {canViewDetail ? (
                            <Link
                              to={`${Routes.DevProjects}/${item.scope_id}`}
                              className="text-accent-primary hover:underline"
                            >
                              {t('portal.myWorkspace.viewDetail')}
                            </Link>
                          ) : (
                            <span className="text-text-tertiary">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
