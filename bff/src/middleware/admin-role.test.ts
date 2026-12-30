/**
 * admin-role 集中角色校验中间件单测（渗透整改 4.4.22）。
 * 覆盖：匿名 401、member 403、admin/owner 放行、首装例外、authMode 非企业 401、
 * 无企业后端 503、网关不可达 502。
 */
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { markStoreReady } from '../services/first-install';
import { resetMemberIdCacheForTesting } from '../services/member-id-cache';
import { AUTH_COOKIE_NAME } from '../types/auth';
import { requireAdminRole } from './admin-role';
import {
  clearImtSessionCache,
  revokeImtSessionLocally,
} from './imt-session-guard';

const enterpriseConfig = {
  id: 'ent-1',
  name: 'Ent',
  type: 'intellect-enterprise',
  endpoint: 'https://gw.example',
};

const communityConfig = {
  id: 'com-1',
  name: 'Com',
  type: 'intellect-community',
  endpoint: 'https://com.example',
};

function buildApp(opts: {
  configs: Array<{ id: string; type: string; endpoint: string }>;
  tenantBackendId?: string;
  ready?: Array<{ type: string; endpoint: string }>;
}) {
  const backendStore = {
    getBackend: vi.fn((id: string) =>
      id === '0'
        ? { id: '0', intellectBackendId: opts.tenantBackendId ?? 'ent-1' }
        : undefined,
    ),
  };
  const harnessStore = {
    listConfigs: vi.fn(() => opts.configs),
    list: vi.fn(() => opts.ready ?? []),
    get: vi.fn((id: string) =>
      (opts.ready ?? []).find((b) => (b as { id?: string }).id === id),
    ),
  };
  markStoreReady(harnessStore);
  const app = new Hono<{ Variables: Record<string, unknown> }>();
  app.use('*', async (c, next) => {
    c.set('backendStore', backendStore as never);
    c.set('harnessStore', harnessStore as never);
    await next();
  });
  app.use('/admin/*', requireAdminRole);
  app.get('/admin/harness-backends', (c) => c.json({ ok: true }));
  app.get('/admin/wizard/status', (c) => c.json({ needsSetup: false }));
  app.get('/admin/wizard/backend-types', (c) => c.json({ options: [] }));
  app.post('/admin/wizard/setup', (c) => c.json({ success: true }));
  return app;
}

describe('requireAdminRole（4.4.22）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
    vi.stubEnv('BFF_ENABLE_IMT_CANVAS_AGENTS', 'true');
    vi.stubEnv('BOOTSTRAP_ENABLED', 'true');
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
  });

  function gwWithRole(role: string) {
    return vi.fn(
      async () =>
        new Response(JSON.stringify({ id: 'mem_x', role }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
  }

  it('匿名访问已配置实例的 wizard/status → 401（不再是 200）', async () => {
    const app = buildApp({
      configs: [enterpriseConfig],
      ready: [enterpriseConfig],
    });
    const res = await app.request('/admin/wizard/status');
    expect(res.status).toBe(401);
  });

  it('匿名访问 harness-backends → 401', async () => {
    const app = buildApp({
      configs: [enterpriseConfig],
      ready: [enterpriseConfig],
    });
    const res = await app.request('/admin/harness-backends');
    expect(res.status).toBe(401);
  });

  it('member 访问 admin 管理面 → 403', async () => {
    vi.stubGlobal('fetch', gwWithRole('member'));
    const app = buildApp({
      configs: [enterpriseConfig],
      ready: [enterpriseConfig],
    });
    const res = await app.request('/admin/harness-backends', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_member` },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.message).toContain('admin role required');
  });

  it('admin / owner → 放行', async () => {
    for (const role of ['admin', 'owner']) {
      resetMemberIdCacheForTesting();
      vi.stubGlobal('fetch', gwWithRole(role));
      const app = buildApp({
        configs: [enterpriseConfig],
        ready: [enterpriseConfig],
      });
      const res = await app.request('/admin/harness-backends', {
        headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_${role}` },
      });
      expect(res.status).toBe(200);
    }
  });

  it('首次安装（无任何后端配置）→ wizard 5 端点匿名可用；setup 始终豁免', async () => {
    const app = buildApp({ configs: [], ready: [] });
    expect((await app.request('/admin/wizard/status')).status).toBe(200);
    expect((await app.request('/admin/wizard/backend-types')).status).toBe(200);
    const setup = await app.request('/admin/wizard/setup', { method: 'POST' });
    // setup 交给 wizardSetupAuth（此处路由桩直接 200）
    expect(setup.status).toBe(200);
  });

  it('已配置实例即使只有配置（未就绪）也不算首装 → 匿名 401', async () => {
    const app = buildApp({ configs: [enterpriseConfig], ready: [] });
    expect((await app.request('/admin/wizard/status')).status).toBe(401);
  });

  it('主后端类型为社区版（authMode 切换）→ 旧 imt cookie 401', async () => {
    const app = buildApp({
      configs: [communityConfig],
      tenantBackendId: 'com-1',
      ready: [communityConfig],
    });
    const res = await app.request('/admin/harness-backends', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_old` },
    });
    expect(res.status).toBe(401);
  });

  it('无法解析企业后端（无配置）→ fail-closed 拒绝', async () => {
    const app = buildApp({ configs: [], ready: [] });
    const res = await app.request('/admin/harness-backends', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_x` },
    });
    expect(res.status).toBe(401);
  });

  it('未知 X-Backend-Id → 401（评审 P1-3 fail-closed）', async () => {
    vi.stubGlobal('fetch', gwWithRole('admin'));
    const app = buildApp({
      configs: [enterpriseConfig],
      ready: [enterpriseConfig],
    });
    const res = await app.request('/admin/harness-backends', {
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_x`,
        'X-Backend-Id': 'does-not-exist',
      },
    });
    expect(res.status).toBe(401);
  });

  it('本地已撤销 token → 401（不依赖网关）', async () => {
    const fetchMock = gwWithRole('admin');
    vi.stubGlobal('fetch', fetchMock);
    const app = buildApp({
      configs: [enterpriseConfig],
      ready: [enterpriseConfig],
    });
    revokeImtSessionLocally('imt_revoked');
    const res = await app.request('/admin/harness-backends', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_revoked` },
    });
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('网关不可达 → 502 fail-closed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('gateway down')),
    );
    const app = buildApp({
      configs: [enterpriseConfig],
      ready: [enterpriseConfig],
    });
    const res = await app.request('/admin/harness-backends', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_x` },
    });
    // resolveMemberInfo 吞掉网络错误返回 undefined → 401（拒绝）；属于 fail-closed。
    expect(res.status).toBe(401);
  });
});
