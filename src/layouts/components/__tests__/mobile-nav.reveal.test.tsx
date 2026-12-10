import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { NavTabStrip } from '../mobile-nav';

// jsdom 没有布局:给页签条一套可控的几何,验证「什么时候滚、什么时候不滚」

const icon = <span />;
const ENTRIES = ['/a', '/b', '/c', '/d', '/e'].map((key) => ({
  key,
  label: key,
  icon,
}));
const TAB_WIDTH = 100;
const geometry = { stripWidth: 390, activeKey: '/a' };

/** 页签条宽 stripWidth,页签依次排开;位置随 scrollLeft 移动,scrollLeft 可读可写 */
function mockGeometry() {
  Object.defineProperty(HTMLElement.prototype, 'scrollLeft', {
    configurable: true,
    get(this: HTMLElement & { scrolled?: number }) {
      return this.scrolled ?? 0;
    },
    set(this: HTMLElement & { scrolled?: number }, value: number) {
      this.scrolled = Math.max(0, value);
    },
  });
  jest
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      const isStrip = this.tagName === 'NAV';
      const strip = isStrip ? this : this.closest('nav');
      const scrolled = strip ? strip.scrollLeft : 0;
      const index = ENTRIES.findIndex(
        (entry) => entry.key === geometry.activeKey,
      );
      const left = isStrip ? 0 : index * TAB_WIDTH - scrolled;
      const width = isStrip ? geometry.stripWidth : TAB_WIDTH;
      return {
        left,
        right: left + width,
        width,
        top: 0,
        bottom: 40,
        height: 40,
        x: left,
        y: 0,
        toJSON: () => ({}),
      } as DOMRect;
    });
}

const tree = (entries: typeof ENTRIES, activeKey: string) => (
  <MemoryRouter>
    <NavTabStrip entries={entries} activeKey={activeKey} />
  </MemoryRouter>
);

describe('NavTabStrip 当前页签的滚动', () => {
  const originalRect = HTMLElement.prototype.getBoundingClientRect;
  const originalObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    geometry.activeKey = '/a';
    geometry.stripWidth = 390;
    mockGeometry();
  });

  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = originalRect;
    jest.restoreAllMocks();
    delete (HTMLElement.prototype as { scrollLeft?: unknown }).scrollLeft;
    globalThis.ResizeObserver = originalObserver;
  });

  it('进入页面时:当前页签在视野外,自动滚入', () => {
    geometry.activeKey = '/e';
    render(tree(ENTRIES, '/e'));

    expect(screen.getByRole('navigation').scrollLeft).toBeGreaterThan(0);
  });

  it('切换页签时:滚到新的当前页签', () => {
    const view = render(tree(ENTRIES, '/a'));
    const strip = screen.getByRole('navigation');
    expect(strip.scrollLeft).toBe(0);

    geometry.activeKey = '/e';
    view.rerender(tree(ENTRIES, '/e'));

    expect(strip.scrollLeft).toBeGreaterThan(0);
  });

  it('用户手动滑动后:父组件重渲染(调用方每次渲染都新建菜单数组)不会把页签条拉回', () => {
    const view = render(tree(ENTRIES, '/a'));
    const strip = screen.getByRole('navigation');
    // 当前页签是第一个;用户向右滑动去看后面的页签,当前页签被滑出视野左侧
    strip.scrollLeft = 208;

    view.rerender(tree([...ENTRIES], '/a'));

    expect(strip.scrollLeft).toBe(208);
  });

  it('页签分批挂出(能力开关异步到达)后:补挂的当前页签滚入视野', () => {
    // 现实里页签受 feature / 能力门控:先挂出未门控的项,开关返回后才补齐
    geometry.activeKey = '/e';
    const view = render(tree(ENTRIES.slice(0, 2), '/e'));
    const strip = screen.getByRole('navigation');
    expect(strip.scrollLeft).toBe(0);

    view.rerender(tree(ENTRIES, '/e'));

    expect(strip.scrollLeft).toBeGreaterThan(0);
  });

  it('尺寸变化时(旋转、切换语言):重新把当前页签滚入视野', () => {
    let resized: (() => void) | undefined;
    globalThis.ResizeObserver = class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    geometry.activeKey = '/e';
    render(tree(ENTRIES, '/e'));
    const strip = screen.getByRole('navigation');
    const before = strip.scrollLeft;

    // 页签条变窄,当前页签又落到了视野外
    geometry.stripWidth = 200;
    act(() => resized?.());

    expect(strip.scrollLeft).toBeGreaterThan(before);
  });
});
