import { useIsMobile } from '@/components/hooks/use-mobile';
import { SkinGrid } from '@/components/skin-picker';
import { useSkin, useTheme } from '@/components/theme-provider';
import { Button } from '@/components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { ThemeEnum } from '@/constants/common';
import { cn } from '@/lib/utils';
import { LucideChevronDown, LucideMoon, LucideSun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

export type SkinMenuProps = {
  /** icon:顶栏图标按钮;compact:侧栏文字按钮 */
  variant?: 'icon' | 'compact';
  align?: 'start' | 'center' | 'end';
  className?: string;
};

/** 明暗档位:浅色 / 深色 / 跟随系统(偏好的唯一真源) */
const MODE_OPTIONS = [ThemeEnum.Light, ThemeEnum.Dark, ThemeEnum.System];

const MODE_LABEL_KEYS: Record<string, string> = {
  [ThemeEnum.Light]: 'skin.light',
  [ThemeEnum.Dark]: 'skin.dark',
  [ThemeEnum.System]: 'skin.system',
};

/**
 * 面板正文(明暗分段 + 皮肤网格):桌面 Popover 与移动端 Sheet 共用,
 * 避免两处各写一份导致键盘语义/预览行为漂移。
 */
function SkinPanel({
  open,
  className,
  activeModeRef,
}: {
  /** 浮层是否展开:关闭时清掉预览态,避免退场动画期间还挂着过期"预览中"文案 */
  open: boolean;
  className?: string;
  /** 已选明暗档位的按钮:浮层打开时把焦点放在它上面 */
  activeModeRef?: React.Ref<HTMLButtonElement>;
}) {
  const { t } = useTranslation();
  const { theme, themePreference, setTheme } = useTheme();
  const { skin, setSkin, skins, previewSkin } = useSkin();
  // 预览态的唯一真源:网格的描边与底部状态条都由它驱动,避免两处状态脱节
  const [peekId, setPeekId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setPeekId(null);
    }
  }, [open]);

  const current = skins.find((item) => item.id === skin) ?? skins[0];
  const peekSkin = skins.find((item) => item.id === peekId);
  const allowedModes =
    current.modes && current.modes.length > 0 ? current.modes : MODE_OPTIONS;

  const handlePreview = (id: string | null) => {
    setPeekId(id);
    previewSkin(id);
  };

  // 提交即结束预览:状态条与卡片标记要立刻反映"已选中",不能继续自称预览中
  const handleChange = (id: string) => {
    setPeekId(null);
    setSkin(id);
  };

  return (
    <div className={className}>
      <div
        role="group"
        aria-label={t('skin.mode')}
        className="flex gap-1 rounded-lg bg-bg-card p-1"
      >
        {MODE_OPTIONS.map((mode) => {
          // 选中态看"偏好"而非解析后的明暗:跟随系统时不能把当前实际明暗误标为已选
          const active = themePreference === mode;
          // 皮肤限定模式时禁用其余档位,避免出现"仅深色皮肤 + 浅色偏好"
          const disabled = !allowedModes.includes(mode);
          const restrictedToLight =
            allowedModes.length > 0 && allowedModes[0] === ThemeEnum.Light;
          return (
            <button
              key={mode}
              ref={active ? activeModeRef : undefined}
              type="button"
              aria-pressed={active}
              disabled={disabled}
              title={
                disabled
                  ? t(restrictedToLight ? 'skin.lightOnly' : 'skin.darkOnly')
                  : undefined
              }
              onClick={() => setTheme(mode)}
              className={cn(
                'flex-1 rounded-md px-2 py-1 text-xs transition-colors',
                'focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-accent-primary',
                active
                  ? 'bg-bg-component font-medium text-text-primary shadow-xs'
                  : 'text-text-secondary hover:text-text-primary',
                disabled && 'cursor-not-allowed opacity-50',
              )}
            >
              {t(MODE_LABEL_KEYS[mode])}
            </button>
          );
        })}
      </div>

      <div className="pb-2 pt-4 text-xs text-text-secondary">
        {t('skin.skins')}
      </div>

      <SkinGrid
        skins={skins}
        value={skin}
        currentMode={theme}
        onChange={handleChange}
        previewId={peekId}
        onPreviewChange={handlePreview}
        ariaLabel={t('skin.skins')}
      />

      {/* 状态条:悬停时明确"这是预览、未提交";未悬停时给出操作提示 */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="mt-3 flex items-center gap-1 border-t border-border-button pt-2 text-xs"
      >
        {peekSkin ? (
          <>
            <span className="text-text-secondary">{t('skin.previewing')}</span>
            <span className="font-medium text-text-primary">
              {peekSkin.name}
            </span>
          </>
        ) : (
          <span className="text-text-secondary">{t('skin.previewHint')}</span>
        )}
      </div>
    </div>
  );
}

