import { useMediaQuery } from '@/components/hooks/use-media-query';
import { TOPBAR_COMPACT_QUERY } from '@/components/hooks/use-mobile';
import { Toaster } from '@/components/ui/sonner';

/**
 * 应用壳的全局提示。
 *
 * 顶栏是紧凑形态（菜单按钮 + 抽屉，1024px 以下）时，提示排到顶栏下方 8px 处：
 * 顶栏下沿由顶栏自己发布成 CSS 变量；顶栏不在时变量不存在，退回 sonner 的默认边距
 * （32px，手机 16px），所以两处回退值都是「默认边距 − 8px」。
 * 桌面上保持原样。右上角（notification）与顶部居中（message）两种提示共用这组边距。
 */
export function GlobalToaster() {
  const belowTopbar = useMediaQuery(TOPBAR_COMPACT_QUERY);

  return (
    <Toaster
      position="top-right"
      expand
      richColors
      closeButton
      {...(belowTopbar && {
        offset: { top: 'calc(var(--app-topbar-bottom, 24px) + 8px)' },
        mobileOffset: { top: 'calc(var(--app-topbar-bottom, 8px) + 8px)' },
      })}
    />
  );
}
