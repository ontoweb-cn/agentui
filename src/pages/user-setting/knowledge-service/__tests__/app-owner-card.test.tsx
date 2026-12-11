import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AppOwnerCard from '../app-owner-card';

const mockGetState = jest.fn();
const mockSave = jest.fn();
const mockProbe = jest.fn();
const mockSetToken = jest.fn();

jest.mock('@/ee/features/app-owner/api', () => ({
  getAppOwnerState: () => mockGetState(),
  saveAppOwner: (payload: unknown) => mockSave(payload),
  probeAppOwner: (payload: unknown) => mockProbe(payload),
  setAppOwnerToken: (token: string, clear?: boolean) =>
    mockSetToken(token, clear),
  readAppOwnerErrorMessage: (error: unknown, fallback: string) =>
    (error as { response?: { data?: { message?: string } } })?.response?.data
      ?.message ?? fallback,
  readAppOwnerErrorCode: () => undefined,
  readAppOwnerStatus: (error: unknown) =>
    (error as { status?: number; response?: { status?: number } })?.status ??
    (error as { response?: { status?: number } })?.response?.status,
}));

// 客户端已改为直接返回 data（不经 axios 信封），测试夹具同步为裸对象。
const envelope = (data: unknown) => data;

const state = (overrides: Record<string, unknown> = {}) => ({
  baseUrl: 'http://kb-app:9380',
  baseSource: 'env',
  tokenConfigured: true,
  tokenSource: 'env',
  enabled: false,
  reachable: true,
  ...overrides,
});

beforeEach(() => {
  mockGetState.mockReset();
  mockSave.mockReset();
  mockProbe.mockReset();
  mockSetToken.mockReset();
});

