// MoreButton：行内「⋯」菜单按钮。锁两件事——触屏上常显（pointer-coarse 兜底）、有可读名称。

import { render, screen } from '@testing-library/react';

import { MoreButton } from '../more-button';

describe('MoreButton', () => {
  it('默认带「更多操作」名称，调用方可以覆盖', () => {
    const { rerender } = render(<MoreButton />);

    expect(
      screen.getByRole('button', { name: '更多操作' }),
    ).toBeInTheDocument();

    rerender(<MoreButton aria-label="会话菜单" />);
    expect(
      screen.getByRole('button', { name: '会话菜单' }),
    ).toBeInTheDocument();
  });

  it('触屏常显：类上带 pointer-coarse:opacity-100 兜底', () => {
    render(<MoreButton />);

    expect(screen.getByRole('button')).toHaveClass(
      'pointer-coarse:opacity-100',
    );
  });
});
