import { ThemeEnum } from '@/constants/common';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';

import { ThemeProvider, useSkin } from '@/components/theme-provider';
import {
  DEFAULT_SKIN_ID,
  getSkin,
  resolveDefaultSkin,
  SKINS,
  TGC_SKIN_ID,
} from '../index';

jest.mock('@/plugins/host-global', () => ({
  emitHostEvent: jest.fn(),
}));

function SkinProbe() {
  const { skin, setSkin, previewSkin } = useSkin();
  return (
    <div>
      <span data-testid="skin">{skin}</span>
      <button onClick={() => setSkin(TGC_SKIN_ID)}>to-tgc</button>
      <button onClick={() => setSkin('not-a-skin')}>to-invalid</button>
      <button onClick={() => previewSkin('ocean')}>preview-ocean</button>
      <button onClick={() => previewSkin(null)}>preview-end</button>
    </div>
  );
}

const renderWithProvider = (props: {
  defaultSkin?: string;
  storageKey?: string;
}) =>
  render(
    <ThemeProvider
      defaultTheme={ThemeEnum.Dark}
      defaultSkin={props.defaultSkin}
      storageKey={props.storageKey ?? 'tgc-skin-test'}
    >
      <SkinProbe />
    </ThemeProvider>,
  );

describe('tgc 皮肤 · 注册与默认值解析', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-skin');
  });

  it('manifest 注册了 tgc,且缩略图色板与设计包取值一致', () => {
    const skin = getSkin(TGC_SKIN_ID);
    expect(skin).toBeDefined();
    expect(skin?.name).toBe('TGC');
    // paper / surface / paper-2 / brand / text
    expect(skin?.palette?.light).toEqual({
      base: '#faf9f6',
      surface: '#ffffff',
      nav: '#f2f0ea',
      accent: '#00773d',
      text: '#1a2e22',
    });
    expect(skin?.palette?.dark).toEqual({
      base: '#0c1f15',
      surface: '#12291c',
      nav: '#12291c',
      accent: '#3cdb8a',
      text: '#e6f0ea',
    });
  });

  it('入口色点取各明暗的强调色(浅色下用底色会看不见)', () => {
    const skin = getSkin(TGC_SKIN_ID);

    expect(skin?.preview).toEqual(['#00773d', '#3cdb8a']);
    SKINS.forEach((item) => {
      expect(item.preview[0]).toBe(item.palette?.light.accent);
      expect(item.preview[1]).toBe(item.palette?.dark.accent);
    });
  });

  it('品牌实例解析为 tgc,非品牌实例保持内置默认', () => {
    expect(resolveDefaultSkin(true)).toBe(TGC_SKIN_ID);
    expect(resolveDefaultSkin(false)).toBe(DEFAULT_SKIN_ID);
  });

  it('默认皮肤清单未被改写(避免影响非品牌部署)', () => {
    expect(DEFAULT_SKIN_ID).toBe('default');
    expect(SKINS.map((item) => item.id)).toEqual([
      'default',
      'ocean',
      'graphite',
      'tgc',
    ]);
  });
});

describe('tgc 皮肤 · 运行时行为', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-skin');
  });

  it('品牌实例无历史选择时默认 tgc,并写入皮肤 key', () => {
    renderWithProvider({ defaultSkin: TGC_SKIN_ID });

    expect(document.documentElement.getAttribute('data-skin')).toBe('tgc');
    expect(localStorage.getItem('tgc-skin-test-skin')).toBe('tgc');
  });

  it('非品牌实例不落 data-skin 属性', () => {
    renderWithProvider({ defaultSkin: DEFAULT_SKIN_ID });

    expect(document.documentElement.hasAttribute('data-skin')).toBe(false);
    expect(localStorage.getItem('tgc-skin-test-skin')).toBe('default');
  });

  it('历史选择优先于品牌默认值', () => {
    localStorage.setItem('tgc-skin-test-skin', 'graphite');

    renderWithProvider({ defaultSkin: TGC_SKIN_ID });

    expect(screen.getByTestId('skin').textContent).toBe('graphite');
    expect(document.documentElement.getAttribute('data-skin')).toBe('graphite');
  });

  it('切换到 tgc 后写入 data-skin 与 storage', () => {
    renderWithProvider({ defaultSkin: DEFAULT_SKIN_ID });

    fireEvent.click(screen.getByText('to-tgc'));

    expect(document.documentElement.getAttribute('data-skin')).toBe('tgc');
    expect(localStorage.getItem('tgc-skin-test-skin')).toBe('tgc');
  });

  it('深色模式下皮肤与 dark 类共存', () => {
    renderWithProvider({ defaultSkin: TGC_SKIN_ID });

    expect(document.documentElement.classList.contains(ThemeEnum.Dark)).toBe(
      true,
    );
    expect(document.documentElement.getAttribute('data-skin')).toBe('tgc');
  });

  it('悬停预览不污染已提交的 tgc 皮肤', async () => {
    renderWithProvider({ defaultSkin: TGC_SKIN_ID });

    fireEvent.click(screen.getByText('preview-ocean'));
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe('ocean'),
    );
    expect(localStorage.getItem('tgc-skin-test-skin')).toBe('tgc');

    fireEvent.click(screen.getByText('preview-end'));
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe('tgc'),
    );
  });

  it('非法皮肤 id 被忽略,仍保持 tgc', () => {
    renderWithProvider({ defaultSkin: TGC_SKIN_ID });

    act(() => {
      fireEvent.click(screen.getByText('to-invalid'));
    });

    expect(screen.getByTestId('skin').textContent).toBe('tgc');
    expect(document.documentElement.getAttribute('data-skin')).toBe('tgc');
  });
});
