// llm-proxy 上游 base path（2026-12-13）：现网 Rust gateway 按 INTELLECT_BASE_PATH
// 分流（根路径全 404），llm-proxy 必须支持 INTELLECT_TEAM_BASE_PATH 注入前缀，
// 否则 Gateway 模式下面板拿不到 providers（models-recutover 续期轮实证）。
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// 角色解析器 mock(写门控与 /models 作用域收敛都消费它):模块整体替换,
// 避免拖入 auth-session/backendStore 依赖链。
const { resolveMemberInfoFromContextMock } = vi.hoisted(() => ({
  resolveMemberInfoFromContextMock: vi.fn(),
}));
vi.mock('../services/member-id-resolver', () => ({
  resolveMemberInfoFromContext: resolveMemberInfoFromContextMock,
}));

import {
  aggregateGatewayModels,
  buildKbTypeIndex,
  buildLlmBase,
  llmProxyRoutes,
  mergeKbModelTypes,
  type GatewayModelRecord,
} from './llm-proxy';

describe('buildLlmBase', () => {
  it('缺省 base path 时为根路径直连（旧形态兼容）', () => {
    expect(buildLlmBase('localhost', '9091')).toBe('http://localhost:9091');
    expect(buildLlmBase('localhost', '9091', undefined)).toBe(
      'http://localhost:9091',
    );
  });

  it('注入 /intellect-gateway 时拼入前缀且去除尾斜杠', () => {
    expect(
      buildLlmBase(
        'intellect-gateway.intellect.svc.cluster.local',
        '9091',
        '/intellect-gateway/',
      ),
    ).toBe(
      'http://intellect-gateway.intellect.svc.cluster.local:9091/intellect-gateway',
    );
  });

  it('前缀仅含斜杠时等价于空', () => {
    expect(buildLlmBase('h', '1', '///')).toBe('http://h:1');
  });
});

// /proxy/v1/models 网关聚合语义（2026-12-16 评审整改,§8.3）:把各 provider 的
// inference_models 改写成前端 IAddedModel 形态。
describe('aggregateGatewayModels', () => {
  const providers = [
    {
      id: 'aistack',
      display_name: 'AIStack',
      base_url: 'https://ai.wust.edu.cn/aistack/v1',
    },
    { id: 'openai', display_name: 'OpenAI' },
    // 无 id 的脏行必须被跳过,不得炸整个聚合
    { display_name: 'broken' },
    null,
  ];

  it('按 provider 聚合模型并补齐 IAddedModel 契约字段', () => {
    const models = aggregateGatewayModels(
      providers,
      new Map<string, GatewayModelRecord[]>([
        [
          'aistack',
          [
            {
              id: 'Qwen3-30B-A3B-Instruct-2507',
              context_length: 32768,
              enabled: true,
            },
            { id: 'qwen-vl', supports_vision: true, enabled: true },
            { id: '', enabled: true }, // 无名模型跳过
          ],
        ],
        ['openai', [{ id: 'gpt-x', enabled: false }]],
      ]),
    );
    expect(models).toHaveLength(3);
    const qwen = models[0] as Record<string, unknown>;
    expect(qwen).toMatchObject({
      name: 'Qwen3-30B-A3B-Instruct-2507',
      model_type: ['chat'],
      provider_id: 'aistack',
      provider_name: 'AIStack',
      instance_id: 'aistack',
      instance_name: 'AIStack',
      status: '1',
    });
    const vl = models[1] as Record<string, unknown>;
    expect(vl.model_type).toEqual(['chat', 'vision']);
    const gpt = models[2] as Record<string, unknown>;
    expect(gpt).toMatchObject({
      provider_name: 'OpenAI',
      status: '0',
      enabled: false,
    });
  });

  it('缺失 models 的 provider 静默跳过(单 provider 列举失败不炸列表)', () => {
    const models = aggregateGatewayModels(
      providers,
      new Map([['aistack', [{ id: 'm1' }]]]),
      // openai 刻意缺失——上游分支对列举失败的 provider 不入 map
    );
    expect(models).toHaveLength(1);
    expect((models[0] as Record<string, unknown>).provider_id).toBe('aistack');
  });

  it('空 providers 与空 map 均返回空数组而非抛错', () => {
    expect(aggregateGatewayModels([], new Map())).toEqual([]);
  });
});

