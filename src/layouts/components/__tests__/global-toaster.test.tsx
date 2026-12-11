// GlobalToaster：应用壳的全局提示。锁「顶栏为紧凑形态时提示让开顶栏、桌面上保持原样」——
// 上边距是 Toaster 的现成属性（offset / mobileOffset），这里只看它传没传对，不测提示的动画。

import { act, render, waitFor } from '@testing-library/react';
import { toast } from 'sonner';

import { TOPBAR_COMPACT_QUERY } from '@/components/hooks/use-mobile';

import { GlobalToaster } from '../global-toaster';

const mockMediaQuery = {
  compact: false,
  queries: [] as string[],
};
jest.mock('@/components/hooks/use-media-query', () => ({
  useMediaQuery: (query: string) => {
    mockMediaQuery.queries.push(query);
    return mockMediaQuery.compact;
  },
}));

/** 取提示容器；没渲染直接报错，省去逐处判空 */
const getToaster = () => {
  const el = document.querySelector<HTMLElement>('[data-sonner-toaster]');
  if (!el) throw new Error('提示容器未渲染');
  return el;
};

/** sonner 渲染时要读系统配色（theme=system）；jsdom 没有 matchMedia，补一个最小桩 */
const installMatchMedia = () => {
  (window as unknown as { matchMedia: unknown }).matchMedia = jest.fn(
    () =>
      ({
        matches: false,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      }) as unknown as MediaQueryList,
  );
};

/** sonner 把边距写在容器上：桌面用 --offset-*，手机（600px 及以下）用 --mobile-offset-* */
const topOffsets = () => {
  const { style } = getToaster();
  return {
    desktop: style.getPropertyValue('--offset-top'),
    mobile: style.getPropertyValue('--mobile-offset-top'),
  };
};

/**
 * sonner 在没有提示时什么都不渲染，而且把「加入提示」放到下一个宏任务里做：
 * 先挂容器、塞一条提示，等容器真的出现再断言。
 */
const renderWithToast = async () => {
  render(<GlobalToaster />);
  toast('接口请求失败');
  await waitFor(getToaster);
};

describe('GlobalToaster', () => {
  beforeEach(() => {
    mockMediaQuery.compact = false;
    mockMediaQuery.queries = [];
    installMatchMedia();
  });

  afterEach(() => {
    // 清掉这条提示，下一个用例从空列表开始（此时容器还挂着，更新要包在 act 里）
    act(() => {
      toast.dismiss();
    });
    delete (window as unknown as { matchMedia?: unknown }).matchMedia;
  });

  it('顶栏为紧凑形态时，上边距取「顶栏下沿 + 8px」', async () => {
    mockMediaQuery.compact = true;

    await renderWithToast();

    expect(mockMediaQuery.queries).toContain(TOPBAR_COMPACT_QUERY);
    expect(topOffsets()).toEqual({
      desktop: 'calc(var(--app-topbar-bottom, 24px) + 8px)',
      mobile: 'calc(var(--app-topbar-bottom, 8px) + 8px)',
    });
  });

  it('桌面上保持默认边距，不读顶栏变量', async () => {
    await renderWithToast();

    expect(topOffsets()).toEqual({ desktop: '32px', mobile: '16px' });
  });

  it('位置固定在顶部居中：全站提示统一口径（U1，ui-audit 2026-12-11）', async () => {
    await renderWithToast();

    expect(getToaster()).toHaveAttribute('data-y-position', 'top');
    expect(getToaster()).toHaveAttribute('data-x-position', 'center');
  });
});
