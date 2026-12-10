import { Button } from '@/components/ui/button';
import { useIsMobile } from '@/components/hooks/use-mobile';
import { cn } from '@/lib/utils';
import { LucidePanelLeftClose, LucidePanelLeftOpen } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import {
  MobileNavBar,
  MobileNavButton,
  NavDrawer,
  NavTabStrip,
  mobileNavMode,
} from './mobile-nav';
import { NavEntryButton, type NavEntry } from './nav-entry';

export type HubMenuItem = NavEntry;

/**
 * hub 页共享两栏壳(首页/任务/知识):可折叠侧栏 + 内容区,间距对齐 chat 页。
 *
 * - 选中态:传入 activeKey 则完全受控(如首页的页内 state 切换);
 *   否则按 pathname 与菜单 key 做最长前缀匹配,无匹配则全部不选中
 *   (如能力隐藏的子菜单对应页面)。
 * - 菜单点击:默认 navigate(item.key);传入 onSelect 时导航由调用方处理。
 * - 头部:icon/title 均省略时仅保留折叠按钮(右对齐),如首页。
 * - 窄屏(768px 以下)没有侧栏:菜单不超过 6 项且无分组时是页签条,
 *   否则是标题栏 + 菜单抽屉(规则见 mobileNavMode)。
 */
export function HubLayout({
  title,
  icon,
  items,
  activeKey: controlledActiveKey,
  onSelect,
  testIdPrefix,
  contentClassName,
  variant,
  children,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  items: HubMenuItem[];
  activeKey?: string;
  onSelect?: (key: string) => void;
  testIdPrefix?: string;
  /** 内容区附加类名；默认保持 overflow-auto，需要列内独立滚动时传 overflow-hidden */
  contentClassName?: string;
  /**
   * 'san':tgc-aihub 门户的 sanzhi 家族皮肤(src/aihub/theme.css 挂 .hub-san
   * 钩子:侧栏选中=深绿底奶油字、标题宋体)。缺省不挂类,主 SPA 各 hub 不受影响。
   */
  variant?: 'san';
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  const isMobile = useIsMobile();

  const hasBrand = Boolean(title || icon);
  const activeKey =
    controlledActiveKey ??
    items
      .map((item) => ({
        item,
        matched: (item.activeKeys ?? [item.key])
          .filter((key) => pathname.startsWith(key))
          .sort((a, b) => b.length - a.length)[0],
      }))
      .filter((entry) => entry.matched)
      .sort((a, b) => (b.matched?.length ?? 0) - (a.matched?.length ?? 0))[0]
      ?.item.key;

  const mobileNav =
    isMobile && items.length > 0 ? mobileNavMode(items) : undefined;

  return (
    <section
      className={cn(
        'pt-0.5 size-full min-w-0 flex flex-col',
        'md:grid md:grid-cols-[4rem_minmax(0,1fr)] md:grid-rows-1',
        !collapsed && 'md:grid-cols-[303px_minmax(0,1fr)]',
        variant === 'san' && 'hub-san',
      )}
    >
      {/* 侧栏只在 768px 及以上出现 */}
      <aside
        className={cn(
          'hidden md:flex shrink-0 w-16 bg-bg-base flex-col overflow-hidden',
          !collapsed && 'md:w-[303px]',
        )}
      >
        <header>
          <h1
            className={cn(
              'px-2 py-2 flex gap-2.5 items-center justify-center',
              collapsed
                ? 'flex-col'
                : hasBrand
                  ? 'justify-start px-6'
                  : 'justify-end px-6',
            )}
          >
            {collapsed && (
              <Button
                variant="transparent"
                size="icon-sm"
                className="border-0"
                aria-label={t('header.expandSidebar')}
                onClick={() => setCollapsed(false)}
                data-testid={testIdPrefix && `${testIdPrefix}-sidebar-open`}
              >
                <LucidePanelLeftOpen />
              </Button>
            )}

            {icon}

            {!collapsed && (
              <>
                {title && (
                  <span className="min-w-0 flex-1 truncate text-base font-medium">
                    {title}
                  </span>
                )}
                <Button
                  variant="transparent"
                  size="icon-sm"
                  className="border-0"
                  aria-label={t('header.collapseSidebar')}
                  onClick={() => setCollapsed(true)}
                  data-testid={testIdPrefix && `${testIdPrefix}-sidebar-close`}
                >
                  <LucidePanelLeftClose />
                </Button>
              </>
            )}
          </h1>
        </header>

        <nav className="flex-1 overflow-auto mt-4 py-1">
          <ul
            className={cn(
              'px-2 flex flex-col gap-2 items-center',
              !collapsed && 'px-6 gap-3 items-stretch',
            )}
          >
            {items.map((item, index) => {
              const active = activeKey === item.key;
              const previousGroup = items[index - 1]?.group?.key;
              const showGroup =
                item.group && item.group.key !== previousGroup;

              return (
                <li key={item.key} className="w-full md:w-auto">
                  {showGroup ? (
                    <>
                      {/* 展开时显示分组标题,折叠时只留一条分隔线 */}
                      <div
                        className={cn(
                          'mx-3 my-1 border-t border-border-button',
                          !collapsed && 'hidden',
                        )}
                        aria-hidden="true"
                      />
                      <div
                        className={cn(
                          'px-3 pb-1 pt-3 text-xs font-medium text-text-secondary',
                          collapsed && 'hidden',
                        )}
                      >
                        {item.group?.label}
                      </div>
                    </>
                  ) : null}
                  <NavEntryButton
                    entry={item}
                    active={active}
                    onSelect={onSelect}
                    iconOnly={collapsed}
                    testId={item.testId}
                    className={collapsed ? 'size-10' : 'w-full px-3'}
                  />
                </li>
              );
            })}
          </ul>
        </nav>

        {/* 版本号脚注:主侧栏底部,收起态隐藏(布局方案:仅主侧栏底部) */}
        {!collapsed && (
          <footer className="hidden px-6 pb-3 pt-2 md:block">
            <span
              className="text-[11px] text-text-secondary select-none"
              data-testid="app-version"
            >
              v{import.meta.env.APP_VERSION}
            </span>
          </footer>
        )}
      </aside>

      {mobileNav === 'tabs' && (
        <NavTabStrip
          entries={items}
          activeKey={activeKey}
          onSelect={onSelect}
          title={hasBrand ? title : undefined}
          icon={icon}
          testIdPrefix={testIdPrefix}
        />
      )}
      {mobileNav === 'drawer' && (
        <>
          <MobileNavBar
            title={title}
            icon={icon}
            action={
              <MobileNavButton
                testIdPrefix={testIdPrefix}
                open={drawerOpen}
                menuButtonRef={menuButtonRef}
                onOpen={() => setDrawerOpen(true)}
              />
            }
          />
          <NavDrawer
            open={drawerOpen}
            onOpenChange={setDrawerOpen}
            entries={items}
            activeKey={activeKey}
            onSelect={onSelect}
            title={title}
            icon={icon}
            testIdPrefix={testIdPrefix}
            closeRef={menuButtonRef}
          />
        </>
      )}

      {/* 内容区间距对齐 chat 页:上 2px/左右 10px/下 10px */}
      <div
        className={cn(
          'px-2.5 pt-0.5 pb-2.5 flex flex-col min-w-0 min-h-0 flex-1 rounded-lg overflow-auto',
          contentClassName,
        )}
      >
        {children}
      </div>
    </section>
  );
}
