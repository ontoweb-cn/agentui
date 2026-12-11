/**
 * 访问日志审计页（用户设置）组件测试。
 *
 * 覆盖：列表渲染、时间范围校验、详情抽屉、清理时间必填（UIG-U6/U7）。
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

jest.mock('@/ee/features/access-logs/api', () => ({
  listAccessLogs: jest.fn(),
  getAccessLog: jest.fn(),
  purgeAccessLogs: jest.fn(),
}));

import {
  getAccessLog,
  listAccessLogs,
  purgeAccessLogs,
} from '@/ee/features/access-logs/api';
import AccessLogsPage from '../index';

const listMock = listAccessLogs as jest.MockedFunction<typeof listAccessLogs>;
const detailMock = getAccessLog as jest.MockedFunction<typeof getAccessLog>;
const purgeMock = purgeAccessLogs as jest.MockedFunction<
  typeof purgeAccessLogs
>;

const log = {
  id: 9,
  componentId: 'e2e-comp',
  name: 'e2e-调用',
  startedAt: '2026-12-08T10:00:00Z',
  durationMs: 128,
  status: 'ok' as const,
  request: '{"q":"hello"}',
  response: '{"a":"world"}',
  userId: 'e2e-admin',
};

beforeEach(() => {
  jest.clearAllMocks();
  listMock.mockResolvedValue({
    items: [log],
    hasMore: false,
    nextCursor: '',
    total: 1,
  } as never);
  detailMock.mockResolvedValue(log as never);
});

describe('访问日志页', () => {
  it('列表展示名称/开始时间/时长/状态/请求/响应', async () => {
    render(<AccessLogsPage />);

    expect(await screen.findByText('e2e-调用')).toBeInTheDocument();
    expect(screen.getByText('128 ms')).toBeInTheDocument();
    expect(screen.getByText('{"q":"hello"}')).toBeInTheDocument();
    expect(screen.getByText('{"a":"world"}')).toBeInTheDocument();
    expect(
      screen.getByText('setting.accessLogs.colResponse'),
    ).toBeInTheDocument();
  });

  it('结束时间早于开始时间时本地拦截', async () => {
    render(<AccessLogsPage />);
    await screen.findByText('e2e-调用');

    fireEvent.change(screen.getByTestId('access-logs-from'), {
      target: { value: '2026-12-08T12:00' },
    });
    fireEvent.change(screen.getByTestId('access-logs-to'), {
      target: { value: '2026-12-08T10:00' },
    });

    expect(
      await screen.findByText('setting.accessLogs.rangeInvalid'),
    ).toBeInTheDocument();
    // 非法区间不得把 from/to 一起发给后端
    expect(
      listMock.mock.calls.some(([query]) => {
        const q = query as { from?: string; to?: string } | undefined;
        return Boolean(q?.from && q?.to);
      }),
    ).toBe(false);
  });

  it('详情抽屉展示完整请求与响应', async () => {
    render(<AccessLogsPage />);
    await screen.findByText('e2e-调用');

    await userEvent.click(screen.getByTestId('access-log-view-9'));

    await waitFor(() => expect(detailMock).toHaveBeenCalledWith(9));
    const drawer = await screen.findByTestId('access-log-detail');
    expect(drawer).toHaveTextContent('{"q":"hello"}');
    expect(drawer).toHaveTextContent('{"a":"world"}');
  });

  it('清理未选择时间点时不发请求', async () => {
    render(<AccessLogsPage />);
    await screen.findByText('e2e-调用');

    await userEvent.click(screen.getByTestId('access-logs-purge-open'));
    await userEvent.click(screen.getByTestId('access-logs-purge-confirm'));

    expect(
      await screen.findByText('setting.accessLogs.purgeBeforeRequired'),
    ).toBeInTheDocument();
    expect(purgeMock).not.toHaveBeenCalled();
  });
});
