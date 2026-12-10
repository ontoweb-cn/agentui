// usePublishTopbarBottom：顶栏把自己的下沿发布成全局 CSS 变量，全局提示据此排到顶栏下方。
// 这里锁三件事——挂载时发布、顶栏「自己变高」与「整体下移」两种变化都跟得上、卸载时清干净。
// jsdom 没有 ResizeObserver，两个观察器都换成能手动触发的桩，才断言得到「谁被通知、谁被断开」。

import { renderHook } from '@testing-library/react';
import { createRef } from 'react';

import {
  TOPBAR_BOTTOM_VAR,
  usePublishTopbarBottom,
} from '../use-publish-topbar-bottom';

type Callback = () => void;

class ObserverStub {
  static resize: ObserverStub[] = [];
  static mutation: ObserverStub[] = [];

  fire = jest.fn();
  observe = jest.fn();
  disconnect = jest.fn();

  constructor(registry: ObserverStub[], callback: Callback) {
    registry.push(this);
    this.fire.mockImplementation(callback);
  }
}

const globals = globalThis as unknown as Record<string, unknown>;
const originalObservers = {
  ResizeObserver: globals.ResizeObserver,
  MutationObserver: globals.MutationObserver,
};

/** 装上两个观察器的桩；传 false 表示环境里没有这个观察器（老浏览器） */
const installObservers = (withResize = true, withMutation = true) => {
  ObserverStub.resize = [];
  ObserverStub.mutation = [];
  globals.ResizeObserver = withResize
    ? function (this: unknown, callback: Callback) {
        return new ObserverStub(ObserverStub.resize, callback);
      }
    : undefined;
  globals.MutationObserver = withMutation
    ? function (this: unknown, callback: Callback) {
        return new ObserverStub(ObserverStub.mutation, callback);
      }
    : undefined;
};

/** 挂一个 #root 宿主，把顶栏放进去，并让它的下沿量出来是 bottom（jsdom 默认量到的全是 0） */
const mountHeader = (bottom: number, withHost = true) => {
  const header = document.createElement('header');
  const host = document.createElement('div');
  host.id = 'root';
  host.appendChild(header);
  if (withHost) document.body.appendChild(host);
  else document.body.appendChild(header);
  let current = bottom;
  header.getBoundingClientRect = () => ({ bottom: current }) as DOMRect;
  return {
    host,
    header,
    moveTo: (next: number) => {
      current = next;
    },
  };
};

const readVar = () =>
  document.documentElement.style.getPropertyValue(TOPBAR_BOTTOM_VAR);

describe('usePublishTopbarBottom', () => {
  beforeEach(() => {
    installObservers();
    document.documentElement.style.removeProperty(TOPBAR_BOTTOM_VAR);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  afterAll(() => {
    globals.ResizeObserver = originalObservers.ResizeObserver;
    globals.MutationObserver = originalObservers.MutationObserver;
  });

  it('挂载时把顶栏下沿发布成全局变量，并开始观察顶栏', () => {
    const { header } = mountHeader(68);
    const ref = createRef<HTMLElement>();
    ref.current = header;

    renderHook(() => usePublishTopbarBottom(ref));

    expect(readVar()).toBe('68px');
    expect(ObserverStub.resize).toHaveLength(1);
    expect(ObserverStub.resize[0].observe).toHaveBeenCalledWith(header);
  });

  it('顶栏自己变高（刘海安全区、换行）时重新发布', () => {
    const mounted = mountHeader(68);
    const ref = createRef<HTMLElement>();
    ref.current = mounted.header;
    renderHook(() => usePublishTopbarBottom(ref));
    expect(readVar()).toBe('68px');

    mounted.moveTo(84);
    ObserverStub.resize[0].fire();

    expect(readVar()).toBe('84px');
  });

  it('顶栏上方出现离线横幅（自身尺寸不变、整体下移）时也重新发布', () => {
    const mounted = mountHeader(68);
    const ref = createRef<HTMLElement>();
    ref.current = mounted.header;
    renderHook(() => usePublishTopbarBottom(ref));

    // 只盯应用根节点的直接子元素有没有增减
    expect(ObserverStub.mutation).toHaveLength(1);
    expect(ObserverStub.mutation[0].observe).toHaveBeenCalledWith(
      mounted.host,
      { childList: true },
    );

    mounted.host.prepend(document.createElement('div'));
    mounted.moveTo(96);
    ObserverStub.mutation[0].fire();

    expect(readVar()).toBe('96px');
  });

  it('卸载时移除变量并断开两个观察器', () => {
    const { header } = mountHeader(68);
    const ref = createRef<HTMLElement>();
    ref.current = header;
    const { unmount } = renderHook(() => usePublishTopbarBottom(ref));
    expect(readVar()).toBe('68px');

    unmount();

    expect(readVar()).toBe('');
    expect(ObserverStub.resize[0].disconnect).toHaveBeenCalled();
    expect(ObserverStub.mutation[0].disconnect).toHaveBeenCalled();
  });

  it('没有顶栏（ref 为空）时不发布，也不建观察器', () => {
    const ref = createRef<HTMLElement>();

    renderHook(() => usePublishTopbarBottom(ref));

    expect(readVar()).toBe('');
    expect(ObserverStub.resize).toHaveLength(0);
    expect(ObserverStub.mutation).toHaveLength(0);
  });

  it('顶栏不在 #root 里时只观察自身尺寸，不订阅根节点', () => {
    const { header } = mountHeader(68, false);
    const ref = createRef<HTMLElement>();
    ref.current = header;

    renderHook(() => usePublishTopbarBottom(ref));

    expect(readVar()).toBe('68px');
    expect(ObserverStub.mutation[0].observe).not.toHaveBeenCalled();
  });

  it('环境里没有这两个观察器时只发布一次，卸载不报错', () => {
    installObservers(false, false);
    const { header } = mountHeader(68);
    const ref = createRef<HTMLElement>();
    ref.current = header;

    const { unmount } = renderHook(() => usePublishTopbarBottom(ref));

    expect(readVar()).toBe('68px');
    expect(() => unmount()).not.toThrow();
    expect(readVar()).toBe('');
  });

  it('顶栏已从文档移除时不再发布（那时量到的全是 0）', () => {
    const mounted = mountHeader(68);
    const ref = createRef<HTMLElement>();
    ref.current = mounted.header;
    renderHook(() => usePublishTopbarBottom(ref));

    mounted.header.remove();
    mounted.moveTo(0);
    ObserverStub.resize[0].fire();

    expect(readVar()).toBe('68px');
  });
});
