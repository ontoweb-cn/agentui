import { ThemeEnum } from '@/constants/common';
import { emitHostEvent } from '@/plugins/host-global';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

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

describe('ThemeProvider 本地存储不可用', () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage');
  const root = document.documentElement;

  /** 替换 window.localStorage:传 getter 时定义为会抛错的访问器,否则定义为固定值 */
  const installStorage = (value: unknown, get?: () => unknown) =>
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      ...(get ? { get } : { value }),
    });

  beforeEach(() => {
    root.className = '';
    root.removeAttribute('data-skin');
  });

  afterEach(() => {
    if (descriptor) {
      Object.defineProperty(window, 'localStorage', descriptor);
    } else {
      delete (window as { localStorage?: unknown }).localStorage;
    }
  });

  it('访问 localStorage 抛错(站点存储被禁)时照常启动,回落默认外观', () => {
    installStorage(undefined, () => {
      throw new DOMException(
        'Access is denied for this document',
        'SecurityError',
      );
    });

    expect(() => renderWithProvider()).not.toThrow();
    expect(root.classList.contains(ThemeEnum.Dark)).toBe(true);
    expect(root.hasAttribute('data-skin')).toBe(false);
    expect(screen.getByTestId('skin').textContent).toBe('default');
  });

  it('存储抛错时切换仍然生效,只是不被记住', () => {
    installStorage(undefined, () => {
      throw new DOMException(
        'Access is denied for this document',
        'SecurityError',
      );
    });
    renderWithProvider();

    expect(() => fireEvent.click(screen.getByText('to-ocean'))).not.toThrow();

    expect(root.getAttribute('data-skin')).toBe('ocean');
    expect(screen.getByTestId('skin').textContent).toBe('ocean');
  });

  it('localStorage 为 null 时同样照常启动', () => {
    installStorage(null);

    expect(() => renderWithProvider()).not.toThrow();

    expect(root.classList.contains(ThemeEnum.Dark)).toBe(true);
  });

  it('写入抛错(存储已满)时不影响切换', () => {
    const memory = new Map<string, string>();
    installStorage({
      getItem: (key: string) => memory.get(key) ?? null,
      setItem: () => {
        throw new DOMException('QuotaExceededError');
      },
    });
    renderWithProvider();

    expect(() => fireEvent.click(screen.getByText('to-ocean'))).not.toThrow();

    expect(root.getAttribute('data-skin')).toBe('ocean');
  });
});

describe('ThemeProvider 多标签页同步', () => {
  const root = document.documentElement;

  /** 模拟别的标签页写入后,浏览器派发给本页的 storage 事件 */
  const fireStorage = (key: string, newValue: string | null) =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    });

  beforeEach(() => {
    localStorage.clear();
    root.className = '';
    root.removeAttribute('data-skin');
  });

  it('别的标签页切换明暗与皮肤后,本页无需刷新即跟随', () => {
    renderWithProvider();

    fireStorage('test-theme', ThemeEnum.Light);
    fireStorage('test-theme-skin', 'graphite');

    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);
    expect(screen.getByTestId('skin').textContent).toBe('graphite');
    expect(root.classList.contains(ThemeEnum.Light)).toBe(true);
    expect(root.getAttribute('data-skin')).toBe('graphite');
  });

  it('跟随后同样通知运行时插件', () => {
    const emitHostEventMock = emitHostEvent as jest.MockedFunction<
      typeof emitHostEvent
    >;
    renderWithProvider();
    emitHostEventMock.mockClear();

    fireStorage('test-theme-skin', 'ocean');

    expect(emitHostEventMock).toHaveBeenLastCalledWith('themechange', {
      theme: ThemeEnum.Dark,
      skin: 'ocean',
    });
  });

  it('记忆被清空或写入非法值时保持现状,不强制跳回默认', () => {
    localStorage.setItem('test-theme', ThemeEnum.Light);
    localStorage.setItem('test-theme-skin', 'ocean');
    renderWithProvider();

    // key 为 null 对应另一个标签页执行了 clear()
    fireStorage('test-theme', null);
    fireStorage('test-theme-skin', null);
    fireStorage('test-theme', 'purple');
    fireStorage('test-theme-skin', 'not-a-skin');

    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Light);
    expect(screen.getByTestId('skin').textContent).toBe('ocean');
    expect(root.getAttribute('data-skin')).toBe('ocean');
  });

  it('其它存储键的变化不触发跟随', () => {
    const emitHostEventMock = emitHostEvent as jest.MockedFunction<
      typeof emitHostEvent
    >;
    renderWithProvider();
    emitHostEventMock.mockClear();

    fireStorage('some-other-key', 'light');

    expect(screen.getByTestId('theme').textContent).toBe(ThemeEnum.Dark);
    expect(emitHostEventMock).not.toHaveBeenCalled();
  });

  it('卸载后不再监听 storage', () => {
    const { unmount } = renderWithProvider();
    unmount();

    fireStorage('test-theme-skin', 'ocean');

    expect(root.hasAttribute('data-skin')).toBe(false);
  });
});

