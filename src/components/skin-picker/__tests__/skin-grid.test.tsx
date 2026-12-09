import { ThemeEnum } from '@/constants/common';
import type { SkinDefinition } from '@/skins';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';

import { SkinGrid } from '../skin-grid';
import { resolveThumbPalette } from '../skin-card';

// preview 用 token 引用而非色值字面量:与 check-color-tokens 的 ratchet 约定一致
const skins: SkinDefinition[] = [
  { id: 'default', name: 'Default', preview: ['var(--bg-base)', 'var(--accent-primary)'] },
  { id: 'ocean', name: 'Ocean', preview: ['var(--bg-base)', 'var(--text-primary)'] },
  { id: 'graphite', name: 'Graphite', preview: ['var(--bg-card)', 'var(--text-secondary)'] },
  {
    id: 'night',
    name: 'Night',
    preview: ['var(--bg-canvas)', 'var(--border-default)'],
    modes: [ThemeEnum.Dark],
  },
];

function renderGrid(
  props: Partial<React.ComponentProps<typeof SkinGrid>> = {},
) {
  const onChange = jest.fn();
  render(
    <SkinGrid
      skins={skins}
      value="ocean"
      currentMode={ThemeEnum.Light}
      onChange={onChange}
      ariaLabel="皮肤"
      {...props}
    />,
  );
  return { onChange };
}

describe('SkinGrid 键盘与选择', () => {
  it('整组只有一个 roving tabindex,且落在当前皮肤上', () => {
    renderGrid();

    const radios = screen.getAllByRole('radio');
    const focusable = radios.filter((radio) => radio.tabIndex === 0);

    expect(radios).toHaveLength(skins.length);
    expect(focusable).toHaveLength(1);
    expect(focusable[0]).toHaveAccessibleName(/Ocean/);
  });

  it('点击卡片回传皮肤 id,受限皮肤同样可选', () => {
    const { onChange } = renderGrid();

    fireEvent.click(screen.getByRole('radio', { name: /Ocean/ }));
    expect(onChange).toHaveBeenCalledWith('ocean');

    fireEvent.click(screen.getByRole('radio', { name: /Night/ }));
    expect(onChange).toHaveBeenCalledWith('night');
  });

  it('方向键按两列网格移动焦点', () => {
    renderGrid();

    const grid = screen.getByRole('radiogroup');
    const radios = screen.getAllByRole('radio');
    radios[1].focus();

    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(radios[2]);

    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(radios[3]);

    fireEvent.keyDown(grid, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(radios[1]);

    fireEvent.keyDown(grid, { key: 'Home' });
    expect(document.activeElement).toBe(radios[0]);

    fireEvent.keyDown(grid, { key: 'End' });
    expect(document.activeElement).toBe(radios[3]);
  });

  it('边界处不越界', () => {
    renderGrid();

    const grid = screen.getByRole('radiogroup');
    const radios = screen.getAllByRole('radio');
    radios[0].focus();

    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(radios[0]);

    fireEvent.keyDown(grid, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(radios[0]);
  });

  it('悬停可预览皮肤回传 id,移出回传 null', () => {
    const onPreviewChange = jest.fn();
    renderGrid({ onPreviewChange });

    const ocean = screen.getByRole('radio', { name: /Ocean/ });
    fireEvent.mouseEnter(ocean);
    expect(onPreviewChange).toHaveBeenLastCalledWith('ocean');
    expect(ocean).toHaveAttribute('data-previewing', 'true');

    fireEvent.mouseLeave(ocean);
    expect(onPreviewChange).toHaveBeenLastCalledWith(null);
    expect(ocean).not.toHaveAttribute('data-previewing');
  });

  it('受限皮肤不触发预览,移出仍回传 null', () => {
    const onPreviewChange = jest.fn();
    renderGrid({ onPreviewChange });

    const night = screen.getByRole('radio', { name: /Night/ });
    fireEvent.mouseEnter(night);
    expect(onPreviewChange).not.toHaveBeenCalled();

    fireEvent.mouseLeave(night);
    expect(onPreviewChange).toHaveBeenLastCalledWith(null);
  });

it('缩略图的导航条取侧栏面色;未声明 nav 时退回内容块色', () => {
  const withNav: SkinDefinition = {
    id: 'nav-skin',
    name: 'NavSkin',
    preview: ['var(--accent-primary)', 'var(--accent-primary)'],
    palette: {
      light: {
        base: 'var(--bg-base)',
        surface: 'var(--bg-input)',
        nav: 'var(--bg-nav)',
        accent: 'var(--accent-primary)',
        text: 'var(--text-primary)',
      },
      dark: {
        base: 'var(--bg-base)',
        surface: 'var(--bg-input)',
        accent: 'var(--accent-primary)',
        text: 'var(--text-primary)',
      },
    },
  };

  // 浅色声明了 nav:导航条如实反映侧栏面色(换肤后面积最大的变化)
  expect(resolveThumbPalette(withNav, ThemeEnum.Light).nav).toBe(
    'var(--bg-nav)',
  );
  // 深色未声明:退回内容块色,导航条仍然可见
  expect(resolveThumbPalette(withNav, ThemeEnum.Dark).nav).toBe(
    'var(--bg-input)',
  );
  // 不声明 palette 的皮肤同样有兜底
  expect(
    resolveThumbPalette({ ...withNav, palette: undefined }, ThemeEnum.Light)
      .nav,
  ).toBe('var(--bg-card)');
});
  it('未声明 palette 的皮肤缩略图用中性底,不回退成品牌色', () => {
    const legacy: SkinDefinition = {
      id: 'legacy',
      name: 'Legacy',
      // preview 是 [浅色主色, 深色主色]
      preview: ['var(--accent-primary)', 'var(--text-disabled)'],
    };

    const palette = resolveThumbPalette(legacy, ThemeEnum.Light);

    expect(palette.base).toBe('var(--bg-base)');
    expect(palette.surface).toBe('var(--bg-card)');
    expect(palette.text).toBe('var(--text-disabled)');
    // 品牌色只允许出现在强调块
    expect(palette.accent).toBe('var(--accent-primary)');
  });

  it('声明了 palette 时四色取自该皮肤色板', () => {
    const themed: SkinDefinition = {
      id: 'themed',
      name: 'Themed',
      preview: ['var(--bg-base)', 'var(--accent-primary)'],
      palette: {
        light: {
          base: 'var(--bg-base)',
          surface: 'var(--bg-card)',
          accent: 'var(--border-default)',
          text: 'var(--text-disabled)',
        },
        dark: {
          base: 'var(--bg-card)',
          surface: 'var(--border-default)',
          accent: 'var(--text-disabled)',
          text: 'var(--bg-base)',
        },
      },
    };

    expect(resolveThumbPalette(themed, ThemeEnum.Light).surface).toBe(
      'var(--bg-card)',
    );
    expect(resolveThumbPalette(themed, ThemeEnum.Dark).base).toBe(
      'var(--bg-card)',
    );
  });
});
