// B8: /proxy/v1/* 路由的 BFF_KB_FACADE 触发条件（C9 Step 2）。
// gkbt 换取与上游代理模块以 mock 替换，断言路由层的条件判定与 scope 申请。

import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_SESSION_KEY } from '../middleware/auth-session';
import type { BackendStore, HarnessStore } from '../types';

const resolveKbTokenMock = vi.fn();
const proxyMock = vi.fn();
const memberInfoMock = vi.fn();

vi.mock('../services/kb-token-provider', () => ({
  resolveKbToken: (...args: unknown[]) => resolveKbTokenMock(...args),
}));

vi.mock('../services/intellect-rag-client', () => ({
  proxy: (...args: unknown[]) => proxyMock(...args),
}));

vi.mock('../services/member-id-resolver', () => ({
  resolveMemberInfoFromContext: (...args: unknown[]) => memberInfoMock(...args),
}));

import { proxyRoutes } from './proxy';

function createStores() {
  const ent = {
    id: 'ent-1',
    name: 'Enterprise',
    type: 'intellect-enterprise',
    endpoint: 'https://kb.test/intellect-kb',
    capabilities: {},
  };
  const rag = {
    id: 'rag-1',
    name: 'RAG',
    type: 'intellect-rag',
    endpoint: 'https://kb.test/intellect-kb',
    adminToken: 'rag-api-key',
    capabilities: {},
  };
  const backendStore = {
    getBackend: vi.fn(() => ({
      id: '0',
      authMode: 'intellect-enterprise',
      intellectBackendId: 'ent-1',
      canvasBackendId: 'rag-1',
    })),
    getIntellectTeamId: vi.fn(() => undefined),
    getIntellectProjectId: vi.fn(() => undefined),
  } as unknown as BackendStore;
  const harnessStore = {
    get: vi.fn((id: string) => {
      if (id === 'rag-1') return rag;
      if (id === 'ent-1') return ent;
      return undefined;
    }),
    list: vi.fn(() => [ent, rag]),
  } as unknown as HarnessStore;
  return { backendStore, harnessStore };
}

function createTestApp(
  stores: ReturnType<typeof createStores>,
  opts: { session?: boolean } = {},
) {
  const app = new Hono();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.use('*', async (c: any, next: any) => {
    c.set('backendStore', stores.backendStore);
    c.set('harnessStore', stores.harnessStore);
    if (opts.session !== false) {
      c.set(AUTH_SESSION_KEY, {
        token: 'imt_test_token',
        backendId: '0',
        authMode: 'intellect-enterprise',
      });
    }
    await next();
  });
  app.route('/', proxyRoutes);
  return app;
}

describe('proxy BFF_KB_FACADE 触发条件 (C9 Step 2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.BFF_ENABLE_IMT_CANVAS_AGENTS;
    delete process.env.BFF_MODEL_MGMT_SERVICE_TOKEN;
    process.env.BFF_KB_FACADE = '1';
    resolveKbTokenMock.mockResolvedValue('gkbt_test_token');
    memberInfoMock.mockResolvedValue({ memberId: 'mem_alice', role: 'member' });
    proxyMock.mockImplementation(async () => {
      return new Response(JSON.stringify({ code: 0, data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    delete process.env.BFF_KB_FACADE;
    delete process.env.BFF_MODEL_MGMT_SERVICE_TOKEN;
    vi.restoreAllMocks();
  });

  function lastProxyReq(): Record<string, unknown> {
    expect(proxyMock).toHaveBeenCalledTimes(1);
    const [, req] = proxyMock.mock.calls[0] as [
      string,
      Record<string, unknown>,
    ];
    return req;
  }

  it('flag 开 + session + platform 前缀 → 换 gkbt，请求带 kbFacadeToken', async () => {
    const app = createTestApp(createStores());
    const res = await app.request('/proxy/v1/agents/agent-1');
    expect(res.status).toBe(200);
    expect(resolveKbTokenMock).toHaveBeenCalledWith('imt_test_token', [
      'kb:platform.read',
      'kb:platform.write',
    ]);
    expect(proxyMock.mock.calls[0][0]).toBe('agents/agent-1');
    expect(lastProxyReq().kbFacadeToken).toBe('gkbt_test_token');
  });

  it('admin/owner 追加申请 kb:platform.admin scope', async () => {
    memberInfoMock.mockResolvedValue({ memberId: 'mem_admin', role: 'admin' });
    const app = createTestApp(createStores());
    await app.request('/proxy/v1/tenants');
    expect(resolveKbTokenMock).toHaveBeenCalledWith('imt_test_token', [
      'kb:platform.read',
      'kb:platform.write',
      'kb:platform.admin',
    ]);
  });

  it('非 platform 前缀 → 不换票，走 Step 1 header-trust', async () => {
    const app = createTestApp(createStores());
    await app.request('/proxy/v1/chats');
    expect(resolveKbTokenMock).not.toHaveBeenCalled();
    expect(lastProxyReq().kbFacadeToken).toBeUndefined();
  });

  it('flag 关闭 → 不换票（零行为变化）', async () => {
    process.env.BFF_KB_FACADE = '0';
    const app = createTestApp(createStores());
    await app.request('/proxy/v1/agents/agent-1');
    expect(resolveKbTokenMock).not.toHaveBeenCalled();
    expect(lastProxyReq().kbFacadeToken).toBeUndefined();
  });

  it('无会话（session token 缺失）→ 不换票', async () => {
    const app = createTestApp(createStores(), { session: false });
    await app.request('/proxy/v1/agents/agent-1');
    expect(resolveKbTokenMock).not.toHaveBeenCalled();
    expect(lastProxyReq().kbFacadeToken).toBeUndefined();
  });

  it('换票失败（null）→ warn 并回退 Step 1（kbFacadeToken 为空）', async () => {
    resolveKbTokenMock.mockResolvedValue(null);
    const warnMock = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const app = createTestApp(createStores());
    const res = await app.request('/proxy/v1/memories');
    expect(res.status).toBe(200);
    expect(lastProxyReq().kbFacadeToken).toBeUndefined();
    const warned = warnMock.mock.calls.map((c) => String(c[0])).join('\n');
    expect(warned).toContain('BFF_KB_FACADE');
  });

  it('模型管理路径（forceServiceToken 候选）不换票', async () => {
    process.env.BFF_MODEL_MGMT_SERVICE_TOKEN = 'true';
    memberInfoMock.mockResolvedValue({ memberId: 'mem_admin', role: 'admin' });
    const app = createTestApp(createStores());
    await app.request('/proxy/v1/providers');
    expect(resolveKbTokenMock).not.toHaveBeenCalled();
    const req = lastProxyReq();
    expect(req.kbFacadeToken).toBeUndefined();
    expect(req.forceServiceToken).toBe(true);
  });
});