describe('ThemeProvider 换肤过渡', () => {
  const root = document.documentElement;
  const TRANSITION_CLASS = 'theme-transition';

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    root.className = '';
    root.removeAttribute('data-skin');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('挂载时不加过渡类;之后的切换先加类,约 300ms 后移除', () => {
    renderWithProvider();
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);

    // 挂载稳定后才进入"可过渡"状态:首屏外观已由启动脚本写好,这里只是对齐
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);

    fireEvent.click(screen.getByText('to-ocean'));

    expect(root.getAttribute('data-skin')).toBe('ocean');
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(true);

    // 过渡是 240ms,类要等过渡结束后再撤:提前撤掉颜色会直接跳到终值
    act(() => {
      jest.advanceTimersByTime(299);
    });
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(true);

    act(() => {
      jest.advanceTimersByTime(2);
    });
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);
  });

  it('切换明暗同样带过渡', () => {
    renderWithProvider();
    act(() => {
      jest.advanceTimersByTime(1);
    });

    fireEvent.click(screen.getByText('to-light'));

    expect(root.classList.contains(ThemeEnum.Light)).toBe(true);
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(true);
  });

  it('连续切换时过渡窗口顺延,不会提前撤掉', () => {
    renderWithProvider();
    act(() => {
      jest.advanceTimersByTime(1);
    });

    fireEvent.click(screen.getByText('to-ocean'));
    act(() => {
      jest.advanceTimersByTime(200);
    });
    fireEvent.click(screen.getByText('to-light'));
    act(() => {
      jest.advanceTimersByTime(150);
    });

    // 距第一次切换已 350ms,但距第二次只有 150ms:过渡类仍在
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(true);

    act(() => {
      jest.advanceTimersByTime(151);
    });
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);
  });

  it('悬停预览也带过渡,移出还原时同样', () => {
    renderWithProvider();
    act(() => {
      jest.advanceTimersByTime(1);
    });

    fireEvent.click(screen.getByText('preview-graphite'));
    // 预览的 DOM 写入合并在下一帧
    act(() => {
      jest.advanceTimersByTime(20);
    });
    expect(root.getAttribute('data-skin')).toBe('graphite');
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(true);

    act(() => {
      jest.advanceTimersByTime(400);
    });
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);
  });

  it('卸载时清掉过渡类与定时器', () => {
    const { unmount } = renderWithProvider();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    fireEvent.click(screen.getByText('to-ocean'));
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(true);

    unmount();

    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);
    // 卸载后定时器不应再碰根节点
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(root.classList.contains(TRANSITION_CLASS)).toBe(false);
  });
});

describe('ThemeProvider Context 稳定性', () => {
  it('ThemeProvider 因父组件重渲染而重渲染时,useTheme 返回同一个对象', () => {
    const seen: unknown[] = [];

    function Consumer() {
      const value = useTheme();
      seen.push(value);
      return <span data-testid="consumer">{value.skin}</span>;
    }

    function Wrapper() {
      const [, setTick] = useState(0);
      return (
        <>
          <button onClick={() => setTick((n) => n + 1)}>tick</button>
          <ThemeProvider defaultTheme={ThemeEnum.Dark} storageKey="test-theme">
            <Consumer />
          </ThemeProvider>
        </>
      );
    }

    localStorage.clear();
    render(<Wrapper />);
    // 首次渲染;父组件重渲染 3 次而外观没变
    fireEvent.click(screen.getByText('tick'));
    fireEvent.click(screen.getByText('tick'));
    fireEvent.click(screen.getByText('tick'));

    expect(seen.length).toBeGreaterThan(1);
    const distinct = new Set(seen);
    expect(distinct.size).toBe(1);
  });
});
