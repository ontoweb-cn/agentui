import { useEffect, type RefObject } from 'react';

/** 顶栏下沿在视口里的位置（CSS 像素），挂在文档根节点上；固定定位的浮层据此让开顶栏 */
export const TOPBAR_BOTTOM_VAR = '--app-topbar-bottom';

/**
 * 把 ref 指向的顶栏实际的下沿发布成全局 CSS 变量，卸载时移除（浮层回到各自的默认边距）。
 *
 * 量的是下沿而不是高度：上方出现离线横幅时顶栏整体下移，刘海安全区的高度也自然算在里面。
 * 只给应用顶栏用——没有顶栏的页面（登录、安装向导）不该发布这个变量。
 */
export function usePublishTopbarBottom(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rootStyle = document.documentElement.style;
    const publish = () => {
      // 顶栏已从文档移除（切到没有顶栏的页面）时量到的全是 0，不要发布
      if (!el.isConnected) return;
      rootStyle.setProperty(
        TOPBAR_BOTTOM_VAR,
        `${el.getBoundingClientRect().bottom}px`,
      );
    };
    publish();
    // 老浏览器与测试环境可能没有这两个观察器：只发布一次，不跟踪变化
    const sizeObserver =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(publish);
    sizeObserver?.observe(el);
    // 顶栏上方出现或消失别的元素（离线横幅）时，顶栏整体下移但自身尺寸不变，
    // 尺寸观察器不会触发——盯着应用根节点的直接子元素有没有增减
    const siblingObserver =
      typeof MutationObserver === 'undefined'
        ? undefined
        : new MutationObserver(publish);
    const host = el.closest('#root');
    if (host) siblingObserver?.observe(host, { childList: true });

    return () => {
      sizeObserver?.disconnect();
      siblingObserver?.disconnect();
      rootStyle.removeProperty(TOPBAR_BOTTOM_VAR);
    };
  }, [ref]);
}
