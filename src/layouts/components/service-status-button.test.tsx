const mockFeatures = jest.fn();
const mockHealth = jest.fn();
const mockRefreshServiceHealth = jest.fn();

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

jest.mock('@/hooks/use-service-health', () => ({
  useServiceHealth: () => mockHealth(),
}));

jest.mock('@/services/service-health-service', () => ({
  refreshServiceHealth: (...args: unknown[]) =>
    mockRefreshServiceHealth(...args),
}));

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { ServiceStatusButton } from './service-status-button';

describe('ServiceStatusButton', () => {
  beforeEach(() => {
    mockFeatures.mockReset();
    mockHealth.mockReset();
    mockRefreshServiceHealth.mockReset();
  });

  it('stays hidden until the intellect-uid capability is enabled', () => {
    mockFeatures.mockReturnValue({
      features: { 'intellect-uid': false },
      isLoading: false,
    });
    mockHealth.mockReturnValue({});

    render(<ServiceStatusButton />);

    expect(
      screen.queryByTestId('service-status-button'),
    ).not.toBeInTheDocument();
  });

  it('shows service entries and refreshes the snapshot', async () => {
    const refetch = jest.fn(async () => undefined);
    mockFeatures.mockReturnValue({
      features: { 'intellect-uid': true },
      isLoading: false,
    });
    mockHealth.mockReturnValue({
      snapshot: {
        generatedAt: '2026-12-05T12:00:00Z',
        services: {
          aistack: {
            name: 'aistack',
            status: 'healthy',
            latencyMs: 12,
            checkedAt: '2026-12-05T12:00:00Z',
          },
        },
      },
      error: undefined,
      refetch,
    });
    mockRefreshServiceHealth.mockResolvedValue({
      services: {},
    });

    render(<ServiceStatusButton />);
    fireEvent.click(screen.getByTestId('service-status-button'));

    expect(await screen.findByText('aistack')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));

    await waitFor(() => {
      expect(mockRefreshServiceHealth).toHaveBeenCalledTimes(1);
      expect(refetch).toHaveBeenCalledTimes(1);
    });
  });
});
