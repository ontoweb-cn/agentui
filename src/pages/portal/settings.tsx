/**
 * 门户 · 系统设置分组页（门户 D5 后续）：应用管理 / 数据字典 / 邮件通知 TAB 内联。
 *
 * 三个原独立入口页（/uid/apps|dicts|smtp-settings）收敛到本页 TAB，
 * 旧路径由路由层 loader 重定向到本页对应 ?tab=，书签无损。
 */

import type { ComponentType } from 'react';

import AppsPage from './apps';
import DictsPage from './dicts';
import { GroupPage } from './group-page';
import { getPortalGroup } from './nav-groups';
import SmtpSettingsPage from './smtp-settings';

const PANES: Record<string, ComponentType> = {
  apps: AppsPage,
  dicts: DictsPage,
  smtp: SmtpSettingsPage,
};

export default function SettingsPage() {
  return <GroupPage group={getPortalGroup('settings')} panes={PANES} />;
}
