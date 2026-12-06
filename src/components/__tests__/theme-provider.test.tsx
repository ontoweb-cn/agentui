import { ThemeEnum } from '@/constants/common';
import { emitHostEvent } from '@/plugins/host-global';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ThemeProvider, useSkin, useTheme } from '../theme-provider';

jest.mock('@/plugins/host-global', () => ({
  emitHostEvent: jest.fn(),
}));

function Probe() {
  const { skin, setSkin, previewSkin } = useSkin();
  const { theme, themePreference, setTheme } = useTheme();

  return (
    <div>
      <span data-testid="skin">{skin}</span>
      <span data-testid="theme">{theme}</span>
      <span data-testid="theme-preference">{themePreference}</span>
      <button onClick={() => setSkin('ocean')}>to-ocean</button>
      <button onClick={() => setSkin('not-a-skin')}>to-invalid</button>
      <button onClick={() => setTheme(ThemeEnum.Light)}>to-light</button>
      <button onClick={() => setTheme(ThemeEnum.System)}>to-system</button>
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

describe('ThemeProvider 跟随系统', () => {
  type MediaListener = (event: { matches: boolean }) => void;

  /** jsdom 不实现 matchMedia:手写最小实现,并提供触发 change 的入口 */
  function installSystemTheme(initialDark: boolean) {
    const listeners = new Set<MediaListener>();
    const media = {
      matches: initialDark,
      media: '(prefers-color-scheme: dark)',
      addEventListener: (_type: 'change', listener: MediaListener) => {
        listeners.add(listener);
      },
      removeEventListener: (_type: 'change', listener: MediaListener) => {
        listeners.delete(listener);
      },
    };

    (window as unknown as { matchMedia: unknown }).matchMedia = jest.fn(
      () => media,
    );

    return {
      listeners,
      setDark(next: boolean) {
        media.matches = next;
        listeners.forEach((listener) => listener({ matches: next }));
      },
    };
  }

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-skin');
  });

  afterEach(() => {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  });

  it('偏好选中 system 后按系统明暗解析,并随系统变化实时更新', () => {
    const system = installSystemTheme(true);
    renderWithProvider();

    fireEvent.click(screen.getByText('to-system'));

    expect(screen.getByTestId('theme-preference').textContent).toBe(
      ThemeEnum.System,
    );
    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Dark);
    expect(document.documentElement.classList.contains(ThemeEnum.Dark)).toBe(
      true,
    );

    act(() => system.setDark(false));

    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);
    expect(document.documentElement.classList.contains(ThemeEnum.Light)).toBe(
      true,
    );
  });

  it('storage 记录的是偏好(system),不是解析后的明暗', () => {
    installSystemTheme(true);
    renderWithProvider();

    fireEvent.click(screen.getByText('to-system'));

    expect(localStorage.getItem('test-theme')).toBe(ThemeEnum.System);
  });

  it('显式 light/dark 不受系统变化影响', () => {
    const system = installSystemTheme(true);
    renderWithProvider();

    fireEvent.click(screen.getByText('to-light'));
    act(() => system.setDark(true));

    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);
    expect(screen.getByTestId('theme-preference').textContent).toBe(
      ThemeEnum.Light,
    );
  });

  it('预览期间系统换色不打断预览,结束后再对齐最新系统明暗', async () => {
    const system = installSystemTheme(false);
    renderWithProvider();
    fireEvent.click(screen.getByText('to-system'));
    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);

    fireEvent.click(screen.getByText('preview-graphite'));
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe(
        'graphite',
      ),
    );

    act(() => system.setDark(true));

    // 预览中:明暗与预览皮肤都保持,不被系统换色打断
    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);
    expect(document.documentElement.classList.contains(ThemeEnum.Light)).toBe(
      true,
    );
    expect(document.documentElement.getAttribute('data-skin')).toBe('graphite');

    fireEvent.click(screen.getByText('preview-end'));

    // 退出预览:补上预览期间挂起的系统明暗
    await waitFor(() =>
      expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Dark),
    );
    expect(document.documentElement.getAttribute('data-skin')).toBeNull();
  });

  it('预览中直接提交皮肤后,跟随系统不会被永久挂起', async () => {
    const system = installSystemTheme(false);
    renderWithProvider();
    fireEvent.click(screen.getByText('to-system'));

    fireEvent.click(screen.getByText('preview-graphite'));
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe(
        'graphite',
      ),
    );

    fireEvent.click(screen.getByText('to-ocean'));
    act(() => system.setDark(true));

    await waitFor(() =>
      expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Dark),
    );
  });

  it('themechange 事件带解析后的实际明暗,而非 system 字面量', () => {
    installSystemTheme(true);
    const emitHostEventMock = emitHostEvent as jest.MockedFunction<
      typeof emitHostEvent
    >;

    renderWithProvider();
    fireEvent.click(screen.getByText('to-system'));

    expect(emitHostEventMock).toHaveBeenLastCalledWith('themechange', {
      theme: ThemeEnum.Dark,
      skin: 'default',
    });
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
