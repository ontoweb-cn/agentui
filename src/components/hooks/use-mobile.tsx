import { useMediaQuery } from './use-media-query';

/** 与 Tailwind 的 md 断点对齐:767px 及以下算窄屏 */
export const MOBILE_QUERY = '(max-width: 767px)';

/** 当前视口是否窄屏;无 matchMedia(SSR/测试)按桌面处理 */
export function useIsMobile() {
  return useMediaQuery(MOBILE_QUERY);
}
