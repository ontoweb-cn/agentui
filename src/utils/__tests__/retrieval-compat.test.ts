// retrieval-compat：检索响应字段兼容归一（F-GFU-01）。
// rag-go / Python 契约返回 id/content/document_id/document_keyword 等字段，
// 既有页面还读 chunk_id/content_with_weight/doc_id/docnm_kwd 等旧别名；本模块
// 在响应出口双向补齐，并保证 doc_aggs 恒为数组（旧对象形状取 Object.values）。

import {
  chunkContent,
  chunkDocumentId,
  chunkDocumentName,
  chunkKey,
  normalizeDocAggs,
  normalizeRetrievalChunk,
  normalizeRetrievalEnvelope,
  sanitizeChunkContent,
} from '../retrieval-compat';

const newShapeChunk = {
  id: 'c-1',
  content: 'alpha <em>beta</em>',
  document_id: 'doc-1',
  document_keyword: 'a.pdf',
  dataset_id: 'kb-1',
  image_id: 'img-1',
  important_keywords: ['k1'],
  tag_kwd: ['t1'],
  similarity: 0.9,
  term_similarity: 0.8,
  vector_similarity: 0.7,
  positions: [[1, 0, 0, 0, 0]],
};

describe('normalizeRetrievalChunk', () => {
  it('新契约形状：补齐旧别名（页面旧字段读法不再空白）', () => {
    const out = normalizeRetrievalChunk(newShapeChunk);
    expect(out.id).toBe('c-1');
    expect(out.chunk_id).toBe('c-1');
    expect(out.content).toBe('alpha <em>beta</em>');
    expect(out.content_with_weight).toBe('alpha <em>beta</em>');
    expect(out.document_id).toBe('doc-1');
    expect(out.doc_id).toBe('doc-1');
    expect(out.document_keyword).toBe('a.pdf');
    expect(out.docnm_kwd).toBe('a.pdf');
    expect(out.doc_name).toBe('a.pdf');
    expect(out.document_name).toBe('a.pdf');
    expect(out.dataset_id).toBe('kb-1');
    expect(out.kb_id).toBe('kb-1');
    expect(out.image_id).toBe('img-1');
    expect(out.img_id).toBe('img-1');
    expect(out.important_keywords).toEqual(['k1']);
    expect(out.important_kwd).toEqual(['k1']);
    // 其余字段原样保留
    expect(out.similarity).toBe(0.9);
    expect(out.tag_kwd).toEqual(['t1']);
  });

  it('旧形状：保留旧值并补齐契约字段；空串不覆盖有值的一侧', () => {
    const legacy = {
      chunk_id: 'c-old',
      content_with_weight: 'legacy body',
      doc_id: 'doc-old',
      docnm_kwd: 'old.pdf',
      kb_id: 'kb-old',
      img_id: 'img-old',
      important_kwd: ['old'],
      similarity: 0.5,
    };
    const out = normalizeRetrievalChunk(legacy);
    expect(out.id).toBe('c-old');
    expect(out.content).toBe('legacy body');
    expect(out.document_id).toBe('doc-old');
    expect(out.document_keyword).toBe('old.pdf');
    expect(out.dataset_id).toBe('kb-old');
    expect(out.image_id).toBe('img-old');
    expect(out.important_keywords).toEqual(['old']);
    // 空串回退：content 为空串时取 content_with_weight
    const emptyNew = normalizeRetrievalChunk({
      id: 'c-2',
      content: '',
      content_with_weight: 'legacy body 2',
      document_keyword: '',
      docnm_kwd: 'fallback.pdf',
    });
    expect(emptyNew.content).toBe('legacy body 2');
    expect(emptyNew.content_with_weight).toBe('legacy body 2');
    expect(emptyNew.document_keyword).toBe('fallback.pdf');
    expect(emptyNew.docnm_kwd).toBe('fallback.pdf');
  });

  it('读取 helper：契约字段优先、旧字段回退', () => {
    expect(chunkContent(newShapeChunk)).toBe('alpha <em>beta</em>');
    expect(chunkContent({ content_with_weight: 'x' })).toBe('x');
    expect(chunkContent({ content: '', content_with_weight: 'x' })).toBe('x');
    expect(chunkContent(undefined)).toBe('');
    expect(chunkDocumentId(newShapeChunk)).toBe('doc-1');
    expect(chunkDocumentId({ doc_id: 'd' })).toBe('d');
    expect(chunkDocumentName(newShapeChunk)).toBe('a.pdf');
    expect(chunkDocumentName({ docnm_kwd: 'n.pdf' })).toBe('n.pdf');
    expect(chunkDocumentName({ document_name: 'dn.pdf' })).toBe('dn.pdf');
    expect(chunkKey(newShapeChunk)).toBe('c-1');
    expect(chunkKey({ chunk_id: 'ck' })).toBe('ck');
    expect(chunkKey({}, 'fallback')).toBe('fallback');
  });
});

