import { act, renderHook } from '@testing-library/react';

import { useIsMobile } from '../use-mobile';

type MediaListener = (event: { matches: boolean }) => void;

/** jsdom 不实现 matchMedia:最小实现 + 可触发的 change 入口 */
function installMatchMedia(initialMatches: boolean) {
  const listeners = new Set<MediaListener>();
  const mql = {
    matches: initialMatches,
    media: '(max-width: 767px)',
    addEventListener: (_type: 'change', listener: MediaListener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: 'change', listener: MediaListener) => {
      listeners.delete(listener);
    },
  };

  (window as unknown as { matchMedia: unknown }).matchMedia = jest.fn(
    () => mql,
  );

  return {
    setMatches(next: boolean) {
      mql.matches = next;
      listeners.forEach((listener) => listener({ matches: next }));
    },
  };
}

describe('useIsMobile', () => {
  afterEach(() => {
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  });

  it('首帧即按 matchMedia 求值,窄屏不会先渲染桌面载体', () => {
    installMatchMedia(true);

    const { result } = renderHook(() => useIsMobile());

    // 首帧(尚未跑 effect)就必须是 true:真值为 false 时会闪一帧桌面浮层
    expect(result.current).toBe(true);
  });

  it('桌面视口首帧为 false', () => {
    installMatchMedia(false);

    const { result } = renderHook(() => useIsMobile());

    expect(result.current).toBe(false);
  });

  it('媒体查询变化后实时跟随', () => {
    const media = installMatchMedia(false);
    const { result } = renderHook(() => useIsMobile());

    act(() => media.setMatches(true));
    expect(result.current).toBe(true);

    act(() => media.setMatches(false));
    expect(result.current).toBe(false);
  });

  it('环境无 matchMedia 时回落为桌面', () => {
    const { result } = renderHook(() => useIsMobile());

    expect(result.current).toBe(false);
  });
});
