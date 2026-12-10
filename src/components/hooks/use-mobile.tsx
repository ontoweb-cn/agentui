import { useMediaQuery } from './use-media-query';

/** 与 Tailwind 的 md 断点对齐:767px 及以下算窄屏 */
export const MOBILE_QUERY = '(max-width: 767px)';

/** 顶栏换成紧凑形态(菜单按钮 + 抽屉)的断点;全局提示据此决定要不要让开顶栏 */
export const TOPBAR_COMPACT_QUERY = '(max-width: 1023px)';

/** 当前视口是否窄屏;无 matchMedia(SSR/测试)按桌面处理 */
export function useIsMobile() {
  return useMediaQuery(MOBILE_QUERY);
}
