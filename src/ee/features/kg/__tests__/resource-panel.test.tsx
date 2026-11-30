import { fireEvent, render, screen } from '@testing-library/react';

import { KgApiError } from '../api/client';
import { KgResourcePanel } from '../components/resource-panel';

const loadMock = jest.fn();

function renderPanel() {
  return render(
    <KgResourcePanel
      titleKey="kg.overview.service"
      load={loadMock}
      testId="kg-service-status"
    />,
  );
}

afterEach(() => {
  jest.clearAllMocks();
});

describe('KgResourcePanel', () => {
  it('加载成功后展示上游数据', async () => {
    loadMock.mockResolvedValue({ status: 'up', tools: 26 });

    renderPanel();

    expect(
      await screen.findByTestId('kg-service-status-pre'),
    ).toHaveTextContent('"status": "up"');
    expect(loadMock).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  it('503 KG_UNAVAILABLE 展示降级提示并可重试', async () => {
    loadMock.mockRejectedValueOnce(
      new KgApiError('down', 'KG_UNAVAILABLE', 503),
    );
    loadMock.mockResolvedValueOnce({ status: 'up' });

    renderPanel();

    const errorBox = await screen.findByTestId('kg-service-status-error');
    expect(errorBox).toHaveTextContent('temporarily unavailable');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(
      await screen.findByTestId('kg-service-status-pre'),
    ).toHaveTextContent('"status": "up"');
    expect(loadMock).toHaveBeenCalledTimes(2);
  });

  it('非降级错误展示错误信息', async () => {
    loadMock.mockRejectedValueOnce(new KgApiError('forbidden', '403', 403));

    renderPanel();

    const errorBox = await screen.findByTestId('kg-service-status-error');
    expect(errorBox).toHaveTextContent('forbidden');
  });
});