// kb 目录类型富化(2026-12-21 模型页三缺陷批):网关聚合硬编码 ['chat'] 使
// Embedding/VLM/Rerank 分类恒空;wave2 kb 三表带正确 model_type。按名 join。
describe('buildKbTypeIndex + mergeKbModelTypes', () => {
  it('kb model_type 词汇映射到前端词汇(llm→chat, image→image2text)', () => {
    const index = buildKbTypeIndex([
      { name: 'Qwen3-Embedding-8B', model_type: ['embedding'] },
      { name: 'Qwen3-Reranker-8B', model_type: ['rerank'] },
      { name: 'DeepSeek-V4.1-Flash', model_type: ['llm'] },
      { name: 'Qianfan-OCR', model_type: ['image'] },
      { name: 'Multi-Type', model_type: ['llm', 'embedding', 'bogus'] },
    ]);
    expect(index.get('Qwen3-Embedding-8B')).toEqual(['embedding']);
    expect(index.get('DeepSeek-V4.1-Flash')).toEqual(['chat']);
    expect(index.get('Qianfan-OCR')).toEqual(['image2text']);
    expect(index.get('Multi-Type')).toEqual(['chat', 'embedding']);
    expect(index.has('bogus')).toBe(false);
  });

  it('无名/坏行跳过,空类型不入索引', () => {
    const index = buildKbTypeIndex([
      { model_type: ['llm'] },
      null,
      { name: 'empty', model_type: [] },
      { name: 'bad', model_type: 'llm' },
    ]);
    expect(index.size).toBe(0);
  });

  it('merge 只富化同名行,不新增 kb-only 行,不同名行保持默认', () => {
    const models = aggregateGatewayModels(
      [{ id: 'aistack', display_name: 'AIStack' }],
      new Map([
        [
          'aistack',
          [
            { id: 'Qwen3-Embedding-8B', enabled: true },
            { id: 'gateway-only-model', enabled: true },
          ],
        ],
      ]),
    );
    const kbTypes = new Map<string, string[]>([
      ['Qwen3-Embedding-8B', ['embedding']],
      ['kb-only-model', ['rerank']], // 网关侧无此行,不得出现
    ]);
    mergeKbModelTypes(models, kbTypes);
    expect(models).toHaveLength(2);
    expect((models[0] as Record<string, unknown>).model_type).toEqual([
      'embedding',
    ]);
    expect((models[1] as Record<string, unknown>).model_type).toEqual(['chat']);
  });
});

