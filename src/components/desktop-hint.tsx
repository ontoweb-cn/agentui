import { MonitorDown } from 'lucide-react';

/**
 * 重型页面在窄屏上的建议提示:画布、分块查看器这类交互在手机上受限,
 * 提示常驻显示、不阻断(页面本身照常渲染)。桌面上不渲染。
 */
export function DesktopHint() {
  return (
    <div
      data-testid="desktop-hint"
      className="md:hidden flex items-center gap-2 px-3 py-2 text-sm text-text-secondary bg-bg-card border-b border-border-button"
    >
      <MonitorDown className="size-4 shrink-0" />
      <span>此页面交互较重，建议在桌面端使用</span>
    </div>
  );
}
