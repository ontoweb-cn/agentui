import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import Tasks from '../index';

const mockState = { kg: false };

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => ({
    features: { kg: mockState.kg },
    isLoading: false,
    error: undefined,
    refetch: () => undefined,
  }),
}));

function renderTasks() {
  return render(
    <MemoryRouter initialEntries={['/tasks']}>
      <Tasks />
    </MemoryRouter>,
  );
}

describe('任务 hub · 任务中心子菜单门控', () => {
  beforeEach(() => {
    mockState.kg = false;
  });

  it('features.kg=false 时不渲染任务中心子菜单', () => {
    renderTasks();
    expect(screen.queryByTestId('tasks-submenu-center')).toBeNull();
  });

  it('features.kg=true 时渲染任务中心子菜单', () => {
    mockState.kg = true;
    renderTasks();
    expect(screen.getByTestId('tasks-submenu-center')).toHaveTextContent(
      'Knowledge tasks',
    );
  });
});
