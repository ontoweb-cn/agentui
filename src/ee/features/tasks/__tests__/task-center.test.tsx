import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('../api', () => ({
  __esModule: true,
  listTgcTasks: jest.fn(),
  getTgcTask: jest.fn(),
  getTgcTaskEvents: jest.fn(),
  operateTgcTask: jest.fn(),
  // 统计块独立测试；此页用例统一按「非管理员 403」处理（统计块不渲染）。
  getTgcTaskStats: jest.fn(),
  TgcTaskApiError: class TgcTaskApiError extends Error {
    code: string;
    status: number;
    constructor(message: string, code: string, status: number) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
  // 与真实实现的归一化口径一致：列表行的 capabilities 是 JSON 字符串。
  parseRowCapabilities: (task: { capabilities?: string | object }) => {
    if (!task.capabilities) return {};
    if (typeof task.capabilities === 'object') return task.capabilities;
    try {
      return JSON.parse(task.capabilities);
    } catch {
      return {};
    }
  },
}));

const mockConfirm = jest.fn();

jest.mock('@/components/ui/confirm-dialog', () => ({
  confirmDialog: (...args: unknown[]) => mockConfirm(...args),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? k,
  }),
}));

import {
  getTgcTask,
  getTgcTaskEvents,
  getTgcTaskStats,
  listTgcTasks,
  operateTgcTask,
  TgcTaskApiError,
} from '../api';
import TgcTaskCenterPage from '../index';

const mockList = listTgcTasks as jest.MockedFunction<typeof listTgcTasks>;
const mockDetail = getTgcTask as jest.MockedFunction<typeof getTgcTask>;
const mockEvents = getTgcTaskEvents as jest.MockedFunction<
  typeof getTgcTaskEvents
>;
const mockOperate = operateTgcTask as jest.MockedFunction<
  typeof operateTgcTask
>;
const mockStats = getTgcTaskStats as jest.MockedFunction<
  typeof getTgcTaskStats
>;

const task = {
  taskUid: 'kg:task:1',
  source: 'ontoweb',
  bizType: 'extract',
  title: '知识抽取 #1',
  status: 'running',
  paused: false,
  displayStatus: 'running',
  progress: 40,
  createdAt: '2026-12-01T10:00:00Z',
  // 后端列表把 capabilities 作为 JSON 字符串返回
  capabilities: JSON.stringify({ cancel: true }),
};

function emptyList() {
  return { items: [], nextCursor: '', hasMore: false, warnings: [] };
}

const sourcesFixture = [
  { name: 'aidevops', enabled: false, healthy: false, degraded: false },
  { name: 'ontoweb', enabled: true, healthy: true, degraded: false },
];

beforeEach(() => {
  jest.clearAllMocks();
  // 非管理员：统计接口 403，页面不渲染统计块（统计块另有独立用例）
  mockStats.mockRejectedValue(
    new TgcTaskApiError('仅管理员可查看统计', 'FORBIDDEN', 403),
  );
  // 停止操作现在有二次确认（d896888 移植；U3 起 confirmDialog AlertDialog）；
  // 测试里默认同意。
  mockConfirm.mockResolvedValue(true);
});