/**
 * 外观入口:明暗分段 + 皮肤网格。
 *
 * 桌面选 Popover 而非 DropdownMenu:后者 RadioGroup 只支持单列方向键,
 * 无法承载两列网格;这里用自定义 radiogroup(SkinGrid)保证键盘语义。
 * 视口 <768px 改用底部 Sheet:Popover 在窄屏会被挤到贴边并遮挡卡片。
 */
export default function SkinMenu({
  variant = 'icon',
  align = 'end',
  className,
}: SkinMenuProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { skin, skins, previewSkin } = useSkin();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);

  const current = skins.find((item) => item.id === skin) ?? skins[0];
  const previewColor =
    theme === ThemeEnum.Dark ? current.preview[1] : current.preview[0];

  /**
   * 打开时把焦点放到已选的明暗档位。默认会聚焦第一个按钮(「浅色」)并带焦点环,
   * 深色用户会误以为选中的是浅色。键盘打开时焦点环照常显示,鼠标打开时不显示。
   */
  const activeModeRef = useRef<HTMLButtonElement | null>(null);
  const focusActiveMode = (event: Event) => {
    event.preventDefault();
    activeModeRef.current?.focus();
  };

  const handleOpenChange = (next: boolean) => {
    // 关闭时清掉悬停预览:内容卸载后 mouseleave 不会再触发,否则配色会残留
    if (!next) {
      previewSkin(null);
    }
    setOpen(next);
  };

  const trigger = (
    <Button
      variant="ghost"
      size={variant === 'icon' ? 'icon' : 'default'}
      className={cn(
        'relative',
        variant === 'compact' && 'gap-1 text-xs',
        className,
      )}
      aria-label={`${t('skin.title')}: ${current.name}`}
      title={`${t('skin.title')}: ${current.name}`}
      aria-expanded={open}
    >
      {variant === 'icon' ? (
        <>
          {theme === ThemeEnum.Dark ? <LucideMoon /> : <LucideSun />}
          {/* 小圆点 = 当前皮肤在该模式下的主色,用于区分同明暗下的不同皮肤 */}
          <span
            aria-hidden="true"
            className="absolute bottom-1 right-1 size-2.5 rounded-full border border-bg-base"
            style={{ backgroundColor: previewColor }}
          />
        </>
      ) : (
        <>
          {/* 与 icon 变体共用色点锚点,两处入口视觉语言一致 */}
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full border border-border-button"
            style={{ backgroundColor: previewColor }}
          />
          <span className="max-w-20 truncate">{current.name}</span>
          <LucideChevronDown className="size-3 shrink-0" />
        </>
      )}
    </Button>
  );

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          onOpenAutoFocus={focusActiveMode}
          className="max-h-[85vh] overflow-y-auto rounded-t-xl px-4 pt-3"
          // 底部安全区:iOS 的 home indicator 会压住最后一行卡片
          style={{ paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
        >
          {/* 抓手条:给出"可下滑关闭"的视觉暗示 */}
          <div
            aria-hidden="true"
            className="mx-auto mb-3 h-1 w-9 rounded-full bg-border-button"
          />
          <SheetTitle className="pb-3 pr-8 text-sm font-medium text-text-primary">
            {t('skin.title')}
          </SheetTitle>
          <SkinPanel open={open} activeModeRef={activeModeRef} />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>

      <PopoverContent
        align={align}
        onOpenAutoFocus={focusActiveMode}
        className="w-[320px] p-4"
      >
        <div className="pb-3 text-sm font-medium text-text-primary">
          {t('skin.title')}
        </div>

        <SkinPanel open={open} activeModeRef={activeModeRef} />
      </PopoverContent>
    </Popover>
  );
}
