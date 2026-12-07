jest.mock('@/utils/authorization-util', () => ({
  getAuthorization: () => 'Bearer test-token',
}));

import {
  listCatalogModels,
  normalizeCatalogModel,
} from '../catalog-api';

describe('模型市场目录适配层', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it('把 aihub 资产归一化为模型卡片字段', () => {
    const model = normalizeCatalogModel({
      id: 'asset-1',
      name: 'Qwen/Qwen2.5-7B',
      label: 'Qwen2.5 7B',
      description: 'General model',
      field: 'llm',
      domains: ['nlp', 'chat'],
      spec: {
        max_context_length: 32768,
        repository: 'https://example.test/qwen',
      },
      hardware: {
        arch: 'x86_64',
        accelerator: 'nvidia',
      },
    });

    expect(model).toMatchObject({
      id: 'asset-1',
      catalogId: 'asset-1',
      label: 'Qwen2.5 7B',
      modelType: 'llm',
      contextLength: 32768,
      source: 'intellect-aihub',
    });
    expect(model.tags).toEqual(
      expect.arrayContaining(['llm', 'nlp', 'chat', 'nvidia']),
    );
  });

  it('目录列表请求携带分页、搜索和领域筛选', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () =>
        JSON.stringify({
          items: [{ id: 'a1', name: 'model-a', label: 'Model A' }],
          page: 2,
          page_size: 10,
          total: 11,
        }),
    } as Response);

    const result = await listCatalogModels({
      keyword: 'qwen',
      tags: ['nlp', 'llm'],
      page: 2,
      pageSize: 10,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/bff/aihub/markets/models/all/all?'),
      expect.objectContaining({ credentials: 'include' }),
    );
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('q=qwen');
    expect(url).toContain('domains=nlp%2Cllm');
    expect(url).toContain('page=2');
    expect(url).toContain('page_size=10');
    expect(result).toMatchObject({
      total: 11,
      totalPages: 2,
    });
  });
});
