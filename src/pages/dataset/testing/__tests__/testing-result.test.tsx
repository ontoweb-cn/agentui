// TestingResult：知识检索测试结果面板。锁 F-GRR-02/04：
// - doc_aggs 为对象（旧/镜像形状 `{}`）时不抛 `p.map is not a function`，筛选列表为空；
// - doc_aggs 为数组契约时，右上角筛选弹层列出文档名；
// - 片段正文读 `content`（rag-go/Python 契约），`<em>` 高亮保留、脚本被净化；
// - 旧字段 `content_with_weight`/`chunk_id` 仍能回退渲染。

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TestingResult } from '../testing-result';

// Radix Popover 内部 use-size 依赖 ResizeObserver（jsdom 未实现）。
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

const renderResult = (data: Record<string, any>) =>
  render(
    <TestingResult
      data={data as any}
      loading={false}
      filterValue={{}}
      handleFilterSubmit={jest.fn()}
    />,
  );

const baseChunk = (overrides: Record<string, any> = {}) => ({
  id: 'c-1',
  content: 'alpha <em>beta</em> gamma',
  document_id: 'doc-1',
  document_keyword: 'a.pdf',
  dataset_id: 'kb-1',
  similarity: 0.9,
  term_similarity: 0.8,
  vector_similarity: 0.7,
  ...overrides,
});

describe('TestingResult 检索结果面板', () => {
  it('旧形状 doc_aggs={} 不崩溃且不渲染文档筛选项', () => {
    expect(() =>
      renderResult({
        chunks: [],
        doc_aggs: {},
        total: 0,
        isRuned: true,
      }),
    ).not.toThrow();
    expect(screen.getByText('Total: 0')).toBeInTheDocument();
  });

  it('doc_aggs 数组契约：筛选弹层列出命中文档', async () => {
    const user = userEvent.setup();
    renderResult({
      chunks: [baseChunk()],
      doc_aggs: [{ doc_name: 'a.pdf', doc_id: 'doc-1', count: 3 }],
      total: 3,
      isRuned: true,
    });

    const buttons = screen.getAllByRole('button');
    await user.click(buttons[0]);
    await waitFor(() => {
      expect(screen.getByText('a.pdf')).toBeInTheDocument();
    });
  });

  it('旧对象形状 doc_aggs（非空）也走 Object.values 归一：筛选弹层列出文档', async () => {
    const user = userEvent.setup();
    renderResult({
      chunks: [baseChunk()],
      doc_aggs: {
        'legacy.pdf': { doc_name: 'legacy.pdf', doc_id: 'doc-9', count: 2 },
      },
      total: 2,
      isRuned: true,
    });

    const buttons = screen.getAllByRole('button');
    await user.click(buttons[0]);
    await waitFor(() => {
      expect(screen.getByText('legacy.pdf')).toBeInTheDocument();
    });
  });

  it('片段正文读 content 并净化高亮标记（脚本被移除）', () => {
    renderResult({
      chunks: [
        baseChunk({
          content: 'alpha <em>beta</em> gamma<script>alert("xss")</script>',
        }),
      ],
      doc_aggs: [],
      total: 1,
      isRuned: true,
    });

    const html = document.body.innerHTML;
    expect(html).toContain('<em>beta</em>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('alpha');
  });

  it('旧字段 content_with_weight / chunk_id 仍可回退渲染', () => {
    renderResult({
      chunks: [
        {
          chunk_id: 'legacy-1',
          content_with_weight: 'legacy body text',
          similarity: 0.5,
          term_similarity: 0.4,
          vector_similarity: 0.3,
        },
      ],
      doc_aggs: [],
      total: 1,
      isRuned: true,
    });
    expect(screen.getByText('legacy body text')).toBeInTheDocument();
  });
});
