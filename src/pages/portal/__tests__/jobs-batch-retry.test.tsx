/**
 * 同步任务 U20 批量重试组件测试（评审 QA-P4-08/09 补齐）：
 * role:admin+校级 才显示按钮；点击先确认（取消不调用）；确认后调用 retryOutboxBatch。
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockMe = {
  person: { id: 1, name: '张三' },
  org_code: 'wust',
  permissions: ['sync:write', 'role:admin'],
  scopes: [{ name: '校级', all: true }],
  pii: { read: false, write: false },
  bound: true,
};

const mockBatch = jest.fn(async (..._args: unknown[]) => ({
  data: { retried: 2, skipped: 1, truncated: false },
  total: null,
  status: 200,
  etag: null,
}));
const mockConfirm = jest.fn(async (..._args: unknown[]) => true);

jest.mock('../hooks', () => ({
  useMe: () => mockMe,
}));

jest.mock('@/components/ui/confirm-dialog', () => ({
  confirmDialog: (...args: unknown[]) => mockConfirm(...args),
}));

const mockT = (key: string) => key;
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: mockT }),
}));

jest.mock('@/services/uid/api', () => ({
  api: {
    jobs: async () => ({
      data: { counts: {}, total: 0, items: [] },
      total: null,
      status: 200,
      etag: null,
    }),
    outbox: async () => ({
      data: [
        {
          id: 5,
          kind: 'user.update',
          subject: 'u1',
          attempts: 1,
          last_error: '',
        },
      ],
      total: null,
      status: 200,
      etag: null,
    }),
    retryOutbox: jest.fn(),
    retryOutboxBatch: (...args: unknown[]) => mockBatch(...args),
  },
  errorMessage: (err: Error) => err.message,
  isApiError: () => false,
  UNAUTHORIZED_EVENT: 'uid:unauthorized',
}));

import JobsPage from '../jobs';

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <JobsPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockBatch.mockClear();
  mockConfirm.mockClear();
});

describe('jobs 批量重试（QA-P4-08/09）', () => {
  it('先确认：取消则不调用；确认后调用 retryOutboxBatch({}) 并显示结果', async () => {
    mockConfirm.mockResolvedValueOnce(false);
    renderPage();
    const button = await screen.findByRole('button', {
      name: 'portal.jobs.retryAllManual',
    });
    // Wait until the manual queue snapshot has loaded (button disables while empty).
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await waitFor(() => expect(mockConfirm).toHaveBeenCalledTimes(1));
    expect(mockBatch).not.toHaveBeenCalled();

    mockConfirm.mockResolvedValueOnce(true);
    fireEvent.click(button);
    await waitFor(() => expect(mockBatch).toHaveBeenCalledWith({}));
    expect(
      await screen.findByTestId('outbox-batch-result'),
    ).toBeInTheDocument();
  });
});
