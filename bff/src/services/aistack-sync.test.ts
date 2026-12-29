// D2 wave1 同步器测试:计划构建(ready/charset/standby 过滤)、dry-run 不写、
// 执行写入(provider→key 仅创建轮→只 PUT 缺行新模型)、存在即不动、
// fail-closed、单模型失败不中断、aistack 拉取失败早退。
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSyncPlan,
  normalizeAistackRoute,
  runSyncCycle,
  type SyncCycleDeps,
} from './aistack-sync';

const ROUTES = [
  {
    name: 'Qwen3-30B-A3B-Instruct-2507',
    categories: ['llm'],
    ready_targets: 1,
    meta: { max_model_len: 32768 },
  },
  {
    name: 'Qwen2.5-VL-72B',
    categories: ['image'],
    ready_targets: 1,
  },
  { name: 'GLM-5.3-Flash-w8a8', categories: ['llm'], ready_targets: 0 }, // standby
  { name: 'wust/some-model', categories: ['llm'], ready_targets: 1 }, // 跨 Org 跳过
  { name: 'has space', categories: ['llm'], ready_targets: 1 }, // 字符白名单外跳过
];

describe('normalizeAistackRoute', () => {
  it('ready=0 归一为 null(standby 由调用方记档)', () => {
    expect(normalizeAistackRoute(ROUTES[2])).toBeNull();
  });

  it('跨 Org 与非法字符路由拒绝', () => {
    expect(normalizeAistackRoute(ROUTES[3])).toBeNull();
    expect(normalizeAistackRoute(ROUTES[4])).toBeNull();
  });

  it('vision 类别映射 supports_vision;max_model_len 进 context_length', () => {
    const n = normalizeAistackRoute(ROUTES[0]);
    expect(n).toMatchObject({
      name: 'Qwen3-30B-A3B-Instruct-2507',
      context_length: 32768,
      supports_vision: false,
    });
    expect(normalizeAistackRoute(ROUTES[1])?.supports_vision).toBe(true);
  });
});

describe('buildSyncPlan', () => {
  it('只收 ready 且合法的路由;provider 缺失时置 createProvider', () => {
    const plan = buildSyncPlan(ROUTES, false);
    expect(plan.createProvider).toBe(true);
    expect(plan.upsertModels.map((m) => m.name)).toEqual([
      'Qwen3-30B-A3B-Instruct-2507',
      'Qwen2.5-VL-72B',
    ]);
    expect(plan.standby).toEqual(['GLM-5.3-Flash-w8a8']);
    expect(plan.skipped).toEqual(['wust/some-model', 'has space']);
  });
});

