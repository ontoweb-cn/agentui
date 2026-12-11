/**
 * 门户 · 运行维护分组页（门户 D5 后续）：同步任务 / 对账看板 / 审计日志 TAB 内联。
 *
 * 三个原独立入口页（/uid/jobs|reconcile|audit-logs）收敛到本页 TAB，
 * 旧路径由路由层 loader 重定向到本页对应 ?tab=，书签无损。
 */

import type { ComponentType } from 'react';

import { GroupPage } from './group-page';
import { getPortalGroup } from './nav-groups';
import AuditLogsPage from './audit-logs';
import JobsPage from './jobs';
import ReconcilePage from './reconcile';

const PANES: Record<string, ComponentType> = {
  jobs: JobsPage,
  reconcile: ReconcilePage,
  auditLogs: AuditLogsPage,
};

export default function OperationsPage() {
  return <GroupPage group={getPortalGroup('ops')} panes={PANES} />;
}
