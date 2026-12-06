import { ThemeEnum } from '@/constants/common';
import { cn } from '@/lib/utils';
import type { SkinDefinition } from '@/skins';
import React, { useEffect, useRef, useState } from 'react';

import { SkinCard } from './skin-card';

/**
 * 列数唯一真源:类名与方向键步长都从这里取。
 * 新增列数时在 GRID_CLASSES 补一项,COLUMNS 类型会强制同步,避免布局与键盘错位。
 */
const GRID_CLASSES = { 2: 'grid-cols-2', 3: 'grid-cols-3' } as const;

const COLUMNS: keyof typeof GRID_CLASSES = 2;

export type SkinGridProps = {
  skins: readonly SkinDefinition[];
  /** 当前皮肤 id */
  value: string;
  currentMode: ThemeEnum;
  onChange: (id: string) => void;
  /**
   * 当前预览中的皮肤 id。传入即为受控:由使用方持有唯一真源(如面板同时要显示状态条);
   * 不传则内部自持,便于单独使用本组件。
   */
  previewId?: string | null;
  /** 悬停预览:进入回传皮肤 id、离开回传 null */
  onPreviewChange?: (id: string | null) => void;
  ariaLabel: string;
};

/**
 * 皮肤网格(radiogroup + roving tabindex)。
 *
 * 方向键只移动焦点、不直接切换皮肤:切换会整页改配色,
 * 若随焦点即时生效,键盘浏览过程会不断闪变。
 * 悬停预览同样只改配色不提交,移出即还原。
 */
export function SkinGrid({
  skins,
  value,
  currentMode,
  onChange,
  previewId,
  onPreviewChange,
  ariaLabel,
}: SkinGridProps) {
  const itemsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusIndex, setFocusIndex] = useState(() =>
    Math.max(
      0,
      skins.findIndex((skin) => skin.id === value),
    ),
  );
  // 非受控回退:未传 previewId 时自己维护,避免使用方被迫持有状态
  const [innerPreviewId, setInnerPreviewId] = useState<string | null>(null);
  const activePreviewId = previewId ?? innerPreviewId;

  const handlePreview = (id: string | null) => {
    if (previewId === undefined) {
      setInnerPreviewId(id);
    }
    onPreviewChange?.(id);
  };

  // 选中项变化(含外部写入 storage)后,让 roving tabindex 跟上
  useEffect(() => {
    const index = skins.findIndex((skin) => skin.id === value);
    if (index >= 0) {
      setFocusIndex(index);
    }
  }, [skins, value]);

  const moveFocus = (next: number) => {
    const clamped = Math.min(Math.max(next, 0), skins.length - 1);
    setFocusIndex(clamped);
    itemsRef.current[clamped]?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const delta = (
      {
        ArrowRight: 1,
        ArrowLeft: -1,
        ArrowDown: COLUMNS,
        ArrowUp: -COLUMNS,
      } as Record<string, number>
    )[event.key];

    if (delta !== undefined) {
      event.preventDefault();
      moveFocus(focusIndex + delta);
      return;
    }
    if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(skins.length - 1);
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('grid gap-2', GRID_CLASSES[COLUMNS])}
      onKeyDown={handleKeyDown}
    >
      {skins.map((skin, index) => (
        <SkinCard
          key={skin.id}
          skin={skin}
          selected={skin.id === value}
          currentMode={currentMode}
          tabIndex={index === focusIndex ? 0 : -1}
          onSelect={onChange}
          onFocus={() => setFocusIndex(index)}
          onPreview={handlePreview}
          previewing={activePreviewId === skin.id}
          buttonRef={(element) => {
            itemsRef.current[index] = element;
          }}
        />
      ))}
    </div>
  );
}
