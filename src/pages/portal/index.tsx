/**
 * 门户（intellect-uid）一级菜单布局。
 *
 * 能力/会话门控见 `./components/uid-scope`（与开发专区「项目管理」共用同一份）。
 * 权限门控：/api/me 成功后按 permissions 过滤二级导航；后端仍是最终裁决。
 */

import {
  LucideLayoutDashboard,
  LucideUpload,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Outlet } from 'react-router';

import { Routes } from '@/constants/routes';
import { HubLayout, type HubMenuItem } from '@/layouts/components/hub-layout';
import type { Me } from '@/services/uid/api';
import { UidScope } from './components/uid-scope';
import {
  isEntryVisible,
  PORTAL_GROUPS,
  visibleTabs,
  type PortalGroup,
} from './nav-groups';

interface NavItem {
  to: string;
  /** i18n key，取值见 locales 的 portal.nav.*。 */
  labelKey: string;
  icon: LucideIcon;
  permission?: string;
  anyOf?: string[];
  /** 需要校级数据范围（与 uid 独立门户的 requireOrgScope 一致）。 */
  orgScope?: boolean;
  /** 分组子菜单（门户 D5 后续）：组内功能以 TAB 内联，元数据见 nav-groups.ts。 */
  group?: PortalGroup;
}

const NAV_ITEMS: NavItem[] = [
  {
    to: Routes.PortalDashboard,
    labelKey: 'portal.nav.dashboard',
    icon: LucideLayoutDashboard,
  },
  // 我的工作台：第 2 位，零权限点门槛（纯个人自助视图，门户工作台重构 R2）。
  {
    to: Routes.PortalMyWorkspace,
    labelKey: 'portal.nav.my',
    icon: LucideLayoutDashboard,
  },
  // 管理菜单三分组（门户 D5 后续）：应用/字典/SMTP → 系统设置，
  // 角色/组织/人员/班级 → 机构与人员，同步/对账/审计 → 运行维护；
  // 组内 TAB 与权限门控见 nav-groups.ts（语义与分组前逐项一致）。
  ...PORTAL_GROUPS.map(
    (group): NavItem => ({
      to: group.to,
      labelKey: group.labelKey,
      icon: group.icon,
      group,
    }),
  ),
  // 我的成员/我的邀请/个人资料已并入「我的工作台」TAB（门户工作台重构 R3），
  // 旧路径由路由层薄重定向到 /uid/my?tab=x，书签无损。
  {
    to: Routes.PortalImports,
    labelKey: 'portal.nav.imports',
    icon: LucideUpload,
    permission: 'system:import',
  },
];

function visibleNav(me: Me): NavItem[] {
  return NAV_ITEMS.filter((item) =>
    // 分组项可见 = 任一子 TAB 可见（无任何子权限时整组隐藏，与分组前等价）。
    item.group
      ? visibleTabs(item.group, me).length > 0
      : isEntryVisible(item, me),
  );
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
            icon={
              <LucideLayoutDashboard className="size-5 shrink-0 stroke-[1.5]" />
            }
            items={items}
          >
            <Outlet context={me} />
          </HubLayout>
        );
      }}
    </UidScope>
  );
}
