/**
 * 门户（intellect-uid）一级菜单布局。
 *
 * 能力/会话门控见 `./components/uid-scope`（与开发专区「项目管理」共用同一份）。
 * 权限门控：/api/me 成功后按 permissions 过滤二级导航；后端仍是最终裁决。
 */

import {
  LucideActivity,
  LucideBookOpen,
  LucideInbox,
  LucideLayers3,
  LucideLayoutDashboard,
  LucideLayoutGrid,
  LucideListChecks,
  LucideNetwork,
  LucideRefreshCw,
  LucideShieldCheck,
  LucideUpload,
  LucideUser,
  LucideUsers,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import type { Me } from '@/services/uid/api';
import { hasPermission } from '@/services/uid/format';
import { UidScope } from './components/uid-scope';

interface NavItem {
  to: string;
  /** i18n key，取值见 locales 的 portal.nav.*。 */
  labelKey: string;
  icon: LucideIcon;
  permission?: string;
  anyOf?: string[];
  /** 需要校级数据范围（与 uid 独立门户的 requireOrgScope 一致）。 */
  orgScope?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: Routes.PortalDashboard,
    labelKey: 'portal.nav.dashboard',
    icon: LucideLayoutDashboard,
  },
  {
    to: Routes.PortalUnits,
    labelKey: 'portal.nav.units',
    icon: LucideNetwork,
    permission: 'unit:read',
  },
  {
    to: Routes.PortalRoles,
    labelKey: 'portal.nav.roles',
    icon: LucideShieldCheck,
    permission: 'role:admin',
    orgScope: true,
  },
  {
    to: Routes.PortalApps,
    labelKey: 'portal.nav.apps',
    icon: LucideLayoutGrid,
    permission: 'role:admin',
    orgScope: true,
  },
  {
    to: Routes.PortalPersons,
    labelKey: 'portal.nav.persons',
    icon: LucideUsers,
    permission: 'person:read',
  },
  // 「项目与邀请」已迁到开发专区（/dev/projects），门户不再提供该入口。
  // 普通用户自助：仅在持基线权限（project:read:member）时出现。
  {
    to: Routes.PortalMyWorkspace,
    labelKey: 'portal.nav.my',
    icon: LucideLayoutDashboard,
    permission: 'project:read:member',
  },
  {
    to: Routes.PortalMyMemberships,
    labelKey: 'portal.nav.myMemberships',
    icon: LucideUsers,
    permission: 'project:read:member',
  },
  {
    to: Routes.PortalMyInvitations,
    labelKey: 'portal.nav.myInvitations',
    icon: LucideInbox,
    permission: 'project:read:member',
  },
  {
    to: Routes.PortalClasses,
    labelKey: 'portal.nav.classes',
    icon: LucideBookOpen,
    permission: 'class:read',
  },
  {
    to: Routes.PortalDicts,
    labelKey: 'portal.nav.dicts',
    icon: LucideLayers3,
    permission: 'dict:read',
  },
  {
    to: Routes.PortalJobs,
    labelKey: 'portal.nav.jobs',
    icon: LucideRefreshCw,
    permission: 'sync:write',
  },
  {
    to: Routes.PortalReconcile,
    labelKey: 'portal.nav.reconcile',
    icon: LucideActivity,
    permission: 'reconcile:read',
  },
  {
    to: Routes.PortalAuditLogs,
    labelKey: 'portal.nav.auditLogs',
    icon: LucideListChecks,
    permission: 'audit:read',
  },
  {
    to: Routes.PortalImports,
    labelKey: 'portal.nav.imports',
    icon: LucideUpload,
    permission: 'system:import',
  },
  {
    to: Routes.PortalSmtpSettings,
    labelKey: 'portal.nav.smtpSettings',
    icon: LucideInbox,
    permission: 'role:admin',
    orgScope: true,
  },
  {
    to: Routes.PortalProfile,
    labelKey: 'portal.nav.profile',
    icon: LucideUser,
  },
];

function visibleNav(me: Me): NavItem[] {
  const orgScope = me.scopes.some((scope) => scope.all);
  return NAV_ITEMS.filter((item) => {
    if (item.orgScope && !orgScope) return false;
    if (item.anyOf) {
      return item.anyOf.some((permission) =>
        hasPermission(me.permissions, permission),
      );
    }
    return item.permission
      ? hasPermission(me.permissions, item.permission)
      : true;
  });
}

export default function PortalLayout() {
  const { t } = useTranslation();

  return (
    <UidScope>
      {(me) => {
        // 二级菜单沿用「知识 / 资源」hub 的两栏壳：左侧菜单 + 右侧内容。
        const items: HubMenuItem[] = visibleNav(me).map((item) => {
          const Icon = item.icon;
          return {
            key: item.to,
            label: t(item.labelKey),
            icon: <Icon className="size-[1em]" />,
            testId: `portal-submenu-${item.to.split('/').pop()}`,
          };
        });

        return (
          <HubLayout
            testIdPrefix="portal"
            title={t('header.portal')}
            icon={<LucideLayoutDashboard className="size-5 shrink-0 stroke-[1.5]" />}
            items={items}
          >
            <Outlet context={me} />
          </HubLayout>
        );
      }}
    </UidScope>
  );
}
