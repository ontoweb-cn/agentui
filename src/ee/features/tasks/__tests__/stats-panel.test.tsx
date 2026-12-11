/**
 * 任务统计面板组件测试。
 *
 * 覆盖：默认窗口、切换窗口、合计计算、403 隐藏（UIG-U8）。
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('react-i18next', () => {
  const t = (k: string, opts?: Record<string, unknown>) => {
    if (opts && typeof opts.defaultValue === 'string') return opts.defaultValue;
    return k;
  };
  return { useTranslation: () => ({ t }) };
});

jest.mock('../api', () => {
  const actual = jest.requireActual('../api');
  return {
    ...actual,
    getTgcTaskStats: jest.fn(),
  };
});

import { getTgcTaskStats, TgcTaskApiError } from '../api';
import { TaskStatsPanel } from '../stats-panel';

const statsMock = getTgcTaskStats as jest.MockedFunction<
  typeof getTgcTaskStats
>;

const stats = {
  window: '24h',
  bySource: [{ name: 'aidevops', queued: 1, running: 2, succeeded: 3 }],
  byDomain: [{ name: 'training', queued: 0, running: 1, failed: 1 }],
};

beforeEach(() => {
  jest.clearAllMocks();
  statsMock.mockResolvedValue(stats as never);
});

describe('任务统计面板', () => {
  it('默认按 24h 拉取并按来源/按域渲染', async () => {
    render(<TaskStatsPanel />);

    expect(
      await screen.findByTestId('task-stats-row-aidevops'),
    ).toBeInTheDocument();
    expect(statsMock).toHaveBeenCalledWith('24h');
    expect(screen.getByText('models.tasks.stats.bySource')).toBeInTheDocument();
    expect(screen.getByText('models.tasks.stats.byDomain')).toBeInTheDocument();
  });

  it('切换 7 天窗口后重新请求', async () => {
    render(<TaskStatsPanel />);
    await screen.findByTestId('task-stats-row-aidevops');

    await userEvent.click(screen.getByTestId('task-stats-window-7d'));

    await waitFor(() => expect(statsMock).toHaveBeenLastCalledWith('7d'));
  });

  it('合计列等于各状态计数之和', async () => {
    render(<TaskStatsPanel />);
    const row = await screen.findByTestId('task-stats-row-aidevops');

    // 1 + 2 + 3 = 6
    expect(row).toHaveTextContent('6');
  });

  it('后端 403 时整块隐藏', async () => {
    statsMock.mockRejectedValueOnce(
      new TgcTaskApiError('forbidden', 'FORBIDDEN', 403),
    );

    const { container } = render(<TaskStatsPanel />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
