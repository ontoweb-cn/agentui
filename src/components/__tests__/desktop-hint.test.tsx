// DesktopHint：重型页面的窄屏建议提示。锁三件事——带测试id、文案说清楚建议去桌面、桌面端不渲染。

import { render, screen } from '@testing-library/react';

import { DesktopHint } from '../desktop-hint';

describe('DesktopHint', () => {
  it('渲染提示条：带测试 id，文案建议去桌面端', () => {
    render(<DesktopHint />);

    const hint = screen.getByTestId('desktop-hint');
    expect(hint).toBeInTheDocument();
    expect(hint).toHaveTextContent('此页面交互较重，建议在桌面端使用');
  });

  it('只在窄屏生效：样式挂在 md:hidden 上，桌面布局不受影响', () => {
    render(<DesktopHint />);

    expect(screen.getByTestId('desktop-hint')).toHaveClass('md:hidden');
  });
});
