/**
 * 自动标注弹窗组件测试。
 *
 * 覆盖：必填校验、覆盖二次确认、成功提交参数与结果分类（UIG-U9）。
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

jest.mock('../auto-annotate-api', () => ({
  listAutoAnnotateModels: jest.fn(),
  generateAutoAnnotation: jest.fn(),
}));

import { generateAutoAnnotation } from '../auto-annotate-api';
import { AutoAnnotateDialog } from '../components/auto-annotate-dialog';

const generateMock = generateAutoAnnotation as jest.MockedFunction<
  typeof generateAutoAnnotation
>;

const models = [{ id: 'qwen-7b', provider: 'local' }];

function renderDialog(chunkIds: string[] = ['c1', 'c2']) {
  return render(
    <AutoAnnotateDialog
      open
      onOpenChange={() => undefined}
      datasetId="ds-1"
      documentId="doc-1"
      chunkIds={chunkIds}
      models={models}
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  generateMock.mockResolvedValue({
    generated: [{ chunkId: 'c1', modelId: 'qwen-7b', generatedAt: 'now' }],
    skipped: [{ chunkId: 'c2', reason: 'has-answer' }],
    failed: [],
  } as never);
});

// jsdom 缺少 Pointer Capture API，避免组件库内部报错。
beforeAll(() => {
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

function pickModel(modelId: string) {
  fireEvent.change(screen.getByTestId('auto-annotate-model'), {
    target: { value: modelId },
  });
}

describe('自动标注弹窗', () => {
  it('未选择分段时提示且不发请求', async () => {
    renderDialog([]);

    await userEvent.click(screen.getByTestId('auto-annotate-submit'));

    expect(
      await screen.findByText('data.annotations.autoAnnotate.selectChunks'),
    ).toBeInTheDocument();
    expect(generateMock).not.toHaveBeenCalled();
  });

  it('未选择模型时提示且不发请求', async () => {
    renderDialog();

    await userEvent.click(screen.getByTestId('auto-annotate-submit'));

    expect(
      await screen.findByText('data.annotations.autoAnnotate.selectModel'),
    ).toBeInTheDocument();
    expect(generateMock).not.toHaveBeenCalled();
  });

  it('选择覆盖但未勾选二次确认时拦截', async () => {
    renderDialog();

    await pickModel('qwen-7b');
    fireEvent.change(screen.getByTestId('auto-annotate-conflict'), {
      target: { value: 'overwrite' },
    });
    await userEvent.click(screen.getByTestId('auto-annotate-submit'));

    expect(
      await screen.findByText('data.annotations.autoAnnotate.forceRequired'),
    ).toBeInTheDocument();
    expect(generateMock).not.toHaveBeenCalled();
  });

  it('提交完整参数并展示分类计数', async () => {
    renderDialog();

    await pickModel('qwen-7b');
    await userEvent.click(screen.getByTestId('auto-annotate-submit'));

    await waitFor(() =>
      expect(generateMock).toHaveBeenCalledWith({
        datasetId: 'ds-1',
        documentId: 'doc-1',
        chunkIds: ['c1', 'c2'],
        modelId: 'qwen-7b',
        onConflict: 'skip',
        force: false,
      }),
    );
    const result = await screen.findByTestId('auto-annotate-result');
    expect(result).toHaveTextContent('has-answer');
  });
});
