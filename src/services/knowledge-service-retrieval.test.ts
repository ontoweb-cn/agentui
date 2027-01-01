// knowledge-service 检索响应归一（F-GFU-01 服务出口层）：
// 验证 retrievalTest（/datasets/search）与 retrievalTestShare
// （/searchbots/retrieval_test）都在服务层把信封 {code,message,data} 的 data
// 归一 —— 契约字段补旧别名（content→content_with_weight 等）+ doc_aggs 数组化。
// 纯函数单测在 utils/__tests__/retrieval-compat.test.ts；这里钉住「信封层级」与
// 「两个服务方法都挂了包装」两点，避免纯函数绿而服务层漏包。

const mockPost = jest.fn();
const mockCall = jest.fn();

jest.mock('@/utils/request', () => {
  const fn: any = (...args: any[]) => mockCall(...args);
  fn.post = (...args: any[]) => mockPost(...args);
  fn.get = jest.fn();
  fn.put = jest.fn();
  fn.patch = jest.fn();
  fn.delete = jest.fn();
  return { __esModule: true, default: fn };
});

// register-server 模块顶部 import './next-request'（仅 registerNextServer 用到），
// 这里给个最小桩避免真实实例/拦截器/import.meta 环境参与。
jest.mock('@/utils/next-request', () => ({
  __esModule: true,
  default: jest.fn(),
}));

jest.mock('@/utils/api', () => {
  const api = new Proxy(
    {},
    {
      get: (_target, key) =>
        typeof key === 'string' ? `https://example.test/${key}` : undefined,
    },
  );
  return { __esModule: true, default: api };
});

import kbService from './knowledge-service';

const contractEnvelope = () => ({
  code: 0,
  message: '',
  data: {
    chunks: [
      {
        id: 'c-1',
        content: 'alpha <em>beta</em>',
        document_id: 'doc-1',
        document_keyword: 'a.pdf',
        dataset_id: 'kb-1',
        similarity: 0.9,
        term_similarity: 0.8,
        vector_similarity: 0.7,
      },
    ],
    doc_aggs: { 'a.pdf': { doc_name: 'a.pdf', doc_id: 'doc-1', count: 1 } },
    total: 1,
  },
});

describe('knowledge-service 检索响应归一', () => {
  beforeEach(() => {
    mockPost.mockReset();
    mockCall.mockReset();
  });

  it('retrievalTest：契约形状响应在服务出口补旧别名并把 doc_aggs 转数组', async () => {
    mockPost.mockResolvedValue({ data: contractEnvelope(), response: {} });
    const res = await kbService.retrievalTest({
      kb_id: 'kb-1',
      question: 'q',
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
    const chunk = res.data.data.chunks[0];
    expect(chunk.content).toBe('alpha <em>beta</em>');
    expect(chunk.content_with_weight).toBe('alpha <em>beta</em>');
    expect(chunk.document_keyword).toBe('a.pdf');
    expect(chunk.docnm_kwd).toBe('a.pdf');
    expect(chunk.doc_name).toBe('a.pdf');
    expect(chunk.document_id).toBe('doc-1');
    expect(chunk.doc_id).toBe('doc-1');
    expect(chunk.id).toBe('c-1');
    expect(chunk.chunk_id).toBe('c-1');
    expect(Array.isArray(res.data.data.doc_aggs)).toBe(true);
    expect(res.data.data.doc_aggs).toEqual([
      { doc_name: 'a.pdf', doc_id: 'doc-1', count: 1 },
    ]);
    // 信封其它字段保持
    expect(res.data.code).toBe(0);
    expect(res.data.data.total).toBe(1);
  });

  it('retrievalTestShare：同样在服务出口归一', async () => {
    mockCall.mockResolvedValue({ data: contractEnvelope(), response: {} });
    const res = await kbService.retrievalTestShare({
      kb_id: 'kb-1',
      question: 'q',
    });
    expect(mockCall).toHaveBeenCalledTimes(1);
    expect(res.data.data.chunks[0].content_with_weight).toBe(
      'alpha <em>beta</em>',
    );
    expect(res.data.data.chunks[0].docnm_kwd).toBe('a.pdf');
    expect(Array.isArray(res.data.data.doc_aggs)).toBe(true);
  });

  it('错误信封原样返回（不改写 code/message）', async () => {
    const errBody = {
      code: 102,
      message: 'Internal server error',
      data: { chunks: [], doc_aggs: {} },
    };
    mockPost.mockResolvedValue({ data: errBody, response: {} });
    const res = await kbService.retrievalTest({
      kb_id: 'kb-1',
      question: 'q',
    });
    expect(res.data).toBe(errBody);
    expect(res.data.code).toBe(102);
  });
});
