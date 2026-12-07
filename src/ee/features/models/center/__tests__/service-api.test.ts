import {
  asStringList,
  compactProviderModels,
  normalizeCacheService,
  normalizeDeploymentInstance,
  normalizeDeploymentModel,
  normalizeInferenceBackend,
  normalizeModelRoute,
  normalizeModelRouteTarget,
  normalizePage,
  normalizeServiceProvider,
} from '../service-api/normalize';

describe('模型管理服务数据归一化', () => {
  it('兼容 items、data 数组和分页信息', () => {
    const page = normalizePage(
      {
        data: [{ id: 1 }, { id: 2 }],
        pagination: { page: 2, perPage: 2, total: 7 },
      },
      1,
      20,
      (item) => String((item as { id: number }).id),
    );

    expect(page).toEqual({
      items: ['1', '2'],
      page: 2,
      pageSize: 2,
      total: 7,
      totalPages: 4,
    });
  });

  it('解析部署模型来源、副本、状态和环境变量名称', () => {
    const model = normalizeDeploymentModel({
      id: 7,
      name: 'Qwen3',
      state: 'ready',
      replicas: 2,
      ready_replicas: 1,
      cluster_id: 10,
      source: 'huggingface',
      huggingface_repo_id: 'Qwen/Qwen3',
      categories: [{ name: 'llm' }, 'chat'],
      backend: 'vLLM',
      backend_version: '0.8.5',
      image_name: 'vllm:latest',
      env: { CUDA_VISIBLE_DEVICES: '0', API_KEY: 'secret' },
      access_policy: 'authed',
    });

    expect(model).toMatchObject({
      id: '7',
      name: 'Qwen3',
      state: 'ready',
      replicas: 2,
      readyReplicas: 1,
      clusterId: '10',
      categories: ['llm', 'chat'],
      sourceRef: 'Qwen/Qwen3',
      backend: 'vLLM',
      backendVersion: '0.8.5',
      imageName: 'vllm:latest',
      envNames: ['CUDA_VISIBLE_DEVICES', 'API_KEY'],
      accessPolicy: 'authed',
    });
  });

  it('解析实例所属模型和 Worker', () => {
    expect(
      normalizeDeploymentInstance({
        id: 11,
        instance_name: 'qwen-7-abc',
        model: { id: 7, name: 'Qwen3' },
        state: 'running',
        worker: { name: 'worker-1' },
        created_at: '2026-12-05T08:00:00Z',
      }),
    ).toMatchObject({
      id: '11',
      name: 'qwen-7-abc',
      modelId: '7',
      modelName: 'Qwen3',
      state: 'running',
      worker: 'worker-1',
    });
  });

  it('解析路由目标计数、路由目标与 Provider 模型列表', () => {
    const route = normalizeModelRoute({
      id: 3,
      name: 'chat-route',
      categories: ['llm'],
      targets: [{ id: 1 }, { id: 2 }],
      ready_targets: 1,
      lb_mode: 'round_robin',
      access_policy: 'public',
    });
    expect(route).toMatchObject({
      id: '3',
      targets: 2,
      readyTargets: 1,
      lbMode: 'round_robin',
      accessPolicy: 'public',
    });

    expect(
      normalizeModelRouteTarget({
        route_id: 3,
        model_id: 7,
        name: 'qwen3-deployment',
        state: 'active',
        weight: 100,
        healthy: true,
      }),
    ).toMatchObject({
      routeId: '3',
      modelId: '7',
      modelName: 'qwen3-deployment',
      weight: 100,
      healthy: true,
    });

    const provider = normalizeServiceProvider({
      id: 4,
      name: 'OpenAI',
      config: {
        type: 'openai',
        openaiCustomUrl: 'https://api.example.test/v1',
        api_key: 'must-not-surface',
      },
      models: [{ name: 'gpt-4.1' }, { name: 'gpt-4.1-mini' }],
      api_tokens: [{ hash: 'secret-hash' }],
    });
    expect(provider).toMatchObject({
      providerType: 'openai',
      baseUrl: 'https://api.example.test/v1',
    });
    expect(compactProviderModels(provider.models, 1)).toEqual({
      visible: [{ name: 'gpt-4.1', category: null }],
      hiddenCount: 1,
    });
    expect(JSON.stringify(provider)).not.toContain('must-not-surface');
    expect(JSON.stringify(provider)).not.toContain('secret-hash');
  });

  it('解析推理后端的真实字段名和框架键', () => {
    expect(
      normalizeInferenceBackend({
        backend_name: 'vLLM',
        is_built_in: true,
        backend_source: 'builtin',
        enabled: true,
        default_version: '0.8.5',
        framework_index_map: { vllm: {}, openai: {} },
        description: 'High-throughput inference',
      }),
    ).toMatchObject({
      name: 'vLLM',
      builtIn: true,
      source: 'builtin',
      enabled: true,
      defaultVersion: '0.8.5',
      frameworks: ['vllm', 'openai'],
    });
  });

  it('解析缓存服务和健康状态，不暴露配置值', () => {
    const cache = normalizeCacheService({
      name: 'kv-cache-1',
      provider_name: 'redis',
      provider_version: '7',
      cluster_id: 1,
      worker_id: 9,
      worker_selector: { gpu: 'A100' },
      config: { password: 'secret-value', database: 2 },
      state: 'running',
      healthy: true,
      restart_on_error: true,
    });
    expect(cache).toMatchObject({
      name: 'kv-cache-1',
      providerName: 'redis',
      providerVersion: '7',
      clusterId: '1',
      worker: '9',
      configKeys: ['password', 'database'],
      healthy: true,
      restartOnError: true,
    });
    expect(JSON.stringify(cache)).not.toContain('secret-value');
  });

  it('字符串列表同时兼容数组和英文逗号分隔值', () => {
    expect(asStringList([{ name: 'LLM' }, 'chat'])).toEqual(['LLM', 'chat']);
    expect(asStringList('LLM, chat')).toEqual(['LLM', 'chat']);
  });
});
