import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockUseModelCenterPermissions = jest.fn();

jest.mock('../use-permissions', () => ({
  useModelCenterPermissions: () => mockUseModelCenterPermissions(),
}));

jest.mock('@/ee/features/tasks/api', () => ({
  listTgcTasks: jest.fn(),
  createTgcJob: jest.fn(),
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

import { createTgcJob, listTgcTasks } from '@/ee/features/tasks/api';
import { ModelJobPage } from '../components/job-page';
import { buildModelCenterPermissions } from '../permissions';

const listTgcTasksMock = listTgcTasks as jest.MockedFunction<
  typeof listTgcTasks
>;
const createTgcJobMock = createTgcJob as jest.MockedFunction<
  typeof createTgcJob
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
  createTgcJobMock.mockResolvedValue({
    task_id: 17,
    name: 'ft-demo',
    client_request_id: 'r1',
    deduplicated: false,
    status: 'pending',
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

    expect(await screen.findByText('Correct Evaluation Task')).toBeInTheDocument();
    expect(screen.queryByText('Wrong Fine-tuning Task')).not.toBeInTheDocument();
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
    expect(within(sourceStatus).getByText(/sourceDegraded/)).toBeInTheDocument();
    expect(screen.getByText('ANNOTATION_PAGING_EXCLUDED')).toBeInTheDocument();
  });

  it('创建表单可以输入并提交', async () => {
    renderPage(<ModelJobPage kind="fineTuning" />);

    await userEvent.click(
      screen.getByText('models.center.jobs.create'),
    );

    expect(
      screen.getByText('models.center.jobs.fineTuning.createTitle'),
    ).toBeInTheDocument();
    const nameInput = screen.getByTestId('job-create-name');
    await userEvent.type(nameInput, '客服模型微调');
    expect(nameInput).toHaveValue('客服模型微调');
    expect(screen.getByTestId('job-create-submit')).toBeEnabled();
  });

  it('创建并启动会提交完整 Portal 参数', async () => {
    renderPage(<ModelJobPage kind="fineTuning" />);

    await userEvent.click(
      screen.getByText('models.center.jobs.create'),
    );
    await userEvent.type(screen.getByTestId('job-create-name'), 'ft-demo');
    await userEvent.type(
      screen.getByTestId('job-create-creator'),
      '202613704094',
    );
    await userEvent.type(
      screen.getByTestId('job-create-model-path'),
      '/mnt/user/models/qwen',
    );
    await userEvent.type(screen.getByTestId('job-create-dataset'), 'dataset1');
    await userEvent.click(screen.getByTestId('job-create-submit'));

    // 表单提交是异步链路（userEvent 多次输入 + mutation），全量并行运行时用
    // waitFor 兜住首次断言，避免负载下偶发竞态。
    await waitFor(
      () =>
        expect(createTgcJobMock).toHaveBeenCalledWith(
          expect.objectContaining({
            template: 'llama-factory-sft',
            creator: '202613704094',
            start: true,
            args: expect.objectContaining({
              '--model_name_or_path': '/mnt/user/models/qwen',
              '--dataset_name': 'dataset1',
              '--stage': 'sft',
            }),
          }),
        ),
      { timeout: 5000 },
    );
    // 全量并行时 userEvent 的逐字输入在低配机器上会显著变慢，放宽单例超时。
  }, 20000);

  it('只读角色不渲染任务创建入口', async () => {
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
