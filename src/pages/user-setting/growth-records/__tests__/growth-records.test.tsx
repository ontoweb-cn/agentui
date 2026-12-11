/**
 * 成长记录页（用户设置）组件测试。
 *
 * 覆盖：列表渲染、详情快照分组、新增校验、非法快照（UIG-U4/U5）。
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('react-i18next', () => {
  const t = (k: string, opts?: Record<string, unknown>) => {
    if (opts && typeof opts.defaultValue === 'string') return opts.defaultValue;
    if (opts && opts.count !== undefined) return `${k}:${opts.count}`;
    return k;
  };
  return { useTranslation: () => ({ t }) };
});

jest.mock('@/ee/features/models/center/use-permissions', () => ({
  useModelCenterPermissions: () => ({
    permissions: { role: 'admin' },
    isLoading: false,
  }),
}));

jest.mock('@/ee/features/policies/api', () => ({
  listGrowthRecords: jest.fn(),
  getGrowthRecord: jest.fn(),
  createGrowthRecord: jest.fn(),
  deleteGrowthRecord: jest.fn(),
  readApiMessage: (_e: unknown, fallback: string) => fallback,
  readApiStatus: () => undefined,
}));

import {
  createGrowthRecord,
  getGrowthRecord,
  listGrowthRecords,
} from '@/ee/features/policies/api';
import GrowthRecordsPage from '../index';

const listMock = listGrowthRecords as jest.MockedFunction<
  typeof listGrowthRecords
>;
const detailMock = getGrowthRecord as jest.MockedFunction<
  typeof getGrowthRecord
>;
const createMock = createGrowthRecord as jest.MockedFunction<
  typeof createGrowthRecord
>;

const record = {
  id: 3,
  appId: 'e2e-app',
  version: 'v1.2.0',
  publisher: 'e2e-admin',
  publishedAt: '2026-12-08T10:00:00Z',
  summary: 'e2e-成长记录正文',
  snapshot: JSON.stringify({
    agentConfig: { model: 'qwen' },
    sensitiveWords: ['badword'],
  }),
  createdAt: '2026-12-08T10:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  listMock.mockResolvedValue({
    items: [record],
    hasMore: false,
    nextCursor: '',
    total: 1,
  } as never);
  detailMock.mockResolvedValue(record as never);
});

describe('成长记录页', () => {
  it('列表展示序号/版号/发布人/发布日期/记录', async () => {
    render(<GrowthRecordsPage />);

    expect(await screen.findByText('v1.2.0')).toBeInTheDocument();
    expect(screen.getByText('e2e-admin')).toBeInTheDocument();
    expect(screen.getByText('e2e-成长记录正文')).toBeInTheDocument();
    expect(
      screen.getByText('setting.growthRecords.colVersion'),
    ).toBeInTheDocument();
  });

  it('详情抽屉展示快照分组并按需显示缺失占位', async () => {
    render(<GrowthRecordsPage />);
    await screen.findByText('v1.2.0');

    await userEvent.click(screen.getByTestId('growth-record-view-3'));

    await waitFor(() => expect(detailMock).toHaveBeenCalledWith(3));
    const drawer = await screen.findByTestId('growth-record-detail');
    expect(drawer).toHaveTextContent(
      'setting.growthRecords.sectionAgentConfig',
    );
    expect(drawer).toHaveTextContent('qwen');
    expect(drawer).toHaveTextContent('badword');
    expect(drawer).toHaveTextContent('setting.growthRecords.sectionApps');
  });

  it('新增缺少 appId/版号时提示且不发请求', async () => {
    render(<GrowthRecordsPage />);
    await screen.findByText('v1.2.0');

    await userEvent.click(screen.getByTestId('growth-records-add'));
    await userEvent.clear(screen.getByTestId('growth-record-version-input'));
    await userEvent.click(screen.getByTestId('growth-record-save'));

    expect(
      await screen.findByText('setting.growthRecords.appIdVersionRequired'),
    ).toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();
  });

  it('快照不是合法 JSON 时本地拦截', async () => {
    render(<GrowthRecordsPage />);
    await screen.findByText('v1.2.0');

    await userEvent.click(screen.getByTestId('growth-records-add'));
    await userEvent.type(
      screen.getByTestId('growth-record-appid-input'),
      'e2e-app-2',
    );
    fireEvent.change(screen.getByTestId('growth-record-snapshot-input'), {
      target: { value: '{not-json' },
    });
    await userEvent.click(screen.getByTestId('growth-record-save'));

    expect(
      await screen.findByText('setting.growthRecords.snapshotInvalid'),
    ).toBeInTheDocument();
    expect(createMock).not.toHaveBeenCalled();
  });
});
