/**
 * 敏感词管理页（用户设置）组件测试。
 *
 * 覆盖：列表渲染、搜索防抖、新增校验、启停、导入类型校验（UIG-U1/U2/U3）。
 * 全部 mock 客户端，不发真实请求（R3）。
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

jest.mock('@/ee/features/policies/api', () => ({
  listSensitiveWords: jest.fn(),
  addSensitiveWords: jest.fn(),
  deleteSensitiveWords: jest.fn(),
  setSensitiveWordEnabled: jest.fn(),
  importSensitiveWords: jest.fn(),
  downloadSensitiveWordsTemplate: jest.fn(() => Promise.resolve()),
  downloadSensitiveWordsExport: jest.fn(() => Promise.resolve()),
  readApiMessage: (_e: unknown, fallback: string) => fallback,
  readApiStatus: () => undefined,
}));

import {
  downloadSensitiveWordsExport,
  importSensitiveWords,
  listSensitiveWords,
  setSensitiveWordEnabled,
} from '@/ee/features/policies/api';
import SensitiveWordsPage from '../index';

const listMock = listSensitiveWords as jest.MockedFunction<
  typeof listSensitiveWords
>;
const toggleMock = setSensitiveWordEnabled as jest.MockedFunction<
  typeof setSensitiveWordEnabled
>;
const importMock = importSensitiveWords as jest.MockedFunction<
  typeof importSensitiveWords
>;
const exportMock = downloadSensitiveWordsExport as jest.MockedFunction<
  typeof downloadSensitiveWordsExport
>;

const row = {
  id: 1,
  word: 'e2e-敏感词',
  category: 'default',
  enabled: true,
  createdBy: 'e2e-admin',
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  listMock.mockResolvedValue({
    items: [row],
    hasMore: false,
    nextCursor: '',
    total: 1,
  } as never);
});

describe('敏感词管理页', () => {
  it('首屏请求列表并渲染表头与数据', async () => {
    render(<SensitiveWordsPage />);

    expect(await screen.findByText('e2e-敏感词')).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledWith(
      expect.objectContaining({ limit: 100 }),
    );
    expect(
      screen.getByText('setting.sensitiveWords.colWord'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('setting.sensitiveWords.colCreatedAt'),
    ).toBeInTheDocument();
  });

  it('搜索输入防抖后带 keyword 重新请求', async () => {
    render(<SensitiveWordsPage />);
    await screen.findByText('e2e-敏感词');

    fireEvent.change(screen.getByTestId('sensitive-words-search'), {
      target: { value: 'e2e' },
    });

    await waitFor(
      () =>
        expect(listMock).toHaveBeenCalledWith(
          expect.objectContaining({ keyword: 'e2e' }),
        ),
      { timeout: 3000 },
    );
  });

  it('新增弹窗未填写敏感词时不发请求并提示', async () => {
    render(<SensitiveWordsPage />);
    await screen.findByText('e2e-敏感词');

    await userEvent.click(screen.getByTestId('sensitive-words-add'));
    await userEvent.click(screen.getByTestId('sensitive-word-save'));

    expect(
      await screen.findByText('setting.sensitiveWords.wordRequired'),
    ).toBeInTheDocument();
    expect(listMock).toHaveBeenCalledTimes(1);
  });

  it('启停按行调用 PATCH 并回写本地状态', async () => {
    toggleMock.mockResolvedValue({ id: 1, enabled: false } as never);
    render(<SensitiveWordsPage />);
    await screen.findByText('e2e-敏感词');

    await userEvent.click(screen.getByTestId('sensitive-word-toggle-1'));

    await waitFor(() => expect(toggleMock).toHaveBeenCalledWith(1, false));
    expect(
      await screen.findByText('setting.sensitiveWords.disabled'),
    ).toBeInTheDocument();
  });

  it('导入非 CSV 文件在本地拦截且不发请求', async () => {
    render(<SensitiveWordsPage />);
    await screen.findByText('e2e-敏感词');

    const input = screen.getByTestId('sensitive-words-import-input');
    const file = new File(['a,b'], 'words.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(
      await screen.findByText('setting.sensitiveWords.importInvalidType'),
    ).toBeInTheDocument();
    expect(importMock).not.toHaveBeenCalled();
  });

  it('导出失败时页面内提示，不导航到错误响应', async () => {
    exportMock.mockRejectedValueOnce(new Error('forbidden'));
    render(<SensitiveWordsPage />);
    await screen.findByText('e2e-敏感词');

    await userEvent.click(screen.getByTestId('sensitive-words-export'));

    expect(
      await screen.findByTestId('sensitive-words-error'),
    ).toHaveTextContent('forbidden');
    expect(exportMock).toHaveBeenCalled();
  });
});
