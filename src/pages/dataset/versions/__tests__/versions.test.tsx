import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DatasetVersions from '../index';

const mockList = jest.fn();
const mockCreate = jest.fn();
const mockDelete = jest.fn();

jest.mock('@/ee/features/data/datasets/versions-api', () => {
  class DatasetVersionApiError extends Error {
    code: string;
    status: number;
    constructor(message: string, code: string, status: number) {
      super(message);
      this.name = 'DatasetVersionApiError';
      this.code = code;
      this.status = status;
    }
  }
  return {
    DatasetVersionApiError,
    listDatasetVersions: (...args: unknown[]) => mockList(...args),
    createDatasetVersion: (...args: unknown[]) => mockCreate(...args),
    deleteDatasetVersion: (...args: unknown[]) => mockDelete(...args),
  };
});

jest.mock('react-router', () => ({
  useParams: () => ({ id: 'ds-1' }),
}));

import { DatasetVersionApiError } from '@/ee/features/data/datasets/versions-api';

const page = (overrides: Record<string, unknown> = {}) => ({
  items: [
    {
      id: 1,
      datasetId: 'ds-1',
      version: 'v1',
      note: '首个版本',
      itemCount: 100,
      createdBy: 'admin',
      createdAt: '2026-12-01T10:00:00',
    },
  ],
  nextCursor: '',
  hasMore: false,
  total: 1,
  ...overrides,
});

beforeEach(() => {
  mockList.mockReset();
  mockCreate.mockReset();
  mockDelete.mockReset();
});

describe('DatasetVersions', () => {
  it('渲染版本列表与总数', async () => {
    mockList.mockResolvedValueOnce(page());

    render(<DatasetVersions />);

    expect(
      await screen.findByTestId('dataset-version-row-v1'),
    ).toBeInTheDocument();
    expect(screen.getByTestId('dataset-versions-total')).toHaveTextContent(
      '1 total',
    );
    expect(mockList).toHaveBeenCalledWith('ds-1', {
      limit: 20,
      withTotal: true,
    });
  });

  it('空列表展示空态', async () => {
    mockList.mockResolvedValueOnce(page({ items: [], total: 0 }));

    render(<DatasetVersions />);

    expect(
      await screen.findByTestId('dataset-versions-empty'),
    ).toBeInTheDocument();
  });

  it('403 读权限不足时只显示提示', async () => {
    mockList.mockRejectedValueOnce(
      new DatasetVersionApiError('Forbidden', '403', 403),
    );

    render(<DatasetVersions />);

    expect(
      await screen.findByTestId('dataset-versions-forbidden'),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('dataset-versions-page'),
    ).not.toBeInTheDocument();
  });

  it('新增版本成功后重载列表并清空输入', async () => {
    mockList.mockResolvedValue(page());
    mockCreate.mockResolvedValueOnce({ id: 2, version: 'v2' });

    render(<DatasetVersions />);
    await screen.findByTestId('dataset-version-row-v1');

    fireEvent.change(screen.getByTestId('dataset-version-input'), {
      target: { value: 'v2' },
    });
    fireEvent.change(screen.getByTestId('dataset-version-item-count'), {
      target: { value: '50' },
    });
    await waitFor(() =>
      expect(screen.getByTestId('dataset-version-input')).toHaveValue('v2'),
    );
    fireEvent.submit(screen.getByTestId('dataset-version-form'));

    await waitFor(() =>
      expect(mockCreate).toHaveBeenCalledWith('ds-1', {
        version: 'v2',
        note: '',
        itemCount: 50,
      }),
    );
    expect(
      await screen.findByTestId('dataset-versions-message'),
    ).toHaveTextContent('Version created.');
    expect(screen.getByTestId('dataset-version-input')).toHaveValue('');
  });

  it('版本号重复（409）给出明确提示', async () => {
    mockList.mockResolvedValue(page());
    mockCreate.mockRejectedValueOnce(
      new DatasetVersionApiError('dup', '409', 409),
    );

    render(<DatasetVersions />);
    await screen.findByTestId('dataset-version-row-v1');

    fireEvent.change(screen.getByTestId('dataset-version-input'), {
      target: { value: 'v1' },
    });
    await waitFor(() =>
      expect(screen.getByTestId('dataset-version-input')).toHaveValue('v1'),
    );
    fireEvent.submit(screen.getByTestId('dataset-version-form'));

    expect(
      await screen.findByTestId('dataset-versions-message'),
    ).toHaveTextContent('This version already exists.');
  });

  it('写权限不足（403）后按钮置灰并解释原因', async () => {
    mockList.mockResolvedValue(page());
    mockCreate.mockRejectedValueOnce(
      new DatasetVersionApiError('Forbidden', '403', 403),
    );

    render(<DatasetVersions />);
    await screen.findByTestId('dataset-version-row-v1');

    fireEvent.change(screen.getByTestId('dataset-version-input'), {
      target: { value: 'v9' },
    });
    await waitFor(() =>
      expect(screen.getByTestId('dataset-version-input')).toHaveValue('v9'),
    );
    fireEvent.submit(screen.getByTestId('dataset-version-form'));

    expect(
      await screen.findByTestId('dataset-versions-message'),
    ).toHaveTextContent(
      'Creating or deleting versions requires admin permission.',
    );
    await waitFor(() =>
      expect(screen.getByTestId('dataset-version-create')).toBeDisabled(),
    );
  });

  it('版本号为空时不发请求', async () => {
    mockList.mockResolvedValue(page());

    render(<DatasetVersions />);
    await screen.findByTestId('dataset-version-row-v1');

    fireEvent.submit(screen.getByTestId('dataset-version-form'));

    expect(
      await screen.findByTestId('dataset-versions-message'),
    ).toHaveTextContent('Version is required.');
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('hasMore 时展示加载更多并追加结果', async () => {
    mockList
      .mockResolvedValueOnce(page({ hasMore: true, nextCursor: 'c1' }))
      .mockResolvedValueOnce(
        page({
          items: [
            {
              id: 2,
              datasetId: 'ds-1',
              version: 'v0',
              note: '',
              itemCount: 1,
              createdBy: 'admin',
              createdAt: '2026-11-01T10:00:00',
            },
          ],
          hasMore: false,
        }),
      );

    render(<DatasetVersions />);
    await screen.findByTestId('dataset-version-row-v1');
    fireEvent.click(screen.getByTestId('dataset-versions-load-more'));

    expect(
      await screen.findByTestId('dataset-version-row-v0'),
    ).toBeInTheDocument();
    expect(mockList).toHaveBeenLastCalledWith('ds-1', {
      limit: 20,
      cursor: 'c1',
    });
  });
});
