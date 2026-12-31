import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

const mockUseFeatureFlags = jest.fn();
const mockUseModelCenterPermissions = jest.fn();

jest.mock('@/hooks/use-feature-flags', () => ({
  useFeatureFlags: () => mockUseFeatureFlags(),
}));

jest.mock('../use-permissions', () => ({
  useModelCenterPermissions: () => mockUseModelCenterPermissions(),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.mock('../api', () => ({
  listMyModels: jest.fn(),
  listModels: jest.fn(),
  createModel: jest.fn(),
  deleteModel: jest.fn(),
  getModel: jest.fn(),
  getModelDashboard: jest.fn(),
  getModelUsageSummary: jest.fn(),
  listModelFiles: jest.fn(),
  listModelReleases: jest.fn(),
  listModelInstances: jest.fn(),
  listModelUsage: jest.fn(),
  testExternalModel: jest.fn(),
  updateModel: jest.fn(),
}));

jest.mock('../catalog-api', () => ({
  listCatalogModels: jest.fn(),
  getCatalogModel: jest.fn(),
}));

import {
  getModelDashboard,
  getModelUsageSummary,
  listModels,
  listMyModels,
} from '../api';
import { listCatalogModels } from '../catalog-api';
import ManagementPage from '../pages/management';
import MyModelsPage from '../pages/my-models';
import { buildModelCenterPermissions } from '../permissions';
import type { ModelRecord } from '../types';

const listMyModelsMock = listMyModels as jest.MockedFunction<
  typeof listMyModels
>;
const listModelsMock = listModels as jest.MockedFunction<typeof listModels>;
const listCatalogModelsMock = listCatalogModels as jest.MockedFunction<
  typeof listCatalogModels
>;
const getModelDashboardMock = getModelDashboard as jest.MockedFunction<
  typeof getModelDashboard
>;
const getModelUsageSummaryMock = getModelUsageSummary as jest.MockedFunction<
  typeof getModelUsageSummary
>;

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeAll(() => {
  (
    globalThis as typeof globalThis & {
      ResizeObserver: typeof ResizeObserverMock;
    }
  ).ResizeObserver = ResizeObserverMock;
});

function renderPage(
  page: React.ReactElement,
  initialEntries: string[] = ['/'],
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>{page}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const model: ModelRecord = {
  id: 'm1',
  name: 'Qwen Test',
  description: 'A test model',
  status: 'online' as const,
  tags: ['llm', 'chat'],
  version: 'v1',
  modelType: 'llm',
  source: 'huggingface',
  contextLength: 32768,
};

const modelPage = (items: (typeof model)[], readOnly = false) => ({
  items,
  page: 1,
  pageSize: 24,
  total: items.length,
  totalPages: 1,
  readOnly,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockUseModelCenterPermissions.mockReturnValue({
    permissions: buildModelCenterPermissions('admin'),
    isLoading: false,
  });
  mockUseFeatureFlags.mockReturnValue({
    features: { aihub: true, aistack: true },
    isLoading: false,
  });
  getModelDashboardMock.mockResolvedValue({
    clusterId: '1',
    resourceCounts: {
      clusterCount: 1,
      workerCount: 10,
      gpuCount: 80,
      modelCount: 25,
      modelInstanceCount: 13,
    },
    systemLoad: {
      current: { cpu: 2.5, ram: 6.1, gpu: 5.2, vram: 48.5 },
      history: {
        cpu: [{ timestamp: 100, value: 2.5 }],
        ram: [{ timestamp: 100, value: 6.1 }],
        gpu: [{ timestamp: 100, value: 5.2 }],
        vram: [{ timestamp: 100, value: 48.5 }],
      },
    },
  });
  getModelUsageSummaryMock.mockResolvedValue({
    modelUsage: [{ name: 'Qwen3', value: 1200 }],
    userUsage: [{ name: 'cyz', value: 900 }],
    totalTokens: 1200,
    requestCount: 8,
    recordCount: 2,
  });
});

describe('模型中心第二期页面', () => {
  it('我的模型渲染 AIStack 模型卡片', async () => {
    listMyModelsMock.mockResolvedValue(modelPage([model]));

    renderPage(<MyModelsPage />);

    expect(await screen.findByText('Qwen Test')).toBeInTheDocument();
    expect(screen.getByTestId('model-card-m1')).toBeInTheDocument();
    expect(screen.getByTestId('create-model-open')).toBeEnabled();
  });

  it('推理只读权限下禁用新建并显示权限说明', async () => {
    listMyModelsMock.mockResolvedValue(
      modelPage([{ ...model, readOnly: true }], true),
    );

    renderPage(<MyModelsPage />);

    expect(await screen.findByText('Qwen Test')).toBeInTheDocument();
    expect(screen.getByTestId('create-model-open')).toBeDisabled();
    expect(
      screen.getByText('models.center.management.inferenceOnly'),
    ).toBeInTheDocument();
  });

  it('普通成员不显示外部 Provider 和模型新建入口', async () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('member'),
      isLoading: false,
    });
    listMyModelsMock.mockResolvedValue(modelPage([model]));

    renderPage(<MyModelsPage />);

    expect(await screen.findByText('Qwen Test')).toBeInTheDocument();
    expect(screen.queryByTestId('create-model-open')).not.toBeInTheDocument();
    expect(
      screen.queryByText('models.center.myModels.externalTab'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('models.center.permissions.readOnly'),
    ).toBeInTheDocument();
  });

  it('只读用户不显示外部 Provider 和模型新建入口', async () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('viewer'),
      isLoading: false,
    });
    listMyModelsMock.mockResolvedValue(modelPage([model]));

    renderPage(<MyModelsPage />);

    expect(await screen.findByText('Qwen Test')).toBeInTheDocument();
    expect(screen.queryByTestId('create-model-open')).not.toBeInTheDocument();
    expect(
      screen.queryByText('models.center.myModels.externalTab'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText('models.center.permissions.readOnly'),
    ).toBeInTheDocument();
  });

  it('普通成员可以从我的模型进入模型体验', async () => {
    mockUseModelCenterPermissions.mockReturnValue({
      permissions: buildModelCenterPermissions('member'),
      isLoading: false,
    });
    listMyModelsMock.mockResolvedValue(modelPage([model], true));

    renderPage(<MyModelsPage />);

    expect(await screen.findByText('Qwen Test')).toBeInTheDocument();
    await userEvent.click(screen.getByText('models.center.common.try'));
    expect(
      await screen.findByText('models.center.playground.title'),
    ).toBeInTheDocument();
  });

  it('模型管理默认展示模型概览', async () => {
    renderPage(<ManagementPage />);

    expect(
      await screen.findByTestId('model-overview-summary'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('overview-card-gpu')).toHaveTextContent('80');
    expect(
      screen.getByText('models.center.management.overviewTab'),
    ).toBeInTheDocument();
    expect(listCatalogModelsMock).not.toHaveBeenCalled();
    expect(listModelsMock).not.toHaveBeenCalled();
  });

  it('模型市场页签渲染目录模型卡片', async () => {
    listCatalogModelsMock.mockResolvedValue({
      items: [
        {
          ...model,
          catalogId: model.id,
          label: model.name,
          field: 'llm',
          domains: ['nlp'],
          spec: {},
          source: 'intellect-aihub',
          status: 'published',
        },
      ],
      page: 1,
      pageSize: 24,
      total: 1,
      totalPages: 1,
    });

    renderPage(<ManagementPage />, ['/?tab=catalog']);

    expect(await screen.findByText('Qwen Test')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('model-card-m1')).getByText('chat'),
    ).toBeInTheDocument();
    expect(listCatalogModelsMock).toHaveBeenCalled();
    expect(listModelsMock).not.toHaveBeenCalled();
  });

  it('AIStack 能力关闭时显示禁用态', async () => {
    mockUseFeatureFlags.mockReturnValue({
      features: { aistack: false },
      isLoading: false,
    });

    const { container } = renderPage(<MyModelsPage />);

    expect(container.querySelector('[data-state="disabled"]')).toBeTruthy();
    expect(listMyModelsMock).not.toHaveBeenCalled();
  });
});
