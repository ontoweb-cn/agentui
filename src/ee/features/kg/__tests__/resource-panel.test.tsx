import { fireEvent, render, screen } from '@testing-library/react';

import { KgApiError, requestKg } from '../api/client';
import { KgResourcePanel } from '../components/resource-panel';

jest.mock('../api/client', () => {
  const actual = jest.requireActual('../api/client');
  return { ...actual, requestKg: jest.fn() };
});

const requestKgMock = requestKg as jest.MockedFunction<typeof requestKg>;

function renderPanel() {
  return render(
    <KgResourcePanel
      titleKey="kg.overview.service"
      path="/api/kgmcp/status"
      testId="kg-service-status"
    />,
  );
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('KgResourcePanel', () => {
  it('加载成功后展示上游数据', async () => {
    requestKgMock.mockResolvedValue({ status: 'up', tools: 26 });

    renderPanel();

    expect(
      await screen.findByTestId('kg-service-status-pre'),
    ).toHaveTextContent('"status": "up"');
    expect(requestKgMock).toHaveBeenCalledWith(
      '/api/kgmcp/status',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('503 KG_UNAVAILABLE 展示降级提示并可重试', async () => {
    requestKgMock.mockRejectedValueOnce(
      new KgApiError('down', 'KG_UNAVAILABLE', 503),
    );
    requestKgMock.mockResolvedValueOnce({ status: 'up' });

    renderPanel();

    const errorBox = await screen.findByTestId('kg-service-status-error');
    expect(errorBox).toHaveTextContent('temporarily unavailable');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(
      await screen.findByTestId('kg-service-status-pre'),
    ).toHaveTextContent('"status": "up"');
    expect(requestKgMock).toHaveBeenCalledTimes(2);
  });

  it('非降级错误展示错误信息', async () => {
    requestKgMock.mockRejectedValueOnce(
      new KgApiError('forbidden', '403', 403),
    );

    renderPanel();

    const errorBox = await screen.findByTestId('kg-service-status-error');
    expect(errorBox).toHaveTextContent('forbidden');
  });
});