describe('B6c 任务中心页', () => {
  it('渲染任务行并显示状态与进度', async () => {
    mockList.mockResolvedValue({
      items: [task],
      nextCursor: '',
      hasMore: false,
      warnings: [],
    });
    render(<TgcTaskCenterPage />);
    expect(await screen.findByText('知识抽取 #1')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByTestId('tgc-task-row-kg:task:1')).toBeInTheDocument();
  });

  it('空列表展示空态', async () => {
    mockList.mockResolvedValue(emptyList());
    render(<TgcTaskCenterPage />);
    expect(await screen.findByText('models.tasks.empty')).toBeInTheDocument();
  });

  it('warnings 透出后端降级提示', async () => {
    mockList.mockResolvedValue({
      ...emptyList(),
      warnings: ['ANNOTATION_PAGING_EXCLUDED'],
    });
    render(<TgcTaskCenterPage />);
    expect(
      await screen.findByText('ANNOTATION_PAGING_EXCLUDED'),
    ).toBeInTheDocument();
  });

  it('API 失败展示错误信息', async () => {
    mockList.mockRejectedValue(new Error('boom'));
    render(<TgcTaskCenterPage />);
    expect(await screen.findByText('boom')).toBeInTheDocument();
  });

  it('详情按 capabilities 启用操作按钮', async () => {
    mockList.mockResolvedValue({
      items: [task],
      nextCursor: '',
      hasMore: false,
      warnings: [],
    });
    mockDetail.mockResolvedValue({
      task,
      capabilities: { cancel: true, pause: false, resume: false, retry: false },
      denyReasons: { pause: '源不支持暂停' },
    });
    mockEvents.mockResolvedValue({ items: [], nextAfterId: 0 });
    render(<TgcTaskCenterPage />);
    await userEvent.click(
      await screen.findByTestId('tgc-task-detail-kg:task:1'),
    );
    expect(
      await screen.findByTestId('tgc-task-detail-panel'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('tgc-task-op-cancel')).toBeEnabled();
    expect(screen.getByTestId('tgc-task-op-pause')).toBeDisabled();
    expect(screen.getByTestId('tgc-task-op-pause')).toHaveAttribute(
      'title',
      '源不支持暂停',
    );
  });

  it('点击操作后调用 operate 并局部更新状态（不重置分页，d896888）', async () => {
    mockList.mockResolvedValue({
      items: [task],
      nextCursor: '',
      hasMore: false,
      warnings: [],
    });
    mockOperate.mockResolvedValue({
      taskUid: task.taskUid,
      status: 'cancelled',
      displayStatus: 'cancelled',
      paused: false,
      changed: true,
    });
    render(<TgcTaskCenterPage />);
    await screen.findByText('知识抽取 #1');
    await userEvent.click(screen.getByTestId('tgc-task-cancel-kg:task:1'));
    await waitFor(() =>
      expect(mockOperate).toHaveBeenCalledWith('kg:task:1', 'cancel'),
    );
    // 只在首次加载请求一次；操作后局部更新行状态，不整体重拉列表（评审 P2-F2）。
    await waitFor(() => expect(mockList).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('cancelled')).toBeInTheDocument();
  });

  it('停止操作前弹出二次确认，取消确认则不发请求（d896888）', async () => {
    mockConfirm.mockResolvedValueOnce(false);
    mockList.mockResolvedValue({
      items: [task],
      nextCursor: '',
      hasMore: false,
      warnings: [],
    });
    render(<TgcTaskCenterPage />);
    await screen.findByText('知识抽取 #1');
    await userEvent.click(screen.getByTestId('tgc-task-cancel-kg:task:1'));
    expect(mockConfirm).toHaveBeenCalled();
    expect(mockOperate).not.toHaveBeenCalled();
  });

  it('操作后详情刷新失败时保留旧行能力快照（宁误灰勿误点，评审 P3）', async () => {
    const caps = JSON.stringify({
      cancel: true,
      pause: false,
      resume: false,
      retry: false,
    });
    mockList.mockResolvedValue({
      items: [{ ...task, capabilities: caps }],
      nextCursor: '',
      hasMore: false,
      warnings: [],
    });
    mockOperate.mockResolvedValue({
      taskUid: task.taskUid,
      status: 'cancelled',
      displayStatus: 'cancelled',
      paused: false,
      changed: true,
    });
    // 首次开详情成功；操作成功后、随后的详情刷新才失败（走 openDetail 返回 null 路径）
    mockDetail
      .mockResolvedValueOnce({
        task: { ...task, capabilities: caps },
        capabilities: {
          cancel: true,
          pause: false,
          resume: false,
          retry: false,
        },
        denyReasons: {},
      })
      .mockRejectedValueOnce(new Error('detail boom'));
    mockEvents.mockResolvedValue({ items: [], nextAfterId: 0 });
    render(<TgcTaskCenterPage />);
    await userEvent.click(
      await screen.findByTestId('tgc-task-detail-kg:task:1'),
    );
    expect(
      await screen.findByTestId('tgc-task-detail-panel'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('tgc-task-cancel-kg:task:1'));
    await waitFor(() =>
      expect(mockOperate).toHaveBeenCalledWith('kg:task:1', 'cancel'),
    );
    // 详情刷新失败 → 面板关闭并提示错误；行按钮的旧行能力快照保留（宁误灰勿误点）
    expect(await screen.findByText('detail boom')).toBeInTheDocument();
    expect(screen.getByTestId('tgc-task-cancel-kg:task:1')).toBeEnabled();
  });

  it('hasMore 时展示加载更多并追加结果', async () => {
    mockList
      .mockResolvedValueOnce({
        items: [task],
        nextCursor: 'c2',
        hasMore: true,
        warnings: [],
      })
      .mockResolvedValueOnce({
        items: [{ ...task, taskUid: 'kg:task:2', title: '第二页任务' }],
        nextCursor: '',
        hasMore: false,
        warnings: [],
      });
    render(<TgcTaskCenterPage />);
    await userEvent.click(await screen.findByTestId('tgc-task-more'));
    expect(await screen.findByText('第二页任务')).toBeInTheDocument();
    expect(screen.getByText('知识抽取 #1')).toBeInTheDocument();
  });

  // 2026-12-03：两源全关时此前只有空表格，管理员无法判断是"没配"还是"关着"。
  it('展示数据源状态，区分未启用与正常', async () => {
    mockList.mockResolvedValue({
      items: [],
      nextCursor: '',
      hasMore: false,
      warnings: [],
      sources: sourcesFixture,
    });
    render(<TgcTaskCenterPage />);

    expect(await screen.findByTestId('tgc-task-sources')).toBeInTheDocument();
    expect(
      screen.getByTestId('tgc-task-source-state-aidevops'),
    ).toHaveTextContent('未启用');
    expect(
      screen.getByTestId('tgc-task-source-state-ontoweb'),
    ).toHaveTextContent('正常');
  });
});
