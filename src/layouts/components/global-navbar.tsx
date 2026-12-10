import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { cn } from '@/lib/utils';
import { supportsCssAnchor } from '@/utils/css-support';

import { Routes } from '@/constants/routes';

import { revealActive } from './reveal-active';
import { useNavMenu } from './use-nav-menu';

// anchor-name 只能用在标识符里出现的字符,路径里的斜杠换成连字符
const anchorNameOf = (prefix: string, path: string) =>
  `--${prefix}${path === Routes.Root ? '-root' : path.replace(/\//g, '-')}`;

/**
 * 宽屏内联一级导航。放不下时横向滚动:两端渐隐提示还有菜单,当前栏目自动滚入可见范围。
 * 窄屏的菜单入口在 AppMenuDrawer,两者共用 useNavMenu。
 */
function GlobalNavbar() {
  const { t } = useTranslation();
  const { menuItems, activePath } = useNavMenu();
  const navRef = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const navbarAnchorNamePrefix = useId().replace(/:/g, '');
  const activePathAnchorName = anchorNameOf(navbarAnchorNamePrefix, activePath);
  const hasAnyActive = menuItems.some(({ path }) => path === activePath);

  // 两端渐隐:对应一侧还有被裁掉的菜单时才出现。
  // 用户手动滚动时不拉回当前栏目,只在尺寸变化(窗口缩放、字体加载)时才拉回。
  // 两个 effect 都不依赖 menuItems:服务健康每 10~30 秒轮询一次,菜单数组每次
  // 都是新引用,写进依赖的话监听被反复重挂、导航被反复拉回当前栏目。
  // 菜单项增减、文案变长由这里对 <ul> 的尺寸监听兜底。
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => {
      const maxScroll = nav.scrollWidth - nav.clientWidth;
      const scrollable = maxScroll > 1;
      const next = {
        left: scrollable && nav.scrollLeft > 1,
        right: scrollable && nav.scrollLeft < maxScroll - 1,
      };
      // 值没变就返回原对象:滚动期间事件很密,否则每一帧都要重渲染整条导航
      setEdges((previous) =>
        previous.left === next.left && previous.right === next.right
          ? previous
          : next,
      );
    };
    const relayout = () => {
      update();
      revealActive(nav);
    };
    update();
    nav.addEventListener('scroll', update, { passive: true });
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(relayout);
    observer?.observe(nav);
    if (nav.firstElementChild) observer?.observe(nav.firstElementChild);
    return () => {
      nav.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, []);

  // 进入页面或切换栏目时,当前栏目滚入可见范围
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (nav) revealActive(nav);
  }, [activePath]);

  return (
    <div className="relative min-w-0">
      <nav
        ref={navRef}
        className="w-full min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <ul className="relative flex w-max items-center rounded-full p-1">
          {/* 只取 test id:菜单项上的 feature / service 是门控用的内部字段,不该落到 DOM 属性上 */}
          {menuItems.map(
            ({ path, name, icon: Icon, 'data-testid': testId }) => {
              const isActive = path === activePath;

              return (
                <li
                  key={path}
                  className={supportsCssAnchor ? 'relative' : undefined}
                  style={
                    supportsCssAnchor
                      ? {
                          anchorName: anchorNameOf(
                            navbarAnchorNamePrefix,
                            path,
                          ),
                        }
                      : undefined
                  }
                >
                  <Link
                    to={path}
                    data-testid={testId}
                    className={cn(
                      'h-10 whitespace-nowrap px-4 text-base inline-flex items-center justify-center gap-2',
                      'hover:text-current focus-visible:text-current rounded-full transition-all',
                      isActive && '!text-bg-base',
                      !supportsCssAnchor &&
                        isActive &&
                        'bg-text-primary border-b-2 border-b-accent-primary',
                    )}
                    aria-label={supportsCssAnchor ? undefined : t(name)}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    {Icon && <Icon className="size-4 shrink-0 stroke-[1.5]" />}
                    <span>{t(name)}</span>
                  </Link>
                </li>
              );
            },
          )}

          {supportsCssAnchor && (
            <li
              className={cn(
                'absolute -z-[1] bg-text-primary border-b-2 border-b-accent-primary rounded-full opacity-0',
                'transition-all',
                hasAnyActive && 'opacity-100',
              )}
              role="presentation"
              style={{
                top: 'anchor(top)',
                left: 'anchor(left)',
                width: 'anchor-size(width)',
                height: 'anchor-size(height)',
                positionAnchor: activePathAnchorName,
              }}
            />
          )}
        </ul>
      </nav>

      {edges.left && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-linear-to-r from-bg-base to-transparent"
        />
      )}
      {edges.right && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-linear-to-l from-bg-base to-transparent"
        />
      )}
    </div>
  );
}

export default GlobalNavbar;
