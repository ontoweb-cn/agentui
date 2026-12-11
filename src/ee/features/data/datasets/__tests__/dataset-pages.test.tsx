import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import i18n from 'i18next';
import { MemoryRouter, Route, Routes } from 'react-router';

import DataAnnotationWorkspace from '../../annotations/data/workspace';
import dataEn from '../../locales/en';
import DatasetListPage from '../pages/list';

// jest-setup 只装载共享 en 词条；data 模块词条由 feature manifest 懒加载，
// 测试里手动合并，使 t('data.*') 渲染真实英文文案而非裸 key。
i18n.addResourceBundle('en', 'translation', dataEn, true, true);

jest.mock('../aidevops-api', () => ({
  AidevopsApiError: class AidevopsApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  listDatasets: jest.fn(),
  deleteDataset: jest.fn(),
  getDatasetCapabilities: jest.fn(),
  getDataset: jest.fn(),
  listDatasetItems: jest.fn(),
  saveDatasetItem: jest.fn(),
  createDatasetItem: jest.fn(),
  importDatasetItems: jest.fn(),
}));

import {
  AidevopsApiError,
  getDataset,
  getDatasetCapabilities,
  listDatasetItems,
  listDatasets,
} from '../aidevops-api';

function renderWithQuery(
  node: React.ReactNode,
  routePath = '/',
  initialEntry = '/',
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path={routePath} element={node} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('dataset pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getDatasetCapabilities as jest.Mock).mockResolvedValue({
      canAdd: true,
      canEdit: true,
      canDelete: false,
      permissions: ['can_list', 'can_show', 'can_add', 'can_edit'],
    });
  });

  it('shows plugin unavailable instead of an empty dataset list', async () => {
    (listDatasets as jest.Mock).mockRejectedValue(
      new AidevopsApiError('Aidevops 插件或接口未安装', 404),
    );

    renderWithQuery(<DatasetListPage />);

    expect(
      await screen.findByTestId('aidevops-dataset-error'),
    ).toHaveTextContent('Aidevops plugin is not installed');
    expect(screen.queryByTestId('aidevops-dataset-empty')).toBeNull();
  });

  it('renders real dataset fields returned by Aidevops', async () => {
    (listDatasets as jest.Mock).mockResolvedValue({
      total: 1,
      items: [
        {
          id: '7',
          name: 'qa-data',
          label: '问答数据',
          description: '说明',
          version: 'v2',
          kind: 'qa',
          publicationStatus: 'published',
          status: '正常',
          itemCount: 12,
          owner: 'alice',
          createdAt: '2026-12-05T10:00:00Z',
        },
      ],
    });

    renderWithQuery(<DatasetListPage />);

    await waitFor(() => expect(screen.getByText('qa-data')).toBeTruthy());
    expect(screen.getByText('问答数据')).toBeTruthy();
    expect(screen.getByText('已发布')).toBeTruthy();
    expect(screen.getByText('Prompt + Response')).toBeTruthy();
    expect(screen.getByText('12')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Versions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Members' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Data details' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('hides write actions in read-only data menu mode', async () => {
    (listDatasets as jest.Mock).mockResolvedValue({
      total: 1,
      items: [
        {
          id: '7',
          name: 'qa-data',
          label: '问答数据',
          description: '说明',
          version: 'v2',
          kind: 'qa',
          publicationStatus: 'unknown',
          status: '正常',
          itemCount: 12,
          owner: 'alice',
          createdAt: '',
        },
      ],
    });

    renderWithQuery(<DatasetListPage readOnly />);

    await screen.findByText('qa-data');
    expect(screen.queryByText('New dataset')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete dataset' })).toBeNull();
  });

  it('blocks item editing when the item API is not available', async () => {
    (getDataset as jest.Mock).mockResolvedValue({
      id: '7',
      name: 'qa-data',
      label: '问答数据',
      description: '',
      version: 'v2',
      kind: 'qa',
      publicationStatus: 'draft',
      status: '',
      itemCount: 1,
      owner: '',
      createdAt: '',
      raw: { segment: '' },
    });
    (listDatasetItems as jest.Mock).mockResolvedValue({
      items: [],
      total: 0,
      supported: false,
      reason: 'Aidevops 数据集条目接口未就绪',
    });

    renderWithQuery(<DataAnnotationWorkspace />, '/:datasetId', '/7');

    expect(
      await screen.findByTestId('data-annotation-blocked'),
    ).toHaveTextContent('条目接口未就绪');
    // 自动标注改为知识库分段页入口，数据集工作台不再有占位按钮
    expect(screen.queryByRole('button', { name: '自动标注' })).toBeNull();
  });
});
