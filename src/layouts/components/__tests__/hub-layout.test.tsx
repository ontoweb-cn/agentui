import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { ComponentProps } from 'react';
import { MemoryRouter } from 'react-router';

import { HubLayout, type HubMenuItem } from '../hub-layout';

// 窄屏判定由 use-mobile 提供:这里只切换返回值,避免依赖 jsdom 的 matchMedia
const mockMobileState = { value: false };

jest.mock('@/components/hooks/use-mobile', () => ({
  useIsMobile: () => mockMobileState.value,
}));

// radix dialog 依赖 ResizeObserver,jsdom 未实现
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

type HubProps = ComponentProps<typeof HubLayout>;

const icon = <span data-testid="dot" />;
const SHORT: HubMenuItem[] = [
  { key: '/tasks', label: 'Tasks', icon },
  { key: '/tasks/chat', label: 'Chat', icon },
];
const GROUPED: HubMenuItem[] = [
  {
    key: '/dev/agents',
    label: 'Agent',
    icon,
    group: { key: 'agents', label: 'Agent zone' },
  },
  {
    key: '/dev/kg',
    label: 'KG',
    icon,
    group: { key: 'kg', label: 'KG zone' },
  },
];

const renderHub = (items: HubMenuItem[], props: Partial<HubProps> = {}) =>
  render(
    <MemoryRouter initialEntries={['/tasks']}>
      <HubLayout title="Hub title" items={items} testIdPrefix="hub" {...props}>
        <div>content</div>
      </HubLayout>
    </MemoryRouter>,
  );

/** 取侧栏元素;没渲染直接报错,省去逐处判空 */
const getAside = (container: HTMLElement) => {
  const aside = container.querySelector('aside');
  if (!aside) throw new Error('侧栏 aside 未渲染');
  return aside;
};

describe('HubLayout 桌面侧栏 / 窄屏页签条 / 窄屏抽屉', () => {
  beforeEach(() => {
    mockMobileState.value = false;
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver =
      ResizeObserverStub;
  });

  it('桌面:侧栏里每一项都带文字并按路径高亮,没有页签条与菜单按钮', () => {
    const { container } = renderHub(SHORT);

    const aside = getAside(container);
    expect(aside).toBeInTheDocument();
    expect(within(aside).getByRole('link', { name: 'Tasks' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const chat = within(aside).getByRole('link', { name: 'Chat' });
    expect(chat).not.toHaveAttribute('aria-current');
    // 文字标签真实可见(折叠态/窄屏图标栏只是加了 hidden 类)
    expect(within(chat).getByText('Chat')).not.toHaveClass('hidden');
    expect(screen.queryByTestId('hub-mobile-tabs')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('hub-mobile-menu-button'),
    ).not.toBeInTheDocument();
  });

  it('桌面:侧栏可折叠、可恢复', () => {
    renderHub(SHORT);

    fireEvent.click(screen.getByTestId('hub-sidebar-close'));
    expect(screen.getByTestId('hub-sidebar-open')).toBeInTheDocument();
    expect(screen.queryByTestId('hub-sidebar-close')).not.toBeInTheDocument();
    // 折叠后没有标题与文字标签,链接仍在
    expect(screen.queryByText('Hub title')).not.toBeInTheDocument();
    expect(screen.getByText('Chat')).toHaveClass('hidden');

    fireEvent.click(screen.getByTestId('hub-sidebar-open'));
    expect(screen.getByTestId('hub-sidebar-close')).toBeInTheDocument();
    expect(screen.getByText('Hub title')).toBeInTheDocument();
    expect(screen.getByText('Chat')).not.toHaveClass('hidden');
  });

  it('窄屏 + 短菜单:页签条带文字,没有侧栏', () => {
    mockMobileState.value = true;
    const { container } = renderHub(SHORT);

    const tabs = screen.getByTestId('hub-mobile-tabs');
    expect(within(tabs).getByRole('link', { name: 'Tasks' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(tabs).getByText('Chat')).not.toHaveClass('hidden');
    // 侧栏不卸载,靠 hidden 类隐藏(窄屏不占宽度、不进无障碍树)
    expect(getAside(container)).toHaveClass('hidden', 'md:flex');
    expect(
      screen.queryByTestId('hub-mobile-menu-button'),
    ).not.toBeInTheDocument();
  });

  it('窄屏 + 受控选中态(首页):页签是按钮,点击回调收到 key', () => {
    mockMobileState.value = true;
    const onSelect = jest.fn();
    renderHub(SHORT, { activeKey: '/tasks/chat', onSelect });

    const tabs = screen.getByTestId('hub-mobile-tabs');
    const chat = within(tabs).getByRole('button', { name: 'Chat' });
    expect(chat).toHaveAttribute('aria-current', 'page');
    expect(
      within(tabs).getByRole('button', { name: 'Tasks' }),
    ).not.toHaveAttribute('aria-current');

    fireEvent.click(chat);
    expect(onSelect).toHaveBeenCalledWith('/tasks/chat');
  });

  it('窄屏 + 分组菜单:标题栏的菜单按钮打开抽屉,带分组标题,选中后关闭', async () => {
    mockMobileState.value = true;
    renderHub(GROUPED);

    expect(screen.queryByTestId('hub-mobile-tabs')).not.toBeInTheDocument();
    const menuButton = screen.getByTestId('hub-mobile-menu-button');
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(menuButton);
    const drawer = await screen.findByTestId('hub-mobile-drawer');
    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    expect(within(drawer).getByText('Agent zone')).toBeInTheDocument();
    expect(within(drawer).getByText('KG zone')).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole('link', { name: 'KG' }));
    await waitFor(() =>
      expect(screen.queryByTestId('hub-mobile-drawer')).not.toBeInTheDocument(),
    );
  });

  it('窄屏且菜单为空:不渲染页签条与菜单按钮,内容照常', () => {
    mockMobileState.value = true;
    renderHub([]);

    expect(screen.queryByTestId('hub-mobile-tabs')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('hub-mobile-menu-button'),
    ).not.toBeInTheDocument();
    expect(screen.getByText('content')).toBeInTheDocument();
  });
});
