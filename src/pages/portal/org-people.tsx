/**
 * 门户 · 机构与人员分组页（门户 D5 后续）：角色与授权 / 组织架构 / 人员管理 /
 * 班级管理 TAB 内联。
 *
 * 四个原独立入口页（/uid/roles|units|persons|classes）收敛到本页 TAB；
 * 旧路径由路由层 loader 重定向到本页对应 ?tab=，书签无损。人员新建/详情
 * （/uid/persons/new|:id）仍为独立路由，不受本页收敛影响。
 */

import type { ComponentType } from 'react';

import { GroupPage } from './group-page';
import { getPortalGroup } from './nav-groups';
import ClassesPage from './classes';
import PersonsPage from './persons';
import RolesPage from './roles';
import UnitsPage from './units';

const PANES: Record<string, ComponentType> = {
  roles: RolesPage,
  units: UnitsPage,
  persons: PersonsPage,
  classes: ClassesPage,
};

export default function OrgPeoplePage() {
  return <GroupPage group={getPortalGroup('org')} panes={PANES} />;
}
