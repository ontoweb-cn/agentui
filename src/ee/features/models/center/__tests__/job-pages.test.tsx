import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';

const mockUseModelCenterPermissions = jest.fn();

jest.mock('../use-permissions', () => ({
  useModelCenterPermissions: () => mockUseModelCenterPermissions(),
}));

jest.mock('@/ee/features/tasks/api', () => ({
  listTgcTasks: jest.fn(),
  getTgcTask: jest.fn(),
  refreshTgcTask: jest.fn(),
  getTgcTaskEvents: jest.fn(),
  operateTgcTask: jest.fn(),
  parseRowCapabilities: () => ({}),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

import { listTgcTasks } from '@/ee/features/tasks/api';
import { ModelJobPage } from '../components/job-page';
import { buildModelCenterPermissions } from '../permissions';

const listTgcTasksMock = listTgcTasks as jest.MockedFunction<
  typeof listTgcTasks
>;

function renderPage(page: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{page}</QueryClientProvider>,
  );
}

const task = {
  taskUid: 'aidevops:workflow:1',
  source: 'aidevops',
  bizType: 'finetune',
  title: 'Qwen LoRA Training',
  status: 'running',
  paused: false,
  displayStatus: 'running',
  progress: 35,
  createdAt: '2026-12-04T01:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockUseModelCenterPermissions.mockReturnValue({
    permissions: buildModelCenterPermissions('member'),
    isLoading: false,
  });
  listTgcTasksMock.mockResolvedValue({
    items: [task],
    nextCursor: '',
    hasMore: false,
  });
});

describe('模型微调与评估页面', () => {
  it('微调页面查询训练域 finetune 任务并渲染列表', async () => {
    renderPage(<ModelJobPage kind="fineTuning" />);

    expect(await screen.findByText('Qwen LoRA Training')).toBeInTheDocument();
    expect(listTgcTasksMock).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: 'training',
        bizType: 'finetune',
      }),
    );
  });

  it('评估页面查询 evaluation 任务', async () => {
    listTgcTasksMock.mockResolvedValue({
      items: [{ ...task, bizType: 'evaluation', title: 'Qwen Evaluation' }],
      nextCursor: '',
      hasMore: false,
    });

    renderPage(<ModelJobPage kind="evaluation" />);

    expect(await screen.findByText('Qwen Evaluation')).toBeInTheDocument();
    expect(listTgcTasksMock).toHaveBeenCalledWith(
      expect.objectContaining({ bizType: 'evaluation' }),
    );
  });

  it('评估页面不会渲染后端误返回的微调任务', async () => {
    listTgcTasksMock.mockResolvedValue({
      items: [
        { ...task, title: 'Wrong Fine-tuning Task' },
        {
          ...task,
          taskUid: 'aidevops:workflow:2',
          bizType: 'evaluation',
          title: 'Correct Evaluation Task',
        },
      ],
      nextCursor: '',
      hasMore: false,
    });

    renderPage(<ModelJobPage kind="evaluation" />);

    expect(
      await screen.findByText('Correct Evaluation Task'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Wrong Fine-tuning Task'),
    ).not.toBeInTheDocument();
  });

  it('展示任务来源健康和同步警告', async () => {
    listTgcTasksMock.mockResolvedValue({
      items: [task],
      nextCursor: '',
      hasMore: false,
      warnings: ['ANNOTATION_PAGING_EXCLUDED'],
      sources: [
        {
          name: 'aidevops',
          enabled: true,
          healthy: false,
          degraded: true,
          lastError: 'upstream timeout',
        },
      ],
    });

    renderPage(<ModelJobPage kind="fineTuning" />);

    const sourceStatus = await screen.findByTestId('job-source-status');
    expect(within(sourceStatus).getByText(/aidevops/)).toBeInTheDocument();
    expect(
      within(sourceStatus).getByText(/sourceDegraded/),
    ).toBeInTheDocument();
    expect(screen.getByText('ANNOTATION_PAGING_EXCLUDED')).toBeInTheDocument();
  });

  it('不渲染任务创建入口（后端无提交通道，避免点击必失败）', async () => {
    renderPage(<ModelJobPage kind="fineTuning" />);

    await screen.findByText('Qwen LoRA Training');
    expect(
      screen.queryByText('models.center.jobs.create'),
    ).not.toBeInTheDocument();
  });

  it('只读角色同样不渲染任务创建入口', async () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('viewer'),
      isLoading: false,
    });

    renderPage(<ModelJobPage kind="fineTuning" />);

    expect(
      screen.queryByText('models.center.jobs.create'),
    ).not.toBeInTheDocument();
  });
});
