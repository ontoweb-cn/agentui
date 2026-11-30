import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  TaskCenterApiError,
  getTask,
  getTaskEvents,
  listTasks,
  operateTask,
  type TaskDetail,
} from '../api';
import TaskCenterPage from '../index';

jest.mock('../api', () => {
  const actual = jest.requireActual('../api');
  return {
    ...actual,
    listTasks: jest.fn(),
    getTask: jest.fn(),
    getTaskEvents: jest.fn(),
    operateTask: jest.fn(),
  };
});

const api = {
  listTasks: listTasks as jest.Mock,
  getTask: getTask as jest.Mock,
  getTaskEvents: getTaskEvents as jest.Mock,
  operateTask: operateTask as jest.Mock,
};

function makeItem(overrides: Record<string, unknown> = {}) {
  return {
    taskUid: 'kg:ontoweb:extract:1',
    source: 'ontoweb',
    bizType: 'extract',
    title: '合同抽取',
    status: 'running',
    paused: false,
    displayStatus: 'running',
    progress: 45,
    ownerId: 'alice',
    createdAt: '2026-11-29T08:30:00',
    ...overrides,
  };
}

function makeDetail(overrides: Partial<TaskDetail> = {}): TaskDetail {
  return {
    ...makeItem(),
    capabilities: { cancel: true, pause: false, resume: false, retry: false },
    ...overrides,
  };
}

describe('TaskCenterPage', () => {
  beforeEach(() => {
    api.listTasks.mockReset();
    api.getTask.mockReset();
    api.getTaskEvents.mockReset();
    api.operateTask.mockReset();
    api.listTasks.mockResolvedValue({
      items: [makeItem()],
      nextCursor: null,
      hasMore: false,
      warnings: [],
    });
    api.getTaskEvents.mockResolvedValue({
      items: [],
      nextAfterId: 0,
      note: null,
    });
  });

  it('渲染任务行、状态徽标与创建时间', async () => {
    render(<TaskCenterPage />);

    expect(await screen.findByText('合同抽取')).toBeInTheDocument();
    expect(screen.getByText('kg:ontoweb:extract:1')).toBeInTheDocument();
    expect(screen.getAllByText('Running').length).toBeGreaterThan(0);
    expect(screen.getByText('45%')).toBeInTheDocument();
    expect(screen.getByText('2026-11-29 08:30')).toBeInTheDocument();
  });

  it('空列表展示空态', async () => {
    api.listTasks.mockResolvedValue({
      items: [],
      nextCursor: null,
      hasMore: false,
      warnings: [],
    });

    render(<TaskCenterPage />);

    expect(await screen.findByText(/No tasks/)).toBeInTheDocument();
  });

  it('加载失败展示业务错误文案与重试入口', async () => {
    api.listTasks.mockRejectedValue(
      new TaskCenterApiError('x', 'FORBIDDEN_TASK', 403),
    );

    render(<TaskCenterPage />);

    expect(
      await screen.findByText('You cannot operate this task'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('部分告警展示在列表顶部', async () => {
    api.listTasks.mockResolvedValue({
      items: [makeItem()],
      nextCursor: null,
      hasMore: false,
      warnings: ['部分任务读取失败'],
    });

    render(<TaskCenterPage />);

    expect(await screen.findByText('部分任务读取失败')).toBeInTheDocument();
  });

  it('打开详情按 capabilities 放行取消，其余操作置灰', async () => {
    api.getTask.mockResolvedValue(makeDetail());

    render(<TaskCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));

    expect(await screen.findByText('Task details')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.getTask).toHaveBeenCalledWith('kg:ontoweb:extract:1'),
    );
    expect(api.getTaskEvents).toHaveBeenCalledWith('kg:ontoweb:extract:1');
    expect(
      await screen.findByRole('button', { name: 'Cancel task' }),
    ).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
    expect(screen.getByText('No events')).toBeInTheDocument();
  });

  it('详情能力全关时四个操作全部置灰并展示不可用原因', async () => {
    api.getTask.mockResolvedValue(
      makeDetail({
        capabilities: {
          cancel: false,
          pause: false,
          resume: false,
          retry: false,
        },
        denyReasons: {
          cancel: '任务已结束',
          pause: '任务未运行',
          resume: '任务未暂停',
          retry: '结果不可重试',
        },
      }),
    );

    render(<TaskCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));

    expect(await screen.findByText('Task details')).toBeInTheDocument();
    const cancel = await screen.findByRole('button', { name: 'Cancel task' });
    expect(cancel).toBeDisabled();
    expect(cancel).toHaveAttribute('title', '任务已结束');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Resume' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
  });

  it('MCP 暂停态放行恢复，暂停/重试置灰', async () => {
    api.getTask.mockResolvedValue(
      makeDetail({
        source: 'mcp',
        bizType: 'mcp.kge_train',
        status: 'running',
        paused: true,
        displayStatus: 'paused',
        capabilities: {
          cancel: true,
          pause: false,
          resume: true,
          retry: false,
        },
      }),
    );

    render(<TaskCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));

    expect(await screen.findByText('Task details')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Resume' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeDisabled();
  });

  it('列表 truncated=true 展示截断提示', async () => {
    api.listTasks.mockResolvedValue({
      items: [makeItem()],
      nextCursor: null,
      hasMore: false,
      warnings: [],
      truncated: true,
      poolLimit: 500,
    });

    render(<TaskCenterPage />);

    expect(
      await screen.findByTestId('task-center-truncated'),
    ).toHaveTextContent('Result truncated');
  });

  it('详情 degraded=true 展示降级条与数据时间', async () => {
    api.getTask.mockResolvedValue(
      makeDetail({
        degraded: true,
        dataAsOf: '2026-11-29T09:00:00',
      }),
    );

    render(<TaskCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));

    const banner = await screen.findByTestId('task-detail-degraded');
    expect(banner).toHaveTextContent('Showing the mirrored snapshot');
    expect(banner).toHaveTextContent('2026-11-29 09:00');
  });

  it('取消需二次确认，确认后调用取消接口并刷新', async () => {
    api.getTask.mockResolvedValue(makeDetail());
    api.operateTask.mockResolvedValue({
      taskUid: 'kg:ontoweb:extract:1',
      status: 'cancelled',
      displayStatus: 'cancelled',
      paused: false,
      changed: true,
    });

    render(<TaskCenterPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Details' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel task' }));

    expect(
      await screen.findByText(
        'Cancellation cannot be undone. Cancel this task?',
      ),
    ).toBeInTheDocument();
    expect(api.operateTask).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm cancel' }));

    await waitFor(() =>
      expect(api.operateTask).toHaveBeenCalledWith(
        'kg:ontoweb:extract:1',
        'cancel',
      ),
    );
    expect(await screen.findByText('Task cancelled')).toBeInTheDocument();
  });
});