describe('normalizeDocAggs / normalizeRetrievalEnvelope', () => {
  it('doc_aggs 归一：数组逐项归一 / 对象取 values / 其它空数组；条目别名补齐', () => {
    const list = [{ doc_name: 'a.pdf', doc_id: 'd1', count: 2 }];
    expect(normalizeDocAggs(list)).toEqual(list);
    expect(
      normalizeDocAggs({
        'a.pdf': { doc_name: 'a.pdf', doc_id: 'd1', count: 2 },
      }),
    ).toEqual(list);
    // 条目字段别名：document_id/document_name/document_keyword → doc_id/doc_name
    expect(
      normalizeDocAggs([
        { document_id: 'd2', document_name: 'b.pdf', count: 1 },
      ]),
    ).toEqual([
      {
        document_id: 'd2',
        document_name: 'b.pdf',
        doc_id: 'd2',
        doc_name: 'b.pdf',
        count: 1,
      },
    ]);
    expect(normalizeDocAggs(undefined)).toEqual([]);
    expect(normalizeDocAggs(null)).toEqual([]);
    expect(normalizeDocAggs('bogus')).toEqual([]);
    // Q7: 对象形状里的 null 条目不能抛异常
    expect(() => normalizeDocAggs({ a: null })).not.toThrow();
    expect(normalizeDocAggs({ a: null })).toEqual([null]);
  });

  it('成功信封：chunks 归一 + doc_aggs 数组化；其余字段与消息保持', () => {
    const body = {
      code: 0,
      message: '',
      data: {
        chunks: [newShapeChunk],
        doc_aggs: { 'a.pdf': { doc_name: 'a.pdf', doc_id: 'doc-1', count: 3 } },
        total: 3,
        degraded: false,
      },
    };
    const out = normalizeRetrievalEnvelope(body);
    expect(out.code).toBe(0);
    expect(out.data.total).toBe(3);
    expect(out.data.degraded).toBe(false);
    expect(Array.isArray(out.data.doc_aggs)).toBe(true);
    expect(out.data.doc_aggs).toEqual([
      { doc_name: 'a.pdf', doc_id: 'doc-1', count: 3 },
    ]);
    expect(out.data.chunks[0].content_with_weight).toBe('alpha <em>beta</em>');
    expect(out.data.chunks[0].docnm_kwd).toBe('a.pdf');
    // 输入不可变
    expect(body.data.chunks[0]).not.toHaveProperty('content_with_weight');
  });

  it('非成功信封 / 非对象 data 原样返回', () => {
    const err = {
      code: 102,
      message: 'Internal server error',
      data: { chunks: [] },
    };
    expect(normalizeRetrievalEnvelope(err)).toBe(err);
    const weird = { code: 0, message: '', data: null };
    expect(normalizeRetrievalEnvelope(weird)).toBe(weird);
    expect(normalizeRetrievalEnvelope(undefined as any)).toBeUndefined();
  });
});

describe('sanitizeChunkContent（S1：不可信文档内容进入 rehypeRaw 前净化）', () => {
  it('保留 <em> 高亮，移除脚本 / iframe(srcdoc) / 事件属性', () => {
    const out = sanitizeChunkContent({
      content:
        'alpha <em>beta</em> <script>alert(1)</script>' +
        '<iframe srcdoc="<script>alert(2)</script>"></iframe>' +
        '<img src="x" onerror="alert(3)">',
    });
    expect(out).toContain('<em>beta</em>');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<iframe');
    expect(out).not.toContain('srcdoc');
    expect(out).not.toContain('onerror');
  });

  it('旧字段 content_with_weight 同样净化；空输入返回空串', () => {
    const out = sanitizeChunkContent({
      content_with_weight: 'ok <em>x</em><script>bad()</script>',
    });
    expect(out).toContain('<em>x</em>');
    expect(out).not.toContain('script');
    expect(sanitizeChunkContent(undefined)).toBe('');
    expect(sanitizeChunkContent({})).toBe('');
  });
});
