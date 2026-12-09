import { ThemeEnum } from '@/constants/common';
import { cn } from '@/lib/utils';
import type { SkinDefinition } from '@/skins';
import { LucideCheck } from 'lucide-react';
import React from 'react';
import { useTranslation } from 'react-i18next';

export type SkinCardProps = {
  skin: SkinDefinition;
  selected: boolean;
  /** 当前明暗模式:用于判断该皮肤是否受模式限制 */
  currentMode: ThemeEnum;
  /** roving tabindex:整组只有一个卡片为 0 */
  tabIndex: number;
  onSelect: (id: string) => void;
  onFocus?: () => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  /** 悬停预览:进入回传皮肤 id、离开回传 null;受限皮肤不触发预览 */
  onPreview?: (id: string | null) => void;
  /** 是否正被悬停预览:仅用于描边提示 */
  previewing?: boolean;
};

/**
 * 缩略图:四层小界面(底 / 导航条 / 内容块 / 强调块),让预览从"两条色块"
 * 变成能看出层级的迷你界面。导航条取侧栏面色:换肤后面积最大的变化就在侧栏,
 * 缩略图要如实反映它,而不是比真实页面更"花"。
 *
 * 色值全部来自 manifest.palette,只能内联 style —— 避免在 .tsx 里引入
 * 色值字面量,绕过 scripts/check-color-tokens.mjs 的 ratchet。
 */
/** 解析缩略图四色:palette 缺失时退回中性色板(品牌色只留作强调块) */
export function resolveThumbPalette(skin: SkinDefinition, mode: ThemeEnum) {
  const isDark = mode === ThemeEnum.Dark;
  const palette = skin.palette?.[isDark ? 'dark' : 'light'];
  return {
    base: palette?.base ?? 'var(--bg-base)',
    surface: palette?.surface ?? 'var(--bg-card)',
    // 默认皮肤没有侧栏面色(与页面底同色),退回 surface 以保留一条可见的导航条
    nav: palette?.nav ?? palette?.surface ?? 'var(--bg-card)',
    accent: palette?.accent ?? skin.preview[isDark ? 1 : 0],
    text: palette?.text ?? 'var(--text-disabled)',
  };
}

function SkinThumb({ skin, mode }: { skin: SkinDefinition; mode: ThemeEnum }) {
  const { base, nav, surface, accent, text } = resolveThumbPalette(skin, mode);

  return (
    <span
      aria-hidden="true"
      className="flex h-11 flex-col gap-1 overflow-hidden rounded-sm border border-border-button p-1.5"
      style={{ backgroundColor: base }}
    >
      {/* 导航条 = 侧栏面色 */}
      <span
        className="h-1 w-full rounded-[2px]"
        style={{ backgroundColor: nav }}
      />
      <span className="flex flex-1 gap-1">
        <span
          className="relative flex-1 rounded-[2px]"
          style={{ backgroundColor: surface }}
        >
          <span
            className="absolute left-1 top-1 h-0.5 w-1/2 rounded-[1px] opacity-40"
            style={{ backgroundColor: text }}
          />
        </span>
        <span
          className="w-4 rounded-[2px]"
          style={{ backgroundColor: accent }}
        />
      </span>
    </span>
  );
}

/**
 * 皮肤卡片:缩略图 + 名称 + 选中徽标 + 受限角标。
 * 三种状态各自有专属标记,且选中与预览不叠加(避免双描边)。
 */
export function SkinCard({
  skin,
  selected,
  currentMode,
  tabIndex,
  onSelect,
  onFocus,
  buttonRef,
  onPreview,
  previewing = false,
}: SkinCardProps) {
  const { t } = useTranslation();

  const modes = skin.modes;
  const restricted = Boolean(
    modes && modes.length > 0 && !modes.includes(currentMode),
  );
  const badge = restricted
    ? modes?.[0] === ThemeEnum.Light
      ? t('skin.lightOnly')
      : t('skin.darkOnly')
    : undefined;

  // 受限皮肤不预览:其配色未针对当前明暗适配,预览出来是误导性的中间态。
  const handlePreviewStart = () => {
    if (!restricted) {
      onPreview?.(skin.id);
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={badge ? `${skin.name}, ${badge}` : skin.name}
      title={badge}
      tabIndex={tabIndex}
      onClick={() => onSelect(skin.id)}
      onFocus={onFocus}
      onMouseEnter={handlePreviewStart}
      onMouseLeave={() => onPreview?.(null)}
      data-previewing={previewing ? 'true' : undefined}
      className={cn(
        'relative flex flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-colors',
        'focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-accent-primary',
        selected
          ? 'border-accent-primary bg-accent-primary/10 ring-1 ring-accent-primary'
          : 'border-border-button hover:bg-bg-card',
        // 已选中项再悬停时不加虚线:选中标记本身就是唯一状态,避免双描边
        previewing && !selected && 'border-dashed border-accent-primary',
      )}
    >
      <SkinThumb skin={skin} mode={currentMode} />

      <span className="flex items-center justify-between gap-1">
        <span className="truncate text-xs font-medium text-text-primary">
          {skin.name}
        </span>
        {selected && (
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-primary text-bg-base">
            <LucideCheck className="size-3" strokeWidth={3} />
          </span>
        )}
      </span>

      {/* 预览中标记:与受限角标同占位,但受限皮肤不会触发预览,二者不会同时出现 */}
      {previewing && !selected && (
        <span className="absolute right-1 top-1 rounded-sm border border-border-button bg-bg-component px-1 text-[10px] leading-4 text-accent-primary">
          {t('skin.previewing')}
        </span>
      )}

      {badge && (
        <span className="absolute right-1 top-1 rounded-sm border border-border-button bg-bg-component px-1 text-[10px] leading-4 text-text-secondary">
          {badge}
        </span>
      )}
    </button>
  );
}