describe('AppOwnerCard', () => {
  it('渲染状态：地址/凭证/开关与来源', async () => {
    mockGetState.mockResolvedValueOnce(envelope(state()));

    render(<AppOwnerCard />);

    expect(
      await screen.findByTestId('app-owner-base-status'),
    ).toHaveTextContent('http://kb-app:9380');
    expect(screen.getByTestId('app-owner-base-status')).toHaveTextContent(
      'environment',
    );
    expect(screen.getByTestId('app-owner-token-status')).toHaveTextContent(
      'Configured',
    );
    expect(screen.getByTestId('app-owner-enabled-status')).toHaveTextContent(
      'Off',
    );
  });

  it('403 时只显示无权限提示', async () => {
    mockGetState.mockRejectedValueOnce({ response: { status: 403, data: {} } });

    render(<AppOwnerCard />);

    expect(
      await screen.findByTestId('app-owner-forbidden'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('app-owner-card')).not.toBeInTheDocument();
  });

  it('两次探测通过且 owner 不同前，开关不可勾选', async () => {
    mockGetState.mockResolvedValueOnce(envelope(state()));
    mockProbe
      .mockResolvedValueOnce(
        envelope({
          agentId: 'a1',
          memberId: 'm1',
          reachable: true,
          ownerUserId: 'm1',
          matchesCaller: true,
        }),
      )
      .mockResolvedValueOnce(
        envelope({
          agentId: 'a2',
          memberId: 'm2',
          reachable: true,
          ownerUserId: 'm2',
          matchesCaller: true,
        }),
      );

    render(<AppOwnerCard />);
    await screen.findByTestId('app-owner-card');

    const checkbox = screen.getByTestId('app-owner-enabled-checkbox');
    expect(checkbox).toBeDisabled();

    fireEvent.change(screen.getByLabelText('Application id (A)'), {
      target: { value: 'a1' },
    });
    fireEvent.change(screen.getByLabelText('Creator member id (A)'), {
      target: { value: 'm1' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Probe' })[0]);
    await screen.findByTestId('app-owner-probe-a-result');

    fireEvent.change(screen.getByLabelText('Application id (B)'), {
      target: { value: 'a2' },
    });
    fireEvent.change(screen.getByLabelText('Creator member id (B)'), {
      target: { value: 'm2' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Probe' })[1]);
    await screen.findByTestId('app-owner-probe-b-result');

    await waitFor(() =>
      expect(screen.getByTestId('app-owner-enabled-checkbox')).toBeEnabled(),
    );
  });

  it('两次探测返回同一创建者时提示共享租户并保持禁用', async () => {
    mockGetState.mockResolvedValueOnce(envelope(state()));
    mockProbe
      .mockResolvedValueOnce(
        envelope({
          agentId: 'a1',
          memberId: 'm1',
          reachable: true,
          ownerUserId: 'same',
          matchesCaller: true,
        }),
      )
      .mockResolvedValueOnce(
        envelope({
          agentId: 'a2',
          memberId: 'm2',
          reachable: true,
          ownerUserId: 'same',
          matchesCaller: true,
        }),
      );

    render(<AppOwnerCard />);
    await screen.findByTestId('app-owner-card');

    fireEvent.change(screen.getByLabelText('Application id (A)'), {
      target: { value: 'a1' },
    });
    fireEvent.change(screen.getByLabelText('Creator member id (A)'), {
      target: { value: 'm1' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Probe' })[0]);
    await screen.findByTestId('app-owner-probe-a-result');

    fireEvent.change(screen.getByLabelText('Application id (B)'), {
      target: { value: 'a2' },
    });
    fireEvent.change(screen.getByLabelText('Creator member id (B)'), {
      target: { value: 'm2' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Probe' })[1]);
    await screen.findByTestId('app-owner-probe-b-result');

    expect(
      await screen.findByTestId('app-owner-probe-summary'),
    ).toHaveTextContent('same creator');
    expect(screen.getByTestId('app-owner-enabled-checkbox')).toBeDisabled();
  });

  it('开启时提交双探测确认；后端 400 时展示其消息', async () => {
    mockGetState.mockResolvedValueOnce(envelope(state()));
    mockProbe
      .mockResolvedValueOnce(
        envelope({
          agentId: 'a1',
          memberId: 'm1',
          reachable: true,
          ownerUserId: 'm1',
          matchesCaller: true,
        }),
      )
      .mockResolvedValueOnce(
        envelope({
          agentId: 'a2',
          memberId: 'm2',
          reachable: true,
          ownerUserId: 'm2',
          matchesCaller: true,
        }),
      );
    mockSave.mockRejectedValueOnce({
      response: {
        status: 400,
        data: { code: 'PROBE_SAME_OWNER', message: 'same owner detected' },
      },
    });

    render(<AppOwnerCard />);
    await screen.findByTestId('app-owner-card');

    fireEvent.change(screen.getByLabelText('Application id (A)'), {
      target: { value: 'a1' },
    });
    fireEvent.change(screen.getByLabelText('Creator member id (A)'), {
      target: { value: 'm1' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Probe' })[0]);
    await screen.findByTestId('app-owner-probe-a-result');
    fireEvent.change(screen.getByLabelText('Application id (B)'), {
      target: { value: 'a2' },
    });
    fireEvent.change(screen.getByLabelText('Creator member id (B)'), {
      target: { value: 'm2' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Probe' })[1]);
    await screen.findByTestId('app-owner-probe-b-result');

    await waitFor(() =>
      expect(screen.getByTestId('app-owner-enabled-checkbox')).toBeEnabled(),
    );
    fireEvent.click(screen.getByTestId('app-owner-enabled-checkbox'));
    fireEvent.click(screen.getByTestId('app-owner-save-button'));

    expect(await screen.findByTestId('app-owner-message')).toHaveTextContent(
      'same owner detected',
    );
    expect(mockSave).toHaveBeenCalledWith({
      baseUrl: 'http://kb-app:9380',
      enabled: true,
      confirm: {
        a: { agentId: 'a1', memberId: 'm1' },
        b: { agentId: 'a2', memberId: 'm2' },
      },
    });
  });

  it('保存凭证后清空输入框且不回显', async () => {
    mockGetState.mockResolvedValueOnce(
      envelope(state({ tokenConfigured: false, tokenSource: 'none' })),
    );
    mockSetToken.mockResolvedValueOnce(
      envelope({
        tokenConfigured: true,
        tokenSource: 'ui',
        warning: 'kept in memory only',
      }),
    );

    render(<AppOwnerCard />);
    await screen.findByTestId('app-owner-card');

    fireEvent.change(screen.getByTestId('app-owner-token-input'), {
      target: { value: 'secret' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[1]);

    await waitFor(() =>
      expect(mockSetToken).toHaveBeenCalledWith('secret', false),
    );
    expect(screen.getByTestId('app-owner-token-input')).toHaveValue('');
    expect(await screen.findByTestId('app-owner-message')).toHaveTextContent(
      'kept in memory only',
    );
  });
});