describe('runSyncCycle', () => {
  const deps = (overrides: Partial<SyncCycleDeps> = {}): SyncCycleDeps => ({
    aistackAdminKey: 'sk-admin',
    gatewayApiKey: 'gw-key',
    providerKey: 'sk-consumer',
    dryRun: false,
    fetchAistack: async () => ({ ok: true, data: { items: ROUTES } }),
    gatewayGet: async () => ({ ok: true, data: { providers: [] } }),
    gatewayPut: async () => ({ ok: true, data: { status: 'ok' } }),
    ...overrides,
  });

  it('dry-run:只产计划,零网关写', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(deps({ dryRun: true, gatewayPut: put }));
    expect(report.dryRun).toBe(true);
    expect(report.upsertModels.length).toBeGreaterThan(0);
    expect(put).not.toHaveBeenCalled();
  });

  it('执行:provider 创建+key+逐模型 PUT,模型名与载体字段正确', async () => {
    const putCalls: Array<{ url: string; body: unknown }> = [];
    const report = await runSyncCycle(
      deps({
        gatewayPut: async (url, body) => {
          putCalls.push({ url, body });
          return { ok: true, data: { status: 'ok' } };
        },
      }),
    );
    expect(report.errors).toEqual([]);
    const urls = putCalls.map((c) => c.url);
    expect(urls[0]).toContain('/v1/admin/providers');
    expect(urls.filter((u) => u.includes('/models/')).length).toBe(2);
    const qwen = putCalls.find((c) => c.url.includes('Qwen3-30B'));
    expect(qwen?.body).toMatchObject({
      display_name: 'Qwen3-30B-A3B-Instruct-2507',
      context_length: 32768,
      enabled: true,
    });
  });

  it('单模型 PUT 失败不中断其余模型,错误进 report.errors', async () => {
    const report = await runSyncCycle(
      deps({
        gatewayPut: async (url) => {
          if (String(url).includes('Qwen3-30B')) {
            return { ok: false, status: 500, message: 'boom' };
          }
          return { ok: true, data: { status: 'ok' } };
        },
      }),
    );
    expect(report.errors.some((e) => e.includes('boom'))).toBe(true);
    expect(report.upsertModels.length).toBe(2);
  });

  it('aistack 拉取失败:错误早退,零网关写', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(
      deps({
        fetchAistack: async () => ({ ok: false, status: 503 }),
        gatewayPut: put,
      }),
    );
    expect(report.errors[0]).toContain('503');
    expect(put).not.toHaveBeenCalled();
  });

  it('gateway providers GET 失败:fail-closed 零写', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(
      deps({
        gatewayGet: async () => ({ ok: false, status: 502 }),
        gatewayPut: put,
      }),
    );
    expect(report.errors[0]).toContain('502');
    expect(put).not.toHaveBeenCalled();
  });

  it('provider 已存在:不创建不写 key,只 PUT registry 缺行的新模型(存在即不动)', async () => {
    const putCalls: Array<{ url: string }> = [];
    const report = await runSyncCycle(
      deps({
        gatewayGet: async (url) => {
          if (String(url).endsWith('/providers')) {
            return { ok: true, data: { providers: [{ id: 'aistack' }] } };
          }
          return {
            ok: true,
            data: { models: [{ id: 'Qwen3-30B-A3B-Instruct-2507' }] },
          };
        },
        gatewayPut: async (url) => {
          putCalls.push({ url });
          return { ok: true, data: { status: 'ok' } };
        },
      }),
    );
    expect(report.providerExisted).toBe(true);
    expect(report.createProvider).toBe(false);
    expect(putCalls.filter((c) => c.url.includes('/key')).length).toBe(0);
    expect(putCalls.filter((c) => c.url.includes('/models/')).length).toBe(1);
    expect(report.skippedExisting).toEqual(['Qwen3-30B-A3B-Instruct-2507']);
    expect(report.upsertModels.map((m) => m.name)).toEqual(['Qwen2.5-VL-72B']);
  });

  it('registry 模型 GET 失败:fail-closed 整轮不写', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(
      deps({
        gatewayGet: async (url) => {
          if (String(url).endsWith('/providers')) {
            return { ok: true, data: { providers: [{ id: 'aistack' }] } };
          }
          return { ok: false, status: 500 };
        },
        gatewayPut: put,
      }),
    );
    expect(report.errors[0]).toContain('fail-closed');
    expect(put).not.toHaveBeenCalled();
  });

  it('零差集且 provider 已存在:零写早退(差集为零的常态轮)', async () => {
    const put = vi.fn(deps().gatewayPut);
    const report = await runSyncCycle(
      deps({
        gatewayGet: async (url) => {
          if (String(url).endsWith('/providers')) {
            return { ok: true, data: { providers: [{ id: 'aistack' }] } };
          }
          return {
            ok: true,
            data: {
              models: [
                { id: 'Qwen3-30B-A3B-Instruct-2507' },
                { id: 'Qwen2.5-VL-72B' },
              ],
            },
          };
        },
        gatewayPut: put,
      }),
    );
    expect(put).not.toHaveBeenCalled();
    expect(report.upsertModels).toEqual([]);
    expect(report.skippedExisting.length).toBe(2);
    expect(report.errors).toEqual([]);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ── wave2:kb 三表目录 reconcile(默认关) ────────────────────────────────────

describe('wave2 kb 目录 reconcile', () => {
  const waveDeps = (overrides: Partial<SyncCycleDeps> = {}): SyncCycleDeps => ({
    aistackAdminKey: 'sk-admin',
    gatewayApiKey: 'gw-key',
    providerKey: 'sk-consumer',
    dryRun: false,
    fetchAistack: async () => ({ ok: true, data: { items: ROUTES } }),
    gatewayGet: async () => ({ ok: true, data: { providers: [] } }),
    gatewayPut: async () => ({ ok: true, data: { status: 'ok' } }),
    ...overrides,
  });
  const ragFetchStub = () => {
    const calls: Array<{ method: string; url: string; body: unknown }> = [];
    const state = {
      providers: [] as Array<{ name: string }>,
      instances: [] as Array<Record<string, unknown>>,
      models: {} as Record<string, Array<{ name: string }>>,
    };
    const impl = async (method: string, url: string, body?: unknown) => {
      calls.push({ method, url, body });
      const json = (data: unknown) => ({
        ok: true,
        status: 200,
        data,
        message: '',
      });
      if (url.endsWith('/api/v1/providers') && method === 'GET') {
        return json(state.providers);
      }
      // rag-go 契约：建租户 provider 行 = PUT /api/v1/providers（providers.go:162）
      if (url.endsWith('/api/v1/providers') && method === 'PUT') {
        state.providers.push(body as { name: string });
        return json(body);
      }
      const instRe = /\/instances$/;
      if (instRe.test(url) && method === 'GET') {
        return json(state.instances);
      }
      if (instRe.test(url) && method === 'POST') {
        state.instances.push(body as Record<string, unknown>);
        for (const m of (body as { model_info?: [] }).model_info ?? []) {
          (state.models[(body as { instance_name: string }).instance_name] ??=
            []).push(m);
        }
        return json(body);
      }
      const modelRe = /\/instances\/([^/]+)\/models$/;
      if (modelRe.test(url) && method === 'GET') {
        const inst = decodeURIComponent(url.match(modelRe)![1]);
        return json(state.models[inst] ?? []);
      }
      if (modelRe.test(url) && method === 'POST') {
        const inst = decodeURIComponent(url.match(modelRe)![1]);
        (state.models[inst] ??= []).push(body as { name: string });
        return json(body);
      }
      return { ok: false, status: 404, data: null, message: 'not found' };
    };
    return { calls, impl, state };
  };

  const ROUTES_W2 = [
    {
      name: 'qwen3-embedding-4b',
      categories: ['embedding'],
      ready_targets: 1,
      meta: {},
    },
    { name: 'GLM-9B', categories: ['llm'], ready_targets: 1, meta: {} },
    { name: 'GLM-5.3-Flash-w8a8', categories: ['llm'], ready_targets: 0 }, // standby
  ];

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('w1 默认关闭:kb.enabled=false 且 ragFetch 零调用(默认行为零变化)', async () => {
    const stub = ragFetchStub();
    const report = await runSyncCycle(
      waveDeps({
        ragFetch: stub.impl,
        fetchAistack: async () => ({ ok: true, data: { items: ROUTES_W2 } }),
      }),
    );
    expect(report.kb.enabled).toBe(false);
    expect(stub.calls.length).toBe(0);
  });

  it('w2 开启+dry-run:kb plan 报告 ready 缺行清单,零 rag 写', async () => {
    vi.stubEnv('AISTACK_SYNC_WAVE2_ENABLED', 'true');
    vi.stubEnv('AISTACK_API_KEY', 'sk-shared');
    const stub = ragFetchStub();
    const report = await runSyncCycle(
      waveDeps({
        ragFetch: stub.impl,
        fetchAistack: async () => ({ ok: true, data: { items: ROUTES_W2 } }),
        dryRun: true,
      }),
    );
    expect(report.kb.enabled).toBe(true);
    expect(report.kb.addModels.sort()).toEqual([
      'GLM-9B',
      'qwen3-embedding-4b',
    ]);
    expect(report.kb.keepModels).toBe(0);
    const posts = stub.calls.filter((c) => c.method === 'POST');
    expect(posts.length).toBe(0);
  });

  it('w3 开启+apply+kb 空库:provider+单调用多模型实例(类型随类别)', async () => {
    vi.stubEnv('AISTACK_SYNC_WAVE2_ENABLED', 'true');
    vi.stubEnv('AISTACK_API_KEY', 'sk-shared');
    const stub = ragFetchStub();
    const report = await runSyncCycle(
      waveDeps({
        ragFetch: stub.impl,
        fetchAistack: async () => ({ ok: true, data: { items: ROUTES_W2 } }),
      }),
    );
    expect(report.kb.addModels.sort()).toEqual([
      'GLM-9B',
      'qwen3-embedding-4b',
    ]);
    const provPut = stub.calls.find(
      (c) => c.method === 'PUT' && c.url.endsWith('/api/v1/providers'),
    );
    expect(provPut?.body).toEqual({ provider_name: 'GPUStack' });
    const instPost = stub.calls.find(
      (c) => c.method === 'POST' && /\/instances$/.test(c.url),
    );
    expect(instPost?.body).toMatchObject({
      instance_name: 'kb-sync',
      llm_factory: 'GPUStack',
      api_key: 'sk-shared',
    });
    const info = (
      instPost?.body as {
        model_info: Array<{ model_name: string; model_type: string }>;
      }
    ).model_info;
    const emb = info.find((m) => m.model_name === 'qwen3-embedding-4b');
    expect(emb?.model_type).toBe('embedding');
    expect(info.find((m) => m.model_name === 'GLM-9B')?.model_type).toBe('llm');
    expect(
      info.find((m) => m.model_name === 'GLM-5.3-Flash-w8a8'),
    ).toBeUndefined();
  });

  it('w4 开启+apply+行已存在:零 rag 写(幂等)', async () => {
    vi.stubEnv('AISTACK_SYNC_WAVE2_ENABLED', 'true');
    vi.stubEnv('AISTACK_API_KEY', 'sk-shared');
    const stub = ragFetchStub();
    stub.state.providers.push({ name: 'GPUStack' });
    stub.state.instances.push({
      instance_name: 'kb-sync',
      llm_factory: 'GPUStack',
    });
    stub.state.models['kb-sync'] = [
      { name: 'qwen3-embedding-4b' },
      { name: 'GLM-9B' },
    ];
    const report = await runSyncCycle(
      waveDeps({
        ragFetch: stub.impl,
        fetchAistack: async () => ({ ok: true, data: { items: ROUTES_W2 } }),
      }),
    );
    expect(report.kb.addModels).toEqual([]);
    expect(report.kb.keepModels).toBe(2);
    const writes = stub.calls.filter((c) => c.method === 'POST');
    expect(writes.length).toBe(0);
  });
});
