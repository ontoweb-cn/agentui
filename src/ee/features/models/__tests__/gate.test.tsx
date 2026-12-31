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

    const { container, queryByTestId } = renderGate();

    expect(
      container.querySelector('[data-state="disabled"]'),
    ).toBeInTheDocument();
    expect(queryByTestId('models-content')).not.toBeInTheDocument();
  });

  it('健康结论不可用时仍渲染页面，只给出降级提示', () => {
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

    const { container, getByTestId } = renderGate();

    expect(getByTestId('models-content')).toBeInTheDocument();
    expect(getByTestId('models-health-warning')).toBeInTheDocument();
    expect(
      container.querySelector('[data-state="disabled"]'),
    ).not.toBeInTheDocument();
  });

  it('健康源缺失时页面照常渲染且不告警（监控缺口不等于服务故障）', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: {
        name: 'aistack',
        status: 'unknown',
        reason: 'health_source_unavailable',
      },
      isLoading: false,
      isAvailable: false,
      refetch: jest.fn(),
    });

    const { getByTestId, queryByTestId } = renderGate();

    expect(getByTestId('models-content')).toBeInTheDocument();
    expect(queryByTestId('models-health-warning')).not.toBeInTheDocument();
  });

  it('健康源缺失但 reason 被 BFF 对普通角色剥离时仍不告警', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: { name: 'aistack', status: 'unknown', reason: null },
      sourceAvailable: false,
      isLoading: false,
      isAvailable: false,
      refetch: jest.fn(),
    });

    const { getByTestId, queryByTestId } = renderGate();

    expect(getByTestId('models-content')).toBeInTheDocument();
    expect(queryByTestId('models-health-warning')).not.toBeInTheDocument();
  });

  it('能力开启且服务健康时直接渲染页面，无告警条', () => {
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

    const { getByTestId, queryByTestId } = renderGate();

    expect(getByTestId('models-content')).toBeInTheDocument();
    expect(queryByTestId('models-health-warning')).not.toBeInTheDocument();
  });

  it('门控容器占满高度，让子布局的滚动区域有确定高度', () => {
    mockFeatures.mockReturnValue({
      features: { aistack: true, 'intellect-uid': true },
      isLoading: false,
    });
    mockAvailability.mockReturnValue({
      entry: { name: 'aistack', status: 'healthy' },
      sourceAvailable: true,
      isLoading: false,
      isAvailable: true,
      refetch: jest.fn(),
    });

    const { getByTestId } = renderGate();

    const outletWrapper = getByTestId('models-content').parentElement;
    expect(outletWrapper).toHaveClass('min-h-0', 'flex-1');
    expect(outletWrapper?.parentElement).toHaveClass('h-full', 'min-h-0');
  });
});
