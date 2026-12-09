import { ThemeProvider } from '@/components/theme-provider';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';

import SkinMenu from '../skin-menu';

// 移动端判定由 use-mobile 提供:这里只切换返回值,避免依赖 jsdom 的 matchMedia
const mockMobileState = { value: false };

jest.mock('@/components/hooks/use-mobile', () => ({
  useIsMobile: () => mockMobileState.value,
}));

// radix popover/dialog 依赖 ResizeObserver,jsdom 未实现
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const renderMenu = () =>
  render(
    <ThemeProvider storageKey="test-skin-menu">
      <SkinMenu />
    </ThemeProvider>,
  );

describe('SkinMenu 桌面/移动端两种载体', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
    document.documentElement.removeAttribute('data-skin');
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver =
      ResizeObserverStub;
    mockMobileState.value = false;
  });

  it('桌面用 Popover:非模态浮层,出现两列皮肤网格', async () => {
    renderMenu();

    fireEvent.click(screen.getByRole('button', { name: /Default/ }));

    const grid = await screen.findByRole('radiogroup');
    expect(within(grid).getAllByRole('radio')).toHaveLength(4);
    // 新增皮肤必须出现在网格中,避免"注册了但菜单里看不到"
    expect(
      within(grid).getByRole('radio', { name: 'TGC' }),
    ).toBeInTheDocument();
    // 非模态:不锁滚动/不改 body 的 pointer-events(抽屉载体才会)
    expect(document.body.style.pointerEvents).not.toBe('none');
  });

  it('移动端用底部 Sheet:模态对话框,出现两列皮肤网格', async () => {
    mockMobileState.value = true;
    renderMenu();

    fireEvent.click(screen.getByRole('button', { name: /Default/ }));

    const dialog = await screen.findByRole('dialog');
    const grid = within(dialog).getByRole('radiogroup');
    expect(within(grid).getAllByRole('radio')).toHaveLength(4);
    expect(within(dialog).getByText('Appearance')).toBeInTheDocument();
    // 模态:遮罩 + 焦点脱离触发器,是抽屉与浮层的可观察差异
    expect(document.body.style.pointerEvents).toBe('none');
  });

  it('明暗分段含"跟随系统"第三档,选中后偏好落盘', async () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));

    const group = await screen.findByRole('group', { name: 'Color mode' });
    expect(within(group).getAllByRole('button')).toHaveLength(3);

    const system = within(group).getByRole('button', { name: 'System' });
    fireEvent.click(system);

    expect(system).toHaveAttribute('aria-pressed', 'true');
    // 落盘的是偏好本身,system 不在 light/dark 之间二选一
    expect(localStorage.getItem('test-skin-menu')).toBe('system');
  });

  it('悬停卡片时状态条与卡片同步显示预览态', async () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));

    const grid = await screen.findByRole('radiogroup');
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Hover a card to preview');

    const ocean = within(grid).getByRole('radio', { name: /Ocean/ });
    fireEvent.mouseEnter(ocean);

    // 状态条:指出正在预览哪套皮肤
    expect(status).toHaveTextContent('Previewing');
    expect(status).toHaveTextContent('Ocean');
    // 卡片:自带"预览中"标记
    expect(within(ocean).getByText('Previewing')).toBeInTheDocument();

    fireEvent.mouseLeave(ocean);
    expect(status).toHaveTextContent('Hover a card to preview');
    expect(within(ocean).queryByText('Previewing')).not.toBeInTheDocument();
  });

  it('点击提交后状态条不再自称预览中', async () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));

    const grid = await screen.findByRole('radiogroup');
    const status = screen.getByRole('status');
    const ocean = within(grid).getByRole('radio', { name: /Ocean/ });

    fireEvent.mouseEnter(ocean);
    expect(status).toHaveTextContent('Previewing');

    fireEvent.click(ocean);

    await waitFor(() => expect(ocean).toHaveAttribute('aria-checked', 'true'));
    expect(status).toHaveTextContent('Hover a card to preview');
    expect(status).not.toHaveTextContent('Previewing');
  });

  it('关闭面板时清掉悬停预览,配色回到已提交皮肤', async () => {
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));

    const grid = await screen.findByRole('radiogroup');
    const graphite = within(grid).getByRole('radio', { name: /Graphite/ });

    fireEvent.mouseEnter(graphite);
    // 预览走 rAF 合并,断言需等一帧
    await waitFor(() =>
      expect(document.documentElement.getAttribute('data-skin')).toBe(
        'graphite',
      ),
    );

    fireEvent.keyDown(document.activeElement ?? document.body, {
      key: 'Escape',
    });

    await waitFor(() =>
      expect(document.documentElement.hasAttribute('data-skin')).toBe(false),
    );
  });

  /** 打开面板后返回「已选档位按钮」与「第一个档位按钮」 */
  const openAndReadFocus = async () => {
    const scope = () => document.querySelector('[role="group"]') as HTMLElement;
    const pressed = () => scope().querySelector('button[aria-pressed="true"]');
    const first = () => scope().querySelector('button');
    return { pressed, first };
  };

  it('面板打开时焦点落在已选的明暗档位,而不是恒落在「浅色」', async () => {
    // 深色是默认偏好:默认行为会聚焦第一个按钮「浅色」,看起来像选中的是浅色
    localStorage.setItem('test-skin-menu', 'dark');
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));
    await screen.findByRole('radiogroup');
    const { pressed, first } = await openAndReadFocus();

    expect(document.activeElement).toBe(pressed());
    expect(pressed()).not.toBe(first());
  });

  it('浅色偏好下焦点落在「浅色」档位', async () => {
    localStorage.setItem('test-skin-menu', 'light');
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));
    await screen.findByRole('radiogroup');
    const { pressed, first } = await openAndReadFocus();

    expect(document.activeElement).toBe(pressed());
    expect(pressed()).toBe(first());
  });

  it('移动端底部抽屉同样把焦点放在已选档位', async () => {
    mockMobileState.value = true;
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: /Default/ }));
    const dialog = await screen.findByRole('dialog');

    const pressed = within(dialog)
      .getAllByRole('button')
      .find((button) => button.getAttribute('aria-pressed') === 'true');
    expect(document.activeElement).toBe(pressed);
  });
});