// 路由级:分支编排(providers 失败透传状态、单 provider 失败降级)+ 评审
// 登记项修复后的写门控与作用域收敛。
describe('GET /proxy/v1/models 聚合分支', () => {
  const app = new Hono();
  app.route('/', llmProxyRoutes);

  beforeEach(() => {
    resolveMemberInfoFromContextMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('providers 列表失败时按上游状态码透传信封', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('denied', { status: 401 })),
    );
    const res = await app.request('/proxy/v1/models');
    expect(res.status).toBe(401);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe(401);
    expect(String(body.message)).toContain('401');
  });

  it('并行聚合:单 provider models 列举失败仅跳过该 provider', async () => {
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'm1',
      role: 'member',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith('/v1/admin/providers')) {
          return Response.json({ providers: [{ id: 'a' }, { id: 'b' }] });
        }
        if (url.endsWith('/providers/a/models')) {
          return Response.json({ models: [{ id: 'm1', enabled: true }] });
        }
        return new Response('boom', { status: 500 });
      }),
    );
    const res = await app.request('/proxy/v1/models');
    const body = (await res.json()) as {
      code: number;
      data: Array<Record<string, unknown>>;
    };
    expect(body.code).toBe(0);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].name).toBe('m1');
  });

  it('fetch 抛错(如超时)时返回 502 信封', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('connect refused');
      }),
    );
    const res = await app.request('/proxy/v1/models');
    expect(res.status).toBe(502);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe(502);
  });

  it('作用域收敛:member 只见 enabled 模型', async () => {
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'm1',
      role: 'member',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith('/v1/admin/providers')) {
          return Response.json({ providers: [{ id: 'a' }] });
        }
        return Response.json({
          models: [
            { id: 'm-on', enabled: true },
            { id: 'm-off', enabled: false },
            { id: 'm-unknow' }, // 缺 enabled 视为 enabled
          ],
        });
      }),
    );
    const res = await app.request('/proxy/v1/models');
    const body = (await res.json()) as {
      code: number;
      data: Array<Record<string, unknown>>;
    };
    expect(body.code).toBe(0);
    expect(body.data.map((m) => m.name)).toEqual(['m-on', 'm-unknow']);
  });

  it('作用域收敛:admin/owner 可见停用模型', async () => {
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'a1',
      role: 'owner',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.endsWith('/v1/admin/providers')) {
          return Response.json({ providers: [{ id: 'a' }] });
        }
        return Response.json({
          models: [
            { id: 'm-on', enabled: true },
            { id: 'm-off', enabled: false },
          ],
        });
      }),
    );
    const res = await app.request('/proxy/v1/models');
    const body = (await res.json()) as {
      code: number;
      data: Array<Record<string, unknown>>;
    };
    expect(body.data.map((m) => m.name)).toEqual(['m-on', 'm-off']);
  });

  it('kb 目录类型富化:同名行补 model_type,kb 读失败仅告警不炸列表', async () => {
    vi.stubEnv('KB_PLATFORM_RAG_URL', 'http://rag-go:9382');
    vi.stubEnv(
      'RAG_IDENTITY_HEADERS',
      JSON.stringify({ user: 'u1', tenant: 't1', role: 'admin' }),
    );
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'm1',
      role: 'member',
    });
    const seenUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        seenUrls.push(url);
        if (url === 'http://rag-go:9382/api/v1/models') {
          return Response.json({
            code: 0,
            data: [
              { name: 'm-on', model_type: ['embedding'] },
              { name: 'kb-only', model_type: ['rerank'] },
            ],
          });
        }
        if (url.endsWith('/v1/admin/providers')) {
          return Response.json({ providers: [{ id: 'a' }] });
        }
        return Response.json({ models: [{ id: 'm-on', enabled: true }] });
      }),
    );
    const res = await app.request('/proxy/v1/models');
    const body = (await res.json()) as {
      code: number;
      data: Array<Record<string, unknown>>;
    };
    expect(body.code).toBe(0);
    expect(body.data).toHaveLength(1); // kb-only 行不追加
    expect(body.data[0].model_type).toEqual(['embedding']); // 同名行已富化
    expect(seenUrls.some((u) => u === 'http://rag-go:9382/api/v1/models')).toBe(
      true,
    );
  });

  it('未配 KB_PLATFORM_RAG_URL 时零额外请求,行为与旧版一致', async () => {
    vi.stubEnv('KB_PLATFORM_RAG_URL', '');
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'm1',
      role: 'member',
    });
    const fetchMock = vi.fn(async (input: unknown) => {
      const url = String(input);
      if (url.endsWith('/v1/admin/providers')) {
        return Response.json({ providers: [{ id: 'a' }] });
      }
      return Response.json({ models: [{ id: 'm1', enabled: true }] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await app.request('/proxy/v1/models');
    const body = (await res.json()) as {
      code: number;
      data: Array<Record<string, unknown>>;
    };
    expect(body.code).toBe(0);
    expect(body.data[0].model_type).toEqual(['chat']);
    // 只有 providers + provider models 两次上游调用,无 kb 目录请求
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

// 写门控(评审登记项修复):providers/keys/models 的写方法要求 admin/owner,
// fail-closed。
describe('llm-proxy 写门控', () => {
  const app = new Hono();
  app.route('/', llmProxyRoutes);

  beforeEach(() => {
    resolveMemberInfoFromContextMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('member 角色写请求 403,且不触达上游', async () => {
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'm1',
      role: 'member',
    });
    const fetchMock = vi.fn(async () => {
      throw new Error('upstream must not be reached');
    });
    vi.stubGlobal('fetch', fetchMock);
    const res = await app.request('/proxy/v1/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'x' }),
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('角色解析失败 fail-closed 403', async () => {
    resolveMemberInfoFromContextMock.mockRejectedValue(
      new Error('no member context'),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('upstream must not be reached');
      }),
    );
    const res = await app.request('/proxy/v1/providers/p1/key', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'k'.repeat(24) }),
    });
    expect(res.status).toBe(403);
  });

  it('admin 角色写请求放行到上游并归一为 code:0 信封', async () => {
    resolveMemberInfoFromContextMock.mockResolvedValue({
      memberId: 'a1',
      role: 'admin',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ status: 'ok' })),
    );
    const res = await app.request('/proxy/v1/providers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'x' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe(0);
  });

  it('GET 不受门控影响(无角色也可读)', async () => {
    resolveMemberInfoFromContextMock.mockRejectedValue(
      new Error('no member context'),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ providers: [] })),
    );
    const res = await app.request('/proxy/v1/providers');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe(0);
  });
});
