import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import Knowledge from '../index';

const mockState = { kg: false };

jest.mock('@/hooks/use-harness-capabilities', () => ({
  useIsCapabilityEnabled: (key: string) => key === 'knowledgeBase',
}));

jest.mock('@/hooks/use-feature-flags', () => ({
  useIsFeatureEnabled: (feature: string) =>
    feature === 'kg' ? mockState.kg : false,
  useFeatureFlags: () => ({
    features: { kg: mockState.kg },
    isLoading: false,
    error: undefined,
    refetch: () => undefined,
  }),
}));

function renderKnowledge() {
  return render(
    <MemoryRouter initialEntries={['/knowledge/dataset']}>
      <Knowledge />
    </MemoryRouter>,
  );
}

describe('知识 hub · 知识图谱子菜单门控', () => {
  beforeEach(() => {
    mockState.kg = false;
  });

  it('features.kg=false 时不渲染子菜单', () => {
    renderKnowledge();
    expect(screen.queryByTestId('knowledge-submenu-kg')).toBeNull();
  });

  it('features.kg=true 时渲染子菜单且文案为「知识图谱」', () => {
    mockState.kg = true;
    renderKnowledge();
    const item = screen.getByTestId('knowledge-submenu-kg');
    expect(item).toHaveTextContent('Knowledge Graph');
  });
});
