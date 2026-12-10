import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { LucideMenu } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { NavEntryButton, type NavEntry } from './nav-entry';
import { revealActive } from './reveal-active';

/** 窄屏页签条最多容纳的项数;超过或有分组时改用抽屉 */
export const MOBILE_TAB_MAX_ITEMS = 6;

/**
 * 窄屏二级导航的形态:短而扁平的菜单用页签条,有分组或项数更多时用抽屉。
 * 只有一组的分组菜单(如开发、系统的专区列表)同样用抽屉:页签条放不下分组标题,
 * 且专区名称较长,5 个页签在手机上要滑动才能看全。
 */
export function mobileNavMode(entries: NavEntry[]): 'tabs' | 'drawer' {
  const grouped = entries.some((entry) => entry.group);
  return !grouped && entries.length <= MOBILE_TAB_MAX_ITEMS ? 'tabs' : 'drawer';
}

interface MobileNavProps {
  entries: NavEntry[];
  activeKey?: string;
  onSelect?: (key: string) => void;
  title?: ReactNode;
  icon?: ReactNode;
  testIdPrefix?: string;
}

const scrollable =
  'overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden';

/**
 * 窄屏二级导航·页签条:短菜单横排,放不下时可横向滑动,当前项自动滚入可见范围。
 */
export function NavTabStrip({
  entries,
  activeKey,
  onSelect,
  title,
  icon,
  testIdPrefix,
}: MobileNavProps) {
  const { t } = useTranslation();
  const navRef = useRef<HTMLElement>(null);

  // 页签集合的标识:页签受 feature / 能力门控,开关异步返回前先挂出未门控的几项,
  // 之后才补齐。用 key 序列而不是 entries 做依赖:调用方多半每次渲染都新建菜单数组,
  // 数组身份变化不能触发重滚,否则用户手动滑动之后页面一重渲染就会被拉回当前页签;
  // 而 key 序列只在集合真变化时才不同。
  const entryKeys = entries.map((entry) => entry.key).join('\u0000');

  // 进入页面或切换页签时,当前页签滚入可见范围;尺寸变化(旋转、切换语言)时重算。
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    revealActive(nav);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => revealActive(nav));
    observer.observe(nav);
    for (const child of nav.children) observer.observe(child);
    return () => observer.disconnect();
  }, [activeKey, entryKeys]);

  return (
    <nav
      ref={navRef}
      aria-label={typeof title === 'string' && title ? title : t('header.menu')}
      data-testid={testIdPrefix && `${testIdPrefix}-mobile-tabs`}
      className={cn(
        'flex h-12 shrink-0 items-center gap-1 border-b-0.5 border-border-button px-2.5',
        scrollable,
      )}
    >
      {title && (
        <div className="flex shrink-0 items-center gap-2 pe-2 text-base font-medium text-text-primary">
          {icon}
          {title}
        </div>
      )}
      {entries.map((entry) => (
        <NavEntryButton
          key={entry.key}
          entry={entry}
          active={activeKey === entry.key}
          onSelect={onSelect}
          testId={entry.testId}
          className="h-9 shrink-0 px-3"
        />
      ))}
    </nav>
  );
}

/** 窄屏二级导航的「菜单」按钮:打开抽屉;关闭后焦点回到这里 */
export function MobileNavButton({
  testIdPrefix,
  open,
  menuButtonRef,
  onOpen,
}: {
  testIdPrefix?: string;
  open: boolean;
  menuButtonRef: React.RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      ref={menuButtonRef}
      variant="ghost"
      size="icon"
      className="-me-2 size-11"
      aria-label={t('header.menu')}
      aria-expanded={open}
      data-testid={testIdPrefix && `${testIdPrefix}-mobile-menu-button`}
      onClick={onOpen}
    >
      <LucideMenu />
    </Button>
  );
}

/** 窄屏二级导航·标题栏:图标 + 标题,右侧放操作(通常是「菜单」按钮) */
export function MobileNavBar({
  title,
  icon,
  action,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  action: ReactNode;
}) {
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 border-b-0.5 border-border-button px-2.5">
      {icon}
      {title && (
        <h1 className="min-w-0 flex-1 truncate text-base font-medium text-text-primary">
          {title}
        </h1>
      )}
      {action}
    </div>
  );
}

/**
 * 窄屏二级导航·抽屉:长菜单或分组菜单,按分组列出全部项。
 * 选中、点遮罩、按 Esc 关闭,关闭后焦点回到「菜单」按钮;路由变化即关闭。
 */
export function NavDrawer({
  open,
  onOpenChange,
  entries,
  activeKey,
  onSelect,
  title,
  icon,
  testIdPrefix,
  footer,
  closeRef,
}: MobileNavProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 抽屉底部区域(如退出登录) */
  footer?: ReactNode;
  /** 关闭后焦点落到的元素(「菜单」按钮) */
  closeRef?: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);
  const menuLabel = t('header.menu');

  // 只响应路径变化;未打开时调用是空操作
  useEffect(() => {
    close();
  }, [pathname, close]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        data-testid={testIdPrefix && `${testIdPrefix}-mobile-drawer`}
        className="flex w-[min(300px,85vw)] max-w-none flex-col gap-0 rounded-none p-0"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 'env(safe-area-inset-left)',
        }}
        onCloseAutoFocus={(event) => {
          // 抽屉由标题栏按钮打开(不是 SheetTrigger),关闭时手动回焦
          event.preventDefault();
          closeRef?.current?.focus();
        }}
      >
        <SheetHeader className="border-b-0.5 border-border-button px-5 py-3 text-left">
          {title ? (
            <SheetTitle className="flex items-center gap-2 text-base">
              {icon}
              {title}
            </SheetTitle>
          ) : (
            <SheetTitle className="sr-only">{menuLabel}</SheetTitle>
          )}
        </SheetHeader>

        <nav className="flex-1 overflow-y-auto py-2" aria-label={menuLabel}>
          <ul className="flex flex-col gap-1 px-2">
            {entries.map((entry, index) => {
              const previousGroup = entries[index - 1]?.group?.key;
              const showGroup =
                entry.group && entry.group.key !== previousGroup;

              return (
                <li key={entry.key}>
                  {showGroup && (
                    <div className="px-3 pb-1 pt-3 text-xs font-medium text-text-secondary">
                      {entry.group?.label}
                    </div>
                  )}
                  <NavEntryButton
                    entry={entry}
                    active={activeKey === entry.key}
                    onSelect={onSelect}
                    onActivate={close}
                    testId={entry.testId}
                    className="h-11 w-full px-3"
                  />
                </li>
              );
            })}
          </ul>
        </nav>

        {footer}
      </SheetContent>
    </Sheet>
  );
}
