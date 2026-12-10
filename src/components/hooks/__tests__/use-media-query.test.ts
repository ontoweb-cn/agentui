import { act, renderHook } from '@testing-library/react';

import { useMediaQuery } from '../use-media-query';

type Listener = () => void;

const listeners = new Set<Listener>();
/** 当前的查询结果;测试里改它再派发 change,模拟视口变化 */
let matches = false;

/** 装一个可手动触发 change 的 matchMedia(matches 实时读取) */
const installMatchMedia = () => {
  listeners.clear();
  (window as unknown as { matchMedia: unknown }).matchMedia = jest
    .fn()
    .mockImplementation((query: string) => ({
      get matches() {
        return matches;
      },
      media: query,
      addEventListener: (_: string, listener: Listener) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: Listener) =>
        listeners.delete(listener),
    }));
};

describe('useMediaQuery', () => {
  afterEach(() => {
    // jsdom 默认没有 matchMedia:还原成"未提供",不留给后面的用例
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
    matches = false;
  });

  it('没有 matchMedia 的环境(jsdom/SSR)恒为 false,即按宽屏处理', () => {
    const { result } = renderHook(() => useMediaQuery('(max-width: 1023px)'));
    expect(result.current).toBe(false);
  });

  it('首帧同步返回查询结果,并在变化时更新', () => {
    matches = true;
    installMatchMedia();
    const { result, unmount } = renderHook(() =>
      useMediaQuery('(max-width: 1023px)'),
    );
    // 首帧即查询结果,没有先出 false 再变成 true 的一帧
    expect(result.current).toBe(true);
    expect(listeners.size).toBe(1);

    // 视口变宽:查询不再命中并派发 change
    matches = false;
    act(() => {
      listeners.forEach((listener) => listener());
    });
    expect(result.current).toBe(false);

    // 视口再次变窄
    matches = true;
    act(() => {
      listeners.forEach((listener) => listener());
    });
    expect(result.current).toBe(true);

    unmount();
    expect(listeners.size).toBe(0);
  });

  it('查询串变化时退订旧查询', () => {
    installMatchMedia();
    const { rerender, unmount } = renderHook(
      ({ query }: { query: string }) => useMediaQuery(query),
      { initialProps: { query: '(max-width: 1023px)' } },
    );
    expect(listeners.size).toBe(1);

    rerender({ query: '(max-width: 767px)' });
    expect(listeners.size).toBe(1);
    expect(window.matchMedia).toHaveBeenLastCalledWith('(max-width: 767px)');

    unmount();
    expect(listeners.size).toBe(0);
  });
});
