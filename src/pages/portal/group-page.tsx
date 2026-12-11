/**
 * 门户管理分组页：TAB 容器（系统设置 / 机构与人员 / 运行维护，门户 D5 后续）。
 *
 * 沿用「我的工作台」定型的 TAB 模式（门户工作台重构 R2）：?tab= 深链与刷新
 * 保持、白名单回落、role=tablist + ←/→ 键盘导航（CR-9）。差异点：默认 TAB =
 * 第一个「可见」TAB（随权限变化），深链指向无权限 TAB 时同样回落。
 * 面板组件由各分组包装页注入（按组静态 import，分包粒度=按组）。
 */

import type { ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { cn } from '@/lib/utils';

import { ForbiddenState } from './components/state';
import { useMe } from './hooks';
import { visibleTabs, type PortalGroup } from './nav-groups';

export function GroupPage({
  group,
  panes,
}: {
  group: PortalGroup;
  /** TAB key → 面板组件（分组包装页静态 import 注入）。 */
  panes: Record<string, ComponentType>;
}) {
  const { t } = useTranslation();
  const me = useMe();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabs = visibleTabs(group, me);
  const raw = searchParams.get('tab');
  // 深链校验基于「可见 TAB」白名单：无权限或非法值一律回落默认（首个可见 TAB）。
  const tab = tabs.some((item) => item.key === raw)
    ? (raw as string)
    : tabs[0]?.key;

  if (!tab) {
    // 深链直达但当前账号无该分组任何权限：与各页面无权限兜底同款。
    return <ForbiddenState detail={t('portal.groupPage.noGroupPermission')} />;
  }

  const setTab = (next: string) => {
    // 首个可见 TAB 为默认态：清参数保持地址干净；其余 TAB 写 ?tab=。
    setSearchParams(next === tabs[0].key ? {} : { tab: next }, {
      replace: true,
    });
  };

  const Pane = panes[tab];

  return (
    <div className="flex flex-col gap-4">
      {/* TAB 条：URL ?tab= 同步，深链/刷新保持；键盘 ←/→ 在可见 TAB 间移动（CR-9 同款） */}
      <div
        role="tablist"
        aria-label={t(group.labelKey)}
        className="flex flex-wrap items-center gap-1 border-b border-border-button pb-px"
        data-testid={`portal-group-tabs-${group.key}`}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          const index = tabs.findIndex((item) => item.key === tab);
          const delta = event.key === 'ArrowRight' ? 1 : -1;
          const next = tabs[(index + delta + tabs.length) % tabs.length];
          setTab(next.key);
          // 焦点跟随：移动后把焦点落到新激活的 TAB 上
          const target = event.currentTarget.querySelector(
            `[data-testid="portal-group-tab-${group.key}-${next.key}"]`,
          ) as HTMLElement | null;
          target?.focus();
          event.preventDefault();
        }}
      >
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            tabIndex={tab === item.key ? 0 : -1}
            data-testid={`portal-group-tab-${group.key}-${item.key}`}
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

      {/* 面板按条件渲染：切 TAB 即重新挂载对应功能页。这是有意决策（评审 CR-3）：
          十个管理页为手动拉数（useEffect+seq 防竞态，非 react-query），无 staleTime 可推广；
          同步/对账/审计等运维页数据新鲜度优先，且「切回即取最新」与原独立页面行为等价。
          代价是筛选/页码状态不保留——若管理员反馈抖动，再评估挂载保留/缓存方案。 */}
      {Pane ? <Pane /> : null}
    </div>
  );
}
