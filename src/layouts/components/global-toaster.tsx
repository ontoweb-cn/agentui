import { useMediaQuery } from '@/components/hooks/use-media-query';
import { TOPBAR_COMPACT_QUERY } from '@/components/hooks/use-mobile';
import { Toaster } from '@/components/ui/sonner';

/**
 * 应用壳的全局提示（全站唯一 sonner 挂载点）。
 *
 * 位置统一 top-center（U1，ui-audit 2026-12-11）：message 链（52 文件）原本
 * 就按 call 传 top-center，直接 toast.* 与 notification 通道跟随本挂载配置。
 * 顶栏是紧凑形态（菜单按钮 + 抽屉，1024px 以下）时，提示排到顶栏下方 8px 处：
 * 顶栏下沿由顶栏自己发布成 CSS 变量；顶栏不在时变量不存在，退回 sonner 的默认边距
 * （32px，手机 16px），所以两处回退值都是「默认边距 − 8px」。桌面上保持原样。
 */
export function GlobalToaster() {
  const belowTopbar = useMediaQuery(TOPBAR_COMPACT_QUERY);

  return (
    <Toaster
      position="top-center"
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
