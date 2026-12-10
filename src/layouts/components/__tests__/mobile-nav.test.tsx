import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { MOBILE_TAB_MAX_ITEMS, mobileNavMode } from '../mobile-nav';
import { NavEntryButton, type NavEntry } from '../nav-entry';

const icon = <span data-testid="dot" />;
const flat = (count: number): NavEntry[] =>
  Array.from({ length: count }, (_, index) => ({
    key: `/item-${index}`,
    label: `Item ${index}`,
    icon,
  }));

describe('mobileNavMode 窄屏二级导航的形态', () => {
  it('不超过阈值且无分组:页签条', () => {
    expect(mobileNavMode(flat(MOBILE_TAB_MAX_ITEMS))).toBe('tabs');
    expect(mobileNavMode([])).toBe('tabs');
  });

  it('超过阈值:抽屉', () => {
    expect(mobileNavMode(flat(MOBILE_TAB_MAX_ITEMS + 1))).toBe('drawer');
  });

  it('有分组:即使只有两项也用抽屉', () => {
    expect(
      mobileNavMode([
        {
          key: '/a',
          label: 'A',
          icon,
          group: { key: 'g1', label: 'G1' },
        },
        {
          key: '/b',
          label: 'B',
          icon,
          group: { key: 'g2', label: 'G2' },
        },
      ]),
    ).toBe('drawer');
  });

  it('只有一个分组也用抽屉(开发、系统的专区列表):页签条放不下分组标题,名称也偏长', () => {
    expect(
      mobileNavMode(
        flat(3).map((entry) => ({
          ...entry,
          group: { key: 'only', label: 'Only' },
        })),
      ),
    ).toBe('drawer');
  });
});

/** 默认变体(default)的实心底色:导航项不该带 */
const SOLID_BACKGROUND = 'bg-text-primary';

describe('NavEntryButton 导航项的三种渲染', () => {
  it('缺省:站内链接,目标取 key', () => {
    render(
      <MemoryRouter>
        <NavEntryButton
          entry={{ key: '/tasks', label: 'Tasks', icon }}
          active={false}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Tasks' });
    expect(link).toHaveAttribute('href', '/tasks');
    expect(link).not.toHaveAttribute('aria-current');
    // 幽灵样式:未选中项没有实心底色(只传类名字符串时默认变体的底色会残留)
    expect(link).not.toHaveClass(SOLID_BACKGROUND);
    expect(link).not.toHaveClass('shadow-xs');
  });

  it('to 覆盖链接目标(详情页里带 id 的子路由),选中态标 aria-current', () => {
    render(
      <MemoryRouter>
        <NavEntryButton
          entry={{
            key: '/files',
            label: 'Files',
            icon,
            to: '/dataset/files/1',
          }}
          active
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Files' });
    expect(link).toHaveAttribute('href', '/dataset/files/1');
    expect(link).toHaveAttribute('aria-current', 'page');
  });

  it('onSelect 接管点击:渲染按钮并回调 key', () => {
    const onSelect = jest.fn();
    render(
      <MemoryRouter>
        <NavEntryButton
          entry={{ key: 'local', label: 'Local', icon }}
          active={false}
          onSelect={onSelect}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Local' }));
    expect(onSelect).toHaveBeenCalledWith('local');
    expect(screen.getByRole('button', { name: 'Local' })).not.toHaveClass(
      SOLID_BACKGROUND,
    );
  });

  it('href:外链新窗口打开,不参与站内导航', () => {
    render(
      <MemoryRouter>
        <NavEntryButton
          entry={{
            key: 'doc',
            label: 'Docs',
            icon,
            href: 'https://example.test/docs',
          }}
          active={false}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Docs' });
    expect(link).toHaveAttribute('href', 'https://example.test/docs');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('href 不是 http(s)(如 javascript:):不按外链渲染,退回站内链接', () => {
    render(
      <MemoryRouter>
        <NavEntryButton
          entry={{
            key: '/doc',
            label: 'Docs',
            icon,
            href: 'javascript:alert(1)',
          }}
          active={false}
        />
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: 'Docs' });
    expect(link).toHaveAttribute('href', '/doc');
    expect(link).not.toHaveAttribute('target');
  });

  it('iconOnly(侧栏折叠):图标保留,文字与附加信息只是隐藏', () => {
    render(
      <MemoryRouter>
        <NavEntryButton
          entry={{ key: '/tasks', label: 'Tasks', icon, suffix: '12' }}
          active={false}
          iconOnly
        />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('dot')).toBeInTheDocument();
    expect(screen.getByText('Tasks')).toHaveClass('hidden');
    expect(screen.getByText('12')).toHaveClass('hidden');
  });
});
