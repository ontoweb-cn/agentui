jest.mock('@/utils/authorization-util', () => ({
  getAuthorization: () => 'Bearer test-token',
}));

import {
  createModel,
  createExternalProvider,
  listExternalProviders,
  listModels,
  normalizeModel,
  normalizeModelStatus,
  updateModel,
} from '../api';

describe('模型中心 AIStack 适配层', () => {
  const fetchMock = jest.fn();
  const jsonResponse = (body: unknown, status = 200) =>
    ({
      ok: status >= 200 && status < 300,
      status,
      statusText: status === 200 ? 'OK' : 'Error',
      text: async () => JSON.stringify(body),
    }) as Response;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it('归一化模型状态', () => {
    expect(normalizeModelStatus('ready')).toBe('online');
    expect(normalizeModelStatus('provisioning')).toBe('building');
    expect(normalizeModelStatus('error')).toBe('failed');
    expect(normalizeModelStatus('private')).toBe('unpublished');
  });

  it('归一化 AIStack 模型列表字段', () => {
    const model = normalizeModel({
      id: 7,
      name: 'qwen-test',
      state: 'ready',
      meta: {
        description: 'test model',
        context_length: 32768,
      },
      categories: [{ name: 'llm' }],
      tags: ['chat'],
    });

    expect(model).toMatchObject({
      id: '7',
      name: 'qwen-test',
      description: 'test model',
      status: 'online',
      contextLength: 32768,
      tags: ['chat', 'llm'],
    });
  });

  it('列表请求携带筛选参数并映射响应', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        items: [{ id: 'm1', name: 'Model One', state: 'running' }],
      }),
    );

    const models = await listModels({
      keyword: 'qwen',
      status: 'online',
      tags: ['llm', 'chat'],
      page: 2,
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/bff/aistack/v2/models?'),
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(String(fetchMock.mock.calls[0][0])).toContain('search=qwen');
    expect(String(fetchMock.mock.calls[0][0])).toContain('state=ready');
    expect(String(fetchMock.mock.calls[0][0])).toContain('categories=llm');
    expect(String(fetchMock.mock.calls[0][0])).toContain('categories=chat');
    expect(String(fetchMock.mock.calls[0][0])).toContain('perPage=24');
    expect(models.items[0]).toMatchObject({ id: 'm1', status: 'online' });
  });

  it('创建模型使用 POST 并保留来源信息', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 'm2', name: 'New Model' }));

    await createModel({
      name: 'New Model',
      version: 'v1',
      source: 'huggingface',
      sourceRef: 'Qwen/Qwen2.5',
      tags: ['llm'],
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({
      name: 'New Model',
      source: 'huggingface',
      huggingface_repo_id: 'Qwen/Qwen2.5',
      categories: ['llm'],
      meta: {
        version: 'v1',
      },
    });
  });

  it('读取并归一化外部 Provider 模型', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        items: [
          {
            id: 9,
            name: 'OpenAI',
            config: {
              type: 'openai',
              openaiCustomUrl: 'https://api.example.test/v1',
            },
            models: [{ name: 'gpt-4o-mini', category: 'llm' }],
          },
        ],
      }),
    );

    const providers = await listExternalProviders();

    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/api/bff/aistack/v2/model-providers?',
    );
    expect(providers[0]).toMatchObject({
      id: '9',
      name: 'OpenAI',
      providerType: 'openai',
      baseUrl: 'https://api.example.test/v1',
    });
    expect(providers[0].models[0]).toEqual({
      name: 'gpt-4o-mini',
      category: 'llm',
    });
  });

  it('外部模型按 Provider 契约创建', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: 10,
        name: 'DeepSeek',
        config: { type: 'openai' },
        models: [{ name: 'deepseek-chat', category: 'llm' }],
      }),
    );

    await createExternalProvider({
      providerName: 'DeepSeek',
      modelName: 'deepseek-chat',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'secret',
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({
      name: 'DeepSeek',
      config: {
        type: 'openai',
        openaiCustomUrl: 'https://api.deepseek.com/v1',
      },
      models: [{ name: 'deepseek-chat', category: 'llm' }],
      api_tokens: [{ input: 'secret' }],
    });
  });

  it('管理面 403 时回退到只读推理模型列表', async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: 403,
            message:
              'API key does not have permission to access management features',
          },
          403,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          object: 'list',
          data: [
            {
              id: 'Qwen3-30B-A3B-Instruct-2507',
              object: 'model',
              owned_by: 'gpustack',
            },
          ],
        }),
      );

    const result = await listModels({ keyword: 'qwen3' });

    expect(String(fetchMock.mock.calls[1][0])).toContain(
      '/api/bff/aistack/v1/models',
    );
    expect(result.items[0]).toMatchObject({
      id: 'Qwen3-30B-A3B-Instruct-2507',
      name: 'Qwen3-30B-A3B-Instruct-2507',
      status: 'online',
      source: 'AIStack inference',
      readOnly: true,
    });
    expect(result.readOnly).toBe(true);
  });

  it('模型更新按 ModelUpdate 契约映射字段', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ id: 4, name: 'Updated Model', source: 'huggingface' }),
    );

    await updateModel('4', {
      name: 'Updated Model',
      source: 'huggingface',
      sourceRef: 'Qwen/Qwen2.5',
      version: 'v2',
      contextLength: 8192,
      description: 'updated',
      tags: ['llm'],
    });

    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('PUT');
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/api/bff/aistack/v2/models/4',
    );
    expect(JSON.parse(String(init.body))).toEqual({
      source: 'huggingface',
      huggingface_repo_id: 'Qwen/Qwen2.5',
      name: 'Updated Model',
      description: 'updated',
      categories: ['llm'],
      meta: {
        version: 'v2',
        context_length: 8192,
      },
    });
  });
});
