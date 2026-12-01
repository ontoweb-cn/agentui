import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('../api', () => ({
  __esModule: true,
  listTgcTasks: jest.fn(),
  getTgcTask: jest.fn(),
  getTgcTaskEvents: jest.fn(),
  operateTgcTask: jest.fn(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? k,
  }),
}));

import {
  getTgcTask,
  getTgcTaskEvents,
  listTgcTasks,
  operateTgcTask,
} from '../api';
import TgcTaskCenterPage from '../index';

const mockList = listTgcTasks as jest.MockedFunction<typeof listTgcTasks>;
const mockDetail = getTgcTask as jest.MockedFunction<typeof getTgcTask>;
const mockEvents = getTgcTaskEvents as jest.MockedFunction<typeof getTgcTaskEvents>;
const mockOperate = operateTgcTask as jest.MockedFunction<typeof operateTgcTask>;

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
};

function emptyList() {
  return { items: [], nextCursor: '', hasMore: false, warnings: [] };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('B6c 任务中心页', () => {
  it('渲染任务行并显示状态与进度', async () => {
    mockList.mockResolvedValue({ items: [task], nextCursor: '', hasMore: false, warnings: [] });
    render(<TgcTaskCenterPage />);
    expect(await screen.findByText('知识抽取 #1')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
    expect(screen.getByTestId('tgc-task-row-kg:task:1')).toBeInTheDocument();
  });

  it('空列表展示空态', async () => {
    mockList.mockResolvedValue(emptyList());
    render(<TgcTaskCenterPage />);
    expect(await screen.findByText('tgcAihub.tasks.empty')).toBeInTheDocument();
  });

  it('warnings 透出后端降级提示', async () => {
    mockList.mockResolvedValue({ ...emptyList(), warnings: ['ANNOTATION_PAGING_EXCLUDED'] });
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
    mockList.mockResolvedValue({ items: [task], nextCursor: '', hasMore: false, warnings: [] });
    mockDetail.mockResolvedValue({
      task,
      capabilities: { cancel: true, pause: false, resume: false, retry: false },
      denyReasons: { pause: '源不支持暂停' },
    });
    mockEvents.mockResolvedValue({ items: [], nextAfterId: 0 });
    render(<TgcTaskCenterPage />);
    await userEvent.click(await screen.findByTestId('tgc-task-detail-kg:task:1'));
    expect(await screen.findByTestId('tgc-task-detail-panel')).toBeInTheDocument();
    expect(screen.getByTestId('tgc-task-op-cancel')).toBeEnabled();
    expect(screen.getByTestId('tgc-task-op-pause')).toBeDisabled();
    expect(screen.getByTestId('tgc-task-op-pause')).toHaveAttribute('title', '源不支持暂停');
  });

  it('点击操作后调用 operate 并刷新列表', async () => {
    mockList.mockResolvedValue({ items: [task], nextCursor: '', hasMore: false, warnings: [] });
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
    await waitFor(() => expect(mockOperate).toHaveBeenCalledWith('kg:task:1', 'cancel'));
    await waitFor(() => expect(mockList.mock.calls.length).toBeGreaterThanOrEqual(2));
  });

  it('hasMore 时展示加载更多并追加结果', async () => {
    mockList
      .mockResolvedValueOnce({ items: [task], nextCursor: 'c2', hasMore: true, warnings: [] })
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
});
