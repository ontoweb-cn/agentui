/** 我的工作台 TAB 注册表（容器与各 TAB 组件共用，避免循环引用）。 */

export const TAB_KEYS = [
  'overview',
  'projects',
  'members',
  'invitations',
  'profile',
] as const;

export type TabKey = (typeof TAB_KEYS)[number];

export const TAB_ITEMS: Array<{ key: TabKey; labelKey: string }> = [
  { key: 'overview', labelKey: 'portal.tab.overview' },
  { key: 'projects', labelKey: 'portal.tab.projects' },
  { key: 'members', labelKey: 'portal.tab.members' },
  { key: 'invitations', labelKey: 'portal.tab.invitations' },
  { key: 'profile', labelKey: 'portal.tab.profile' },
];

export function parseTab(raw: string | null): TabKey {
  return (TAB_KEYS as readonly string[]).includes(raw ?? '')
    ? (raw as TabKey)
    : 'overview';
}
