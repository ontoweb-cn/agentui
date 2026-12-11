// BellButton：顶栏的团队邀请入口。锁「有可读名称」与目标——它此前是顶栏上唯一没有 aria-label 的图标按钮。
// 两个替换都是为了让测试只测 BellButton 自己的契约：
// ① Button 的 asLink 走 react-router 的 Link，换成本地 <a>（jsdom 里一渲染就触发路由初始化崩溃）；
// ② '@/routes' 是整份路由表，jest 里初始化有副作用，换成常量表（阶段一 global-navbar 测试同口径）。

import { render, screen } from '@testing-library/react';

jest.mock('@/routes', () => ({
  ...jest.requireActual('@/constants/routes'),
}));

jest.mock('@/components/ui/button', () => ({
  Button: ({
    to,
    children,
    'aria-label': label,
    ...rest
  }: {
    to: string;
    children: React.ReactNode;
    'aria-label'?: string;
  }) => (
    <a href={to} aria-label={label} {...rest}>
      {children}
    </a>
  ),
}));

import { BellButton } from '../bell-button';

describe('BellButton', () => {
  it('带「团队邀请通知」名称，指向用户设置的团队页', () => {
    render(<BellButton />);

    const bell = screen.getByRole('link', { name: '团队邀请通知' });
    expect(bell).toBeInTheDocument();
    expect(bell).toHaveAttribute('href', '/user-setting/team');
  });
});
