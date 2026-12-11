// spec-013 P1-7: GlobalSearch Jest 单元测试
// 覆盖:图标入口的展开/收起/占位符/onChange/⌘K 聚焦/快捷键提示/自定义 placeholder
// 搜索框收成图标后,输入框只在展开时挂载(浮在顶栏下方,不挤占导航)。

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { GlobalSearch } from './global-search';

/** 点图标展开,返回输入框 */
const openSearch = async () => {
  fireEvent.click(screen.getByTestId('global-search-toggle'));
  return (await screen.findByRole('textbox', {
    name: '全局搜索',
  })) as HTMLInputElement;
};

describe('GlobalSearch', () => {
  it('默认只有图标入口,点击展开输入框与快捷键提示,再点收起', async () => {
    render(<GlobalSearch />);

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    const toggle = screen.getByTestId('global-search-toggle');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByTestId('global-search')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(
      await screen.findByRole('textbox', { name: '全局搜索' }),
    ).toBeInTheDocument();
    // 展开后显示 ⌘K 快捷键提示
    expect(screen.getByText('⌘K')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('默认占位符', async () => {
    render(<GlobalSearch />);
    await openSearch();
    expect(
      screen.getByPlaceholderText('搜索任务、应用、数据集...'),
    ).toBeInTheDocument();
  });

  it('自定义占位符', async () => {
    render(<GlobalSearch placeholder="输入关键词..." />);
    await openSearch();
    expect(screen.getByPlaceholderText('输入关键词...')).toBeInTheDocument();
  });

  it('受控:value + onChange 透传', async () => {
    const onChange = jest.fn();
    render(<GlobalSearch value="hello" onChange={onChange} />);

    const input = await openSearch();
    expect(input.value).toBe('hello');

    fireEvent.change(input, { target: { value: 'world' } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('world');
  });

  it('showShortcut=false 隐藏快捷键提示', async () => {
    render(<GlobalSearch showShortcut={false} />);
    await openSearch();
    expect(screen.queryByText('⌘K')).not.toBeInTheDocument();
  });

  it('Esc 收起输入框，焦点回到图标按钮', async () => {
    render(<GlobalSearch />);
    await openSearch();
    const toggle = screen.getByTestId('global-search-toggle');
    // 展开后输入框持有焦点
    const input = screen.getByRole('textbox', { name: '全局搜索' });
    await waitFor(() => expect(input).toHaveFocus());

    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    // 输入框随浮层卸载,不回焦的话焦点会掉到 body
    expect(toggle).toHaveFocus();
  });

  it('点到入口和浮层以外的地方收起', async () => {
    render(
      <>
        <GlobalSearch />
        <button type="button">别处的按钮</button>
      </>,
    );
    await openSearch();

    fireEvent.pointerDown(screen.getByRole('button', { name: '别处的按钮' }));

    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('点浮层内部不收起', async () => {
    render(<GlobalSearch />);
    await openSearch();

    fireEvent.pointerDown(screen.getByRole('textbox', { name: '全局搜索' }));

    expect(
      screen.getByRole('textbox', { name: '全局搜索' }),
    ).toBeInTheDocument();
  });

  it('按 ⌘K 展开并聚焦搜索框', async () => {
    render(<GlobalSearch />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k', metaKey: true });

    const input = await screen.findByRole('textbox', { name: '全局搜索' });
    await waitFor(() => expect(input).toHaveFocus());
  });

  it('按 Ctrl+K 展开并聚焦搜索框(非 macOS)', async () => {
    render(<GlobalSearch />);

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });

    const input = await screen.findByRole('textbox', { name: '全局搜索' });
    await waitFor(() => expect(input).toHaveFocus());
  });

  it('⌘K 已聚焦时不重复触发 preventDefault', async () => {
    render(<GlobalSearch />);
    const input = await openSearch();
    await waitFor(() => expect(input).toHaveFocus());

    // 已聚焦时按 ⌘K,不应抛异常,焦点保持
    const event = new KeyboardEvent('keydown', {
      key: 'k',
      metaKey: true,
      cancelable: true,
    });
    const preventDefaultSpy = jest.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);

    // preventDefault 不应被调用(因为已聚焦)
    expect(preventDefaultSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);

    preventDefaultSpy.mockRestore();
  });

  it('其他快捷键不展开搜索框', () => {
    render(<GlobalSearch />);

    fireEvent.keyDown(window, { key: 'j', metaKey: true });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'k' }); // 无 meta/ctrl
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
