/**
 * 审核面板「单条记录详情」测试（UIG-U10）。
 *
 * 覆盖：点详情请求 `GET /annotations/records/:id` 并展示完整内容；错误消息透出。
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

jest.mock('react-i18next', () => {
  const t = (k: string, opts?: Record<string, unknown>) => {
    if (opts && typeof opts.defaultValue === 'string') return opts.defaultValue;
    return k;
  };
  return { useTranslation: () => ({ t }) };
});

jest.mock('../api', () => {
  const actual = jest.requireActual('../api');
  return {
    ...actual,
    listAnnotationRecords: jest.fn(),
    getAnnotationRecord: jest.fn(),
    reviewAnnotationRecord: jest.fn(),
    reviewAnnotationBatch: jest.fn(),
  };
});

import {
  getAnnotationRecord,
  listAnnotationRecords,
} from '../api';
import { AnnotationReviewPanel } from '../components/review-panel';

const listMock = listAnnotationRecords as jest.MockedFunction<
  typeof listAnnotationRecords
>;
const detailMock = getAnnotationRecord as jest.MockedFunction<
  typeof getAnnotationRecord
>;

const recordView = {
  id: 11,
  itemId: 5,
  seq: 5,
  annotatorId: 'e2e-ann1',
  payload: '{"answer":"e2e 完整标注"}',
  status: 'submitted',
  round: 1,
  submittedAt: '2026-12-08T10:00:00Z',
  contentPrompt: 'e2e-题目',
};

beforeEach(() => {
  jest.clearAllMocks();
  listMock.mockResolvedValue({
    items: [recordView],
    nextCursor: '',
    hasMore: false,
  } as never);
});

describe('标注记录详情', () => {
  it('点详情拉取单条记录并展示完整内容', async () => {
    detailMock.mockResolvedValue({
      id: 11,
      taskId: 2,
      itemId: 5,
      annotatorId: 'e2e-ann1',
      payload: '{"answer":"e2e 完整标注"}',
      status: 'submitted',
      round: 1,
      submittedAt: '2026-12-08T10:00:00Z',
      createdAt: '2026-12-08T10:00:00Z',
    } as never);

    render(<AnnotationReviewPanel taskId={2} />);

    await userEvent.click(
      await screen.findByTestId('annotation-record-detail-11'),
    );

    await waitFor(() => expect(detailMock).toHaveBeenCalledWith(11));
    const drawer = await screen.findByTestId('annotation-record-detail');
    expect(drawer).toHaveTextContent('e2e 完整标注');
    expect(drawer).toHaveTextContent('e2e-ann1');
  });

  it('无权限时展示后端 message', async () => {
    detailMock.mockRejectedValue(new Error('无权访问该条目的标注'));

    render(<AnnotationReviewPanel taskId={2} />);

    await userEvent.click(
      await screen.findByTestId('annotation-record-detail-11'),
    );

    expect(await screen.findByText('无权访问该条目的标注')).toBeInTheDocument();
  });
});
