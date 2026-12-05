const mockFeatures = jest.fn();
const mockAvailability = jest.fn();

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockFeatures(),
}));

jest.mock('@/hooks/use-service-health', () => ({
  useServiceAvailability: () => mockAvailability(),
}));

import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';

import { ModelsGate } from '../gate';

function renderGate() {
  return render(
    <MemoryRouter initialEntries={['/models']}>
      <Routes>
        <Route path="/models" element={<ModelsGate />}>
          <Route index element={<div data-testid="models-content" />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('ModelsGate', () => {
  it('fails closed when aistack or intellect-uid is disabled', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: false, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: undefined,
      isLoading: false,
      isAvailable: false,
      refetch: jest.fn(),
    });

    const { container } = renderGate();

    expect(
      container.querySelector('[data-state="disabled"]'),
    ).toBeInTheDocument();
  });

  it('does not render the page when the healthy service contract is unavailable', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: { name: 'aistack', status: 'unhealthy' },
      isLoading: false,
      isAvailable: false,
      refetch: jest.fn(),
    });

    const { container, queryByTestId } = renderGate();

    expect(queryByTestId('models-content')).not.toBeInTheDocument();
    expect(
      container.querySelector('[data-state="disabled"]'),
    ).toBeInTheDocument();
  });

  it('renders the nested models page only after both gates pass', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: { name: 'aistack', status: 'healthy' },
      isLoading: false,
      isAvailable: true,
      refetch: jest.fn(),
    });

    const { getByTestId } = renderGate();

    expect(getByTestId('models-content')).toBeInTheDocument();
  });
});
