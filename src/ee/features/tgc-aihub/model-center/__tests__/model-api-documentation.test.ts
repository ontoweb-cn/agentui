// 模型 API 文档解析的最小契约：默认值与脏数据回落。
import { readModelApiDocument } from '../components/model-api-documentation';

describe('readModelApiDocument', () => {
  it('缺省时回落到 chat/completions 并注入模型 ID', () => {
    const doc = readModelApiDocument(undefined, 'qwen-7b');

    expect(doc.url).toBe('/v1/chat/completions');
    expect(doc.method).toBe('POST');
    expect(doc.contentType).toBe('application/json');
    expect(doc.requestParameters[0]).toMatchObject({
      name: 'model',
      type: 'string',
      required: true,
      defaultValue: 'qwen-7b',
    });
  });

  it('读取 meta.api_document 的自定义接口', () => {
    const doc = readModelApiDocument(
      {
        api_document: {
          url: '/v1/embeddings',
          method: 'GET',
          contentType: 'application/json',
        },
      },
      'm1',
    );

    expect(doc.url).toBe('/v1/embeddings');
    expect(doc.method).toBe('GET');
  });

  it('非法值回落到默认，不抛错', () => {
    const doc = readModelApiDocument(
      { apiDocument: { url: '   ', method: 'DELETE' } },
      'm2',
    );

    expect(doc.url).toBe('/v1/chat/completions');
    expect(doc.method).toBe('POST');
  });
});
