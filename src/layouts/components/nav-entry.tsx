import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

export interface NavEntry {
  /** 路由路径或页内标识,同时用于选中态匹配(最长前缀) */
  key: string;
  label: string;
  icon: ReactNode;
  /** 额外参与选中态匹配的路径前缀(如详情页);缺省仅用 key */
  activeKeys?: string[];
  /** 右侧附加信息(如资源计数);收起态不显示 */
  suffix?: ReactNode;
  testId?: string;
  /**
   * 外部链接：设置后该项以新窗口打开（不在站内导航），
   * 用于嵌入体验不佳、暂时直连外部系统的入口。只接受 http / https。
   */
  href?: string;
  /** 站内链接目标；缺省用 key。由调用方接管点击(onSelect)时忽略 */
  to?: string;
  /** 连续同组项显示分组标题；缺省保持扁平菜单。 */
  group?: {
    key: string;
    label: string;
  };
}

/**
 * 外链只认 http / https。目前的 href 都是代码里的常量,但 NavEntry 是跨页共享的类型,
 * 将来一旦有调用方把服务端数据放进 href,其它协议(javascript: 等)就会成为注入点。
 */
const isHttpUrl = (href: string) => {
  try {
    return /^https?:$/.test(new URL(href, window.location.href).protocol);
  } catch {
    return false;
  }
};

/**
 * 导航项:外链用 `<a>`,由调用方接管点击的用按钮,其余用站内链接。
 * 侧栏(展开 / 折叠)、窄屏页签条、窄屏抽屉、顶栏抽屉共用;尺寸由 className 决定,
 * 图标与文字的间距跟随 className 里的 gap。
 */
export function NavEntryButton({
  entry,
  active,
  onSelect,
  onActivate,
  iconOnly = false,
  className,
  testId,
}: {
  entry: NavEntry;
  active: boolean;
  /** 接管点击(如首页的页内切换);缺省按站内链接跳转 */
  onSelect?: (key: string) => void;
  /** 点击后的附加动作(如关闭抽屉) */
  onActivate?: () => void;
  /** 只显示图标(侧栏折叠时) */
  iconOnly?: boolean;
  className?: string;
  testId?: string;
}) {
  const classes = cn(
    buttonVariants({ variant: 'ghost' }),
    'relative h-10 text-base justify-start gap-2.5',
    active && 'bg-bg-card text-text-primary',
    iconOnly && 'justify-center gap-0 p-0',
    className,
  );
  const content = (
    <>
      <span
        className={cn(
          'flex min-w-0 items-center gap-[inherit]',
          iconOnly && 'gap-0',
        )}
      >
        {entry.icon}
        <span className={iconOnly ? 'hidden' : 'block min-w-0 truncate'}>
          {entry.label}
        </span>
      </span>
      {entry.suffix && (
        <span
          className={cn(
            'ml-auto text-[11px] text-text-secondary',
            iconOnly && 'hidden',
          )}
        >
          {entry.suffix}
        </span>
      )}
    </>
  );

  // 变体必须显式传给 Button:ghost 变体自身没有背景类,只靠类名字符串覆盖时
  // 默认变体(default)的实心底色会残留。
  const buttonProps = {
    'aria-label': entry.label,
    'aria-current': active ? ('page' as const) : undefined,
    'data-testid': testId,
    variant: 'ghost',
    className: classes,
  } as const;

  if (entry.href && isHttpUrl(entry.href)) {
    return (
      <a
        href={entry.href}
        target="_blank"
        rel="noreferrer noopener"
        aria-label={entry.label}
        data-testid={testId}
        className={classes}
        onClick={onActivate}
      >
        {content}
      </a>
    );
  }

  if (onSelect) {
    return (
      <Button
        {...buttonProps}
        onClick={() => {
          onSelect(entry.key);
          onActivate?.();
        }}
      >
        {content}
      </Button>
    );
  }

  return (
    <Button
      {...buttonProps}
      asLink
      to={entry.to ?? entry.key}
      onClick={onActivate}
    >
      {content}
    </Button>
  );
}
