// spec-013 P1-7: GlobalSearch 顶栏全局搜索
// 顶栏只放一个图标按钮:点击图标或按 ⌘K 展开输入框(浮在顶栏下方,不挤占导航),
// 再点图标、按 Esc 或点到别处收起。原先常驻的 220px 输入框是顶栏导航被挤窄的主因。

import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface GlobalSearchProps {
  /** 搜索关键词(受控,可选) */
  value?: string;
  /** 搜索回调(可选) */
  onChange?: (query: string) => void;
  /** 占位文案(可选) */
  placeholder?: string;
  /** 是否显示快捷键提示(可选,默认 ⌘K) */
  showShortcut?: boolean;
}

/**
 * GlobalSearch — 顶栏全局搜索入口。
 *
 * 当前为 UI 壳,onChange 仅透传,后续接入全局搜索逻辑。
 */
export function GlobalSearch({
  value,
  onChange,
  placeholder,
  showShortcut = true,
}: GlobalSearchProps) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const toggleRef = React.useRef<HTMLButtonElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);

  // ⌘K / Ctrl+K:展开并聚焦
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        // 已聚焦时不重复 preventDefault,避免干扰可能的浏览器扩展行为
        if (document.activeElement === inputRef.current) return;
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // 展开后聚焦:等输入框挂载再取焦点
  React.useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  // 点到入口和浮层以外的地方就收起;焦点跟着点击走,不用手动回焦
  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative flex items-center"
      data-testid="global-search"
    >
      {open && (
        <div
          id="global-search-panel"
          className="absolute end-0 top-full z-50 mt-2 w-[min(320px,calc(100vw-2rem))] rounded-md border-0.5 border-border-button bg-bg-base p-1 shadow-md"
        >
          <div className="relative flex items-center w-full">
            <Search
              className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-text-disabled"
              aria-hidden
            />
            <input
              ref={inputRef}
              type="text"
              value={value}
              onChange={(e) => onChange?.(e.target.value)}
              onKeyDown={(e) => {
                // 输入框随浮层卸载,收起时把焦点还给图标按钮,免得掉到 body
                if (e.key === 'Escape') {
                  setOpen(false);
                  toggleRef.current?.focus();
                }
              }}
              placeholder={
                placeholder ??
                t('globalSearch.placeholder', '搜索任务、应用、数据集...')
              }
              className={cn(
                'flex h-8 w-full rounded-md border-0.5 border-border-button bg-bg-input px-7 py-2 outline-hidden text-sm text-text-primary',
                'placeholder:text-text-disabled focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-accent-primary transition-colors',
              )}
              aria-label={t('globalSearch.ariaLabel', '全局搜索')}
            />
            {showShortcut && (
              <kbd
                className={cn(
                  'pointer-events-none absolute end-2 top-1/2 -translate-y-1/2',
                  'inline-flex h-5 select-none items-center gap-0.5 rounded-md border border-[var(--trae-line)]',
                  'bg-[var(--trae-surface)] px-1.5 font-mono text-[10px] text-trae-grey',
                )}
                aria-hidden
              >
                ⌘K
              </kbd>
            )}
          </div>
        </div>
      )}

      <Button
        ref={toggleRef}
        variant="ghost"
        size="icon"
        aria-label={t('globalSearch.ariaLabel', '全局搜索')}
        aria-expanded={open}
        aria-controls="global-search-panel"
        data-testid="global-search-toggle"
        onClick={() => setOpen((previous) => !previous)}
      >
        <Search />
      </Button>
    </div>
  );
}
