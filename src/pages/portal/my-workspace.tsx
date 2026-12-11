/**
 * 门户 · 我的工作台：普通用户自助中心（TAB 容器，门户工作台重构 R2/R3/R4）。
 *
 * 五个 TAB（概览/我的项目/我的成员/我的邀请/个人资料）——原四个独立入口页
 * （我的工作台/我的成员/我的邀请/个人资料）全部收敛到本页；TAB 状态同步
 * `?tab=`，支持深链与刷新保持。快捷入口不再跳转，内容直接在下方展示。
 */

import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { PageHeader } from './components/page';
import { useMe } from './hooks';
import { InvitationsTab } from './my-workspace/invitations-tab';
import { MembersTab } from './my-workspace/members-tab';
import { OverviewTab } from './my-workspace/overview-tab';
import { ProfileTab } from './my-workspace/profile-tab';
import { ProjectsTab } from './my-workspace/projects-tab';

const TAB_KEYS = [
  'overview',
  'projects',
  'members',
  'invitations',
  'profile',
] as const;

type TabKey = (typeof TAB_KEYS)[number];

const TAB_ITEMS: Array<{ key: TabKey; labelKey: string }> = [
  { key: 'overview', labelKey: 'portal.tab.overview' },
  { key: 'projects', labelKey: 'portal.tab.projects' },
  { key: 'members', labelKey: 'portal.tab.members' },
  { key: 'invitations', labelKey: 'portal.tab.invitations' },
  { key: 'profile', labelKey: 'portal.tab.profile' },
];

function parseTab(raw: string | null): TabKey {
  return (TAB_KEYS as readonly string[]).includes(raw ?? '')
    ? (raw as TabKey)
    : 'overview';
}

export default function MyWorkspacePage() {
  const { t } = useTranslation();
  const me = useMe();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseTab(searchParams.get('tab'));

  const setTab = (next: TabKey) => {
    // overview 为默认态：清参数保持地址干净；其余 TAB 写 ?tab=
    setSearchParams(next === 'overview' ? {} : { tab: next }, {
      replace: true,
    });
  };

  // 顶部刷新：失效全部工作台 TAB 查询（概览计数 + 各 TAB 列表）。
  const refreshAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['uid', 'me-summary'] });
    void queryClient.invalidateQueries({ queryKey: ['uid', 'me-memberships'] });
    void queryClient.invalidateQueries({ queryKey: ['uid', 'me-invitations'] });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t('portal.myWorkspace.greeting', {
          name:
            me.person.name ||
            me.person.person_no ||
            t('portal.myWorkspace.fallbackName'),
        })}
        description={t('portal.myWorkspace.description')}
        actions={
          <Button variant="outline" size="sm" onClick={refreshAll}>
            {t('portal.myWorkspace.refresh')}
          </Button>
        }
      />

      {/* TAB 条：URL ?tab= 同步，深链/刷新保持；键盘 ←/→ 可在 TAB 间移动（评审 CR-9） */}
      <div
        role="tablist"
        aria-label={t('portal.myWorkspace.tabsLabel')}
        className="flex flex-wrap items-center gap-1 border-b border-border-button pb-px"
        data-testid="my-workspace-tabs"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          const index = TAB_ITEMS.findIndex((item) => item.key === tab);
          const delta = event.key === 'ArrowRight' ? 1 : -1;
          const next =
            TAB_ITEMS[(index + delta + TAB_ITEMS.length) % TAB_ITEMS.length];
          setTab(next.key);
          // 焦点跟随：移动后把焦点落到新激活的 TAB 上
          const target = event.currentTarget.querySelector(
            `[data-testid="my-workspace-tab-${next.key}"]`,
          ) as HTMLElement | null;
          target?.focus();
          event.preventDefault();
        }}
      >
        {TAB_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            tabIndex={tab === item.key ? 0 : -1}
            data-testid={`my-workspace-tab-${item.key}`}
            className={cn(
              'relative px-3 py-2 text-sm transition-colors',
              'text-text-secondary hover:text-text-primary',
              tab === item.key &&
                'text-text-primary after:absolute after:inset-x-2 after:-bottom-px after:h-0.5 after:bg-accent-primary',
            )}
            onClick={() => setTab(item.key)}
          >
            {t(item.labelKey)}
          </button>
        ))}
      </div>

      {tab === 'overview' && <OverviewTab onOpenTab={setTab} />}
      {tab === 'projects' && <ProjectsTab />}
      {tab === 'members' && <MembersTab />}
      {tab === 'invitations' && <InvitationsTab />}
      {tab === 'profile' && <ProfileTab />}
    </div>
  );
}
