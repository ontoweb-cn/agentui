/**
 * 门户管理菜单三分组注册表（系统设置 / 机构与人员 / 运行维护，门户 D5 后续）。
 *
 * 单一事实源：PortalLayout 左侧菜单与各分组 TAB 容器（group-page）共用同一份
 * 元数据；各 TAB 的 permission/orgScope 逐项沿用分组前 NAV_ITEMS 条目，权限
 * 语义零变化。本文件只放元数据，不放页面组件引用——组件映射在各分组包装页
 * （settings/org-people/operations），避免菜单布局 chunk 拖入全部管理页。
 */

import type { LucideIcon } from 'lucide-react';
import { LucideActivity, LucideNetwork, LucideSettings } from 'lucide-react';

import { Routes } from '@/constants/routes';
import type { Me } from '@/services/uid/api';
import { hasPermission } from '@/services/uid/format';

/** 分组内 TAB 的权限门控（与原 NAV_ITEMS 条目一一对应）。 */
export interface GroupTab {
  /** ?tab= 参数值，同时是 TAB testId 后缀。 */
  key: string;
  /** i18n key，复用 portal.nav.*（词条命名与需求一致）。 */
  labelKey: string;
  permission?: string;
  /** 任一权限点命中即显示（与 isEntryVisible 的 anyOf 语义一致）。 */
  anyOf?: string[];
  /** 需要校级数据范围（与 uid 后端的 requireOrgScope 一致）。 */
  orgScope?: boolean;
}

export interface PortalGroup {
  /** 分组标识，用于 testId 与组件映射。 */
  key: string;
  to: string;
  labelKey: string;
  icon: LucideIcon;
  tabs: GroupTab[];
}

/** 组内 TAB 顺序 = 需求原文列举顺序；权限字段照抄分组前的菜单声明。 */
export const PORTAL_GROUPS: PortalGroup[] = [
  {
    key: 'settings',
    to: Routes.PortalSettings,
    labelKey: 'portal.nav.systemSettings',
    icon: LucideSettings,
    tabs: [
      {
        key: 'apps',
        labelKey: 'portal.nav.apps',
        permission: 'role:admin',
        orgScope: true,
      },
      { key: 'dicts', labelKey: 'portal.nav.dicts', permission: 'dict:read' },
      {
        key: 'smtp',
        labelKey: 'portal.nav.smtpSettings',
        permission: 'role:admin',
        orgScope: true,
      },
    ],
  },
  {
    key: 'org',
    to: Routes.PortalOrgPeople,
    labelKey: 'portal.nav.orgPeople',
    icon: LucideNetwork,
    tabs: [
      {
        key: 'roles',
        labelKey: 'portal.nav.roles',
        permission: 'role:admin',
        orgScope: true,
      },
      { key: 'units', labelKey: 'portal.nav.units', permission: 'unit:read' },
      {
        key: 'persons',
        labelKey: 'portal.nav.persons',
        permission: 'person:read',
      },
      {
        key: 'classes',
        labelKey: 'portal.nav.classes',
        permission: 'class:read',
      },
    ],
  },
  {
    key: 'ops',
    to: Routes.PortalOps,
    labelKey: 'portal.nav.operations',
    icon: LucideActivity,
    tabs: [
      {
        // 后端 GET /api/jobs|/api/reconcile|/api/audit-logs 均 handler 级强制
        // Scope.All（校级范围）：TAB 必须同步 orgScope 门控，否则仅部门范围的
        // 授权用户（如「专业教师」持有三权限点）会看到 TAB 但面板 403。
        key: 'jobs',
        labelKey: 'portal.nav.jobs',
        permission: 'sync:write',
        orgScope: true,
      },
      {
        key: 'reconcile',
        labelKey: 'portal.nav.reconcile',
        permission: 'reconcile:read',
        orgScope: true,
      },
      {
        key: 'auditLogs',
        labelKey: 'portal.nav.auditLogs',
        permission: 'audit:read',
        orgScope: true,
      },
      {
        // 导入导出并入运行维护（需求 2026-12-22）：权限点与后端
        // /api/imports*|/api/exports* 的 require(system:import|system:export)
        // 一致；导出后端另需校级范围，由页面提交时按后端裁决展示错误。
        key: 'imports',
        labelKey: 'portal.nav.imports',
        permission: 'system:import',
      },
      {
        // U18-b（D7）：kb-app 运维入口——按 uid 应用权限点门控
        // （app/kb-app:platform-admin 全量 / app/kb-app:ops-read 只读），
        // 与 uid appContractRegistry `kb-app` 契约同源。
        key: 'kbApp',
        labelKey: 'portal.nav.kbApp',
        anyOf: ['app/kb-app:platform-admin', 'app/kb-app:ops-read'],
      },
    ],
  },
];

/** 单条权限门控判定（沿用原 visibleNav 的过滤语义）。 */
export function isEntryVisible(
  entry: { permission?: string; anyOf?: string[]; orgScope?: boolean },
  me: Me,
): boolean {
  if (entry.orgScope && !me.scopes.some((scope) => scope.all)) return false;
  if (entry.anyOf) {
    return entry.anyOf.some((permission) =>
      hasPermission(me.permissions, permission),
    );
  }
  return entry.permission
    ? hasPermission(me.permissions, entry.permission)
    : true;
}

/** 分组内对当前用户可见的 TAB（保持声明顺序）。 */
export function visibleTabs(group: PortalGroup, me: Me): GroupTab[] {
  return group.tabs.filter((tab) => isEntryVisible(tab, me));
}

/** 按 key 取分组定义（分组包装页使用；未知 key 直接抛错，fail-fast）。 */
export function getPortalGroup(key: string): PortalGroup {
  const group = PORTAL_GROUPS.find((item) => item.key === key);
  if (!group) throw new Error(`unknown portal group: ${key}`);
  return group;
}

/**
 * 旧管理列表路径 → 分组页 ?tab= 落点（门户 D5 后续）。
 * routes.tsx 的 loader 302 与交付文档共用此映射；落点 tab key 必须是
 * 目标分组已声明的 TAB（有测试兜底）。
 */
export const LEGACY_TAB_REDIRECTS: ReadonlyArray<{ from: string; to: string }> =
  [
    { from: Routes.PortalApps, to: `${Routes.PortalSettings}?tab=apps` },
    { from: Routes.PortalDicts, to: `${Routes.PortalSettings}?tab=dicts` },
    {
      from: Routes.PortalSmtpSettings,
      to: `${Routes.PortalSettings}?tab=smtp`,
    },
    { from: Routes.PortalRoles, to: `${Routes.PortalOrgPeople}?tab=roles` },
    { from: Routes.PortalUnits, to: `${Routes.PortalOrgPeople}?tab=units` },
    { from: Routes.PortalPersons, to: `${Routes.PortalOrgPeople}?tab=persons` },
    { from: Routes.PortalClasses, to: `${Routes.PortalOrgPeople}?tab=classes` },
    { from: Routes.PortalJobs, to: `${Routes.PortalOps}?tab=jobs` },
    { from: Routes.PortalReconcile, to: `${Routes.PortalOps}?tab=reconcile` },
    { from: Routes.PortalAuditLogs, to: `${Routes.PortalOps}?tab=auditLogs` },
    // 导入导出并入运行维护 TAB 后，原独立入口 302 保书签。
    { from: Routes.PortalImports, to: `${Routes.PortalOps}?tab=imports` },
  ];
