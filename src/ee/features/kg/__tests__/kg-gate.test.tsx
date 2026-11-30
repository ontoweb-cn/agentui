import { render, screen } from '@testing-library/react';

import { KgGate } from '../guard';

const mockFlags: {
  features: { kg: boolean } | undefined;
  isLoading: boolean;
} = { features: undefined, isLoading: false };

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => ({
    ...mockFlags,
    error: undefined,
    refetch: () => undefined,
  }),
}));

function renderGate() {
  return render(
    <KgGate>
      <div data-testid="kg-content">content</div>
    </KgGate>,
  );
}

describe('KgGate 门控', () => {
  it('加载中渲染占位而非引导页', () => {
    mockFlags.features = undefined;
    mockFlags.isLoading = true;
    renderGate();
    expect(screen.getByTestId('kg-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('kg-guide')).toBeNull();
  });

  it('未启用时渲染引导页', () => {
    mockFlags.features = { kg: false };
    mockFlags.isLoading = false;
    const info = jest.spyOn(console, 'info').mockImplementation(() => {});
    renderGate();
    expect(screen.getByTestId('kg-guide')).toBeInTheDocument();
    expect(screen.queryByTestId('kg-content')).toBeNull();
    const event = info.mock.calls
      .map(([line]) => String(line))
      .find((line) => line.includes('kg.guide.view'));
    expect(event).toContain('[kg.metric]');
    info.mockRestore();
  });

  it('启用时渲染子树', () => {
    mockFlags.features = { kg: true };
    mockFlags.isLoading = false;
    renderGate();
    expect(screen.getByTestId('kg-content')).toBeInTheDocument();
    expect(screen.queryByTestId('kg-guide')).toBeNull();
  });
});
