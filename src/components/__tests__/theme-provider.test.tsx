import { ThemeEnum } from '@/constants/common';
import { emitHostEvent } from '@/plugins/host-global';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ThemeProvider, useSkin, useTheme } from '../theme-provider';

jest.mock('@/plugins/host-global', () => ({
  emitHostEvent: jest.fn(),
}));

function Probe() {
  const { skin, setSkin, previewSkin } = useSkin();
  const { theme, setTheme } = useTheme();

  return (
    <div>
      <span data-testid="skin">{skin}</span>
      <span data-testid="theme">{theme}</span>
      <button onClick={() => setSkin('ocean')}>to-ocean</button>
      <button onClick={() => setSkin('not-a-skin')}>to-invalid</button>
      <button onClick={() => setTheme(ThemeEnum.Light)}>to-light</button>
      <button onClick={() => previewSkin('graphite')}>preview-graphite</button>
      <button onClick={() => previewSkin('default')}>preview-default</button>
      <button onClick={() => previewSkin('not-a-skin')}>
        preview-invalid
      </button>
      <button onClick={() => previewSkin(null)}>preview-end</button>
    </div>
  );
}

const renderWithProvider = (storageKey = 'test-theme') =>
  render(
    <ThemeProvider defaultTheme={ThemeEnum.Dark} storageKey={storageKey}>
      <Probe />
    </ThemeProvider>,
  );

describe('ThemeProvider 皮肤机制', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-skin');
  });

  it('默认皮肤不落 data-skin,明暗与皮肤分别写入各自的 key', () => {
    renderWithProvider();

    expect(document.documentElement.hasAttribute('data-skin')).toBe(false);
    expect(document.documentElement.classList.contains(ThemeEnum.Dark)).toBe(
      true,
    );
    expect(localStorage.getItem('test-theme')).toBe(ThemeEnum.Dark);
    expect(localStorage.getItem('test-theme-skin')).toBe('default');
  });

  it('切换皮肤只改 data-skin 与皮肤 key,不改写明暗 key', () => {
    renderWithProvider();

    fireEvent.click(screen.getByText('to-ocean'));

    expect(screen.getByTestId('skin').textContent).toBe('ocean');
    expect(document.documentElement.getAttribute('data-skin')).toBe('ocean');
    expect(localStorage.getItem('test-theme-skin')).toBe('ocean');
    expect(localStorage.getItem('test-theme')).toBe(ThemeEnum.Dark);
  });

  it('非法皮肤 id 被忽略,保持当前皮肤', () => {
    renderWithProvider();

    fireEvent.click(screen.getByText('to-invalid'));

    expect(screen.getByTestId('skin').textContent).toBe('default');
    expect(document.documentElement.hasAttribute('data-skin')).toBe(false);
  });

  it('按 storageKey 前缀读取已保存的皮肤与明暗,互不覆盖', () => {
    localStorage.setItem('prod-theme', ThemeEnum.Light);
    localStorage.setItem('prod-theme-skin', 'graphite');

    renderWithProvider('prod-theme');

    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);
    expect(screen.getByTestId('skin').textContent).toBe('graphite');
    expect(document.documentElement.classList.contains(ThemeEnum.Light)).toBe(
      true,
    );
    expect(document.documentElement.getAttribute('data-skin')).toBe('graphite');
  });
});

describe('ThemeProvider 悬停预览', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-skin');
  });

  it('预览只改 data-skin,不动已提交皮肤与 storage', async () => {
    renderWithProvider();
    fireEvent.click(screen.getByText('to-ocean'));

    fireEvent.click(screen.getByText('preview-graphite'));

    // 预览走 rAF 合并,断言需等一帧
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe(
        'graphite',
      ),
    );
    expect(screen.getByTestId('skin').textContent).toBe('ocean');
    expect(localStorage.getItem('test-theme-skin')).toBe('ocean');
  });

  it('预览结束回到已提交皮肤', async () => {
    renderWithProvider();
    fireEvent.click(screen.getByText('to-ocean'));
    fireEvent.click(screen.getByText('preview-graphite'));

    fireEvent.click(screen.getByText('preview-end'));

    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe('ocean'),
    );
  });

  it('预览默认皮肤时移除 data-skin 属性', async () => {
    renderWithProvider();
    fireEvent.click(screen.getByText('preview-graphite'));

    fireEvent.click(screen.getByText('preview-default'));

    await waitFor(() =>
      expect(document.documentElement.hasAttribute('data-skin')).toBe(false),
    );
  });

  it('非法皮肤 id 的预览被忽略', async () => {
    renderWithProvider();
    fireEvent.click(screen.getByText('to-ocean'));

    fireEvent.click(screen.getByText('preview-invalid'));

    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe('ocean'),
    );
  });

  it('预览不发 themechange 事件,只在真正切换时通知插件', async () => {
    const emitHostEventMock = emitHostEvent as jest.MockedFunction<
      typeof emitHostEvent
    >;
    emitHostEventMock.mockClear();

    renderWithProvider();
    expect(emitHostEventMock).toHaveBeenLastCalledWith('themechange', {
      theme: ThemeEnum.Dark,
      skin: 'default',
    });

    fireEvent.click(screen.getByText('to-ocean'));
    expect(emitHostEventMock).toHaveBeenLastCalledWith('themechange', {
      theme: ThemeEnum.Dark,
      skin: 'ocean',
    });

    emitHostEventMock.mockClear();
    fireEvent.click(screen.getByText('preview-graphite'));
    fireEvent.click(screen.getByText('preview-end'));
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe('ocean'),
    );
    expect(emitHostEventMock).not.toHaveBeenCalled();
  });
});
