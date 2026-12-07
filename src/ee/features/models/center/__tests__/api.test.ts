jest.mock('@/utils/authorization-util', () => ({
  getAuthorization: () => 'Bearer test-token',
}));

import {
  createModel,
  createExternalProvider,
  listExternalProviders,
  listModels,
  normalizeModelDashboard,
  normalizeModel,
  normalizeModelStatus,
  summarizeModelUsage,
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

  it('归一化模型概览资源计数和系统负载', () => {
    const snapshot = normalizeModelDashboard({
      resource_counts: {
        cluster_count: 1,
        worker_count: 10,
        gpu_count: 80,
        model_count: 25,
        model_instance_count: 13,
      },
      system_load: {
        current: { cpu: 2.5, ram: 6.1, gpu: 5.2, vram: 48.5 },
        history: {
          cpu: [{ timestamp: 100, value: 2 }],
          ram: [{ timestamp: 100, value: 6 }],
          gpu: [{ timestamp: 100, value: 5 }],
          vram: [{ timestamp: 100, value: 48 }],
        },
      },
    });

    expect(snapshot.resourceCounts).toEqual({
      clusterCount: 1,
      workerCount: 10,
      gpuCount: 80,
      modelCount: 25,
      modelInstanceCount: 13,
    });
    expect(snapshot.systemLoad.current).toEqual({
      cpu: 2.5,
      ram: 6.1,
      gpu: 5.2,
      vram: 48.5,
    });
    expect(snapshot.systemLoad.history.vram).toEqual([
      { timestamp: 100, value: 48 },
    ]);
  });

  it('按最近 30 天聚合模型和用户 Token，不重复计算缓存 Token', () => {
    const now = new Date('2026-12-05T12:00:00');
    const summary = summarizeModelUsage(
      {
        items: [
          {
            date: '2026-12-05',
            model_name: 'Qwen3',
            user_name: 'cyz',
            prompt_token_count: 100,
            completion_token_count: 20,
            prompt_cached_token_count: 60,
            request_count: 2,
          },
          {
            date: '2026-12-04',
            model_name: 'Qwen3',
            user_name: 'tkk',
            prompt_token_count: 50,
            completion_token_count: 10,
            request_count: 1,
          },
          {
            date: '2026-12-03',
            model_name: 'Qwen3.8',
            user_name: 'cyz',
            prompt_token_count: 200,
            completion_token_count: 30,
            request_count: 3,
          },
          {
            date: '2026-10-01',
            model_name: 'Expired',
            user_name: 'old',
            prompt_token_count: 999,
            completion_token_count: 999,
          },
        ],
      },
      now,
      30,
    );

    expect(summary.modelUsage).toEqual([
      { name: 'Qwen3.8', value: 230 },
      { name: 'Qwen3', value: 180 },
    ]);
    expect(summary.userUsage).toEqual([
      { name: 'cyz', value: 350 },
      { name: 'tkk', value: 60 },
    ]);
    expect(summary.totalTokens).toBe(410);
    expect(summary.requestCount).toBe(6);
    expect(summary.recordCount).toBe(3);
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

  it('只读推理模型列表仍执行状态筛选', async () => {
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

    const result = await listModels({ status: 'offline' });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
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
