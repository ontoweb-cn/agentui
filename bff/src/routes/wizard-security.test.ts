/**
 * wizard 安全整改单测（4.4.19/4.4.29 探测目标白名单 + 4.4.22 setup 角色闸）。
 */
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearImtSessionCache } from '../middleware/imt-session-guard';
import { resetMemberIdCacheForTesting } from '../services/member-id-cache';
import { AUTH_COOKIE_NAME } from '../types/auth';
import { wizardRoutes } from './wizard';

vi.mock('../services/ssrf-guard', () => ({
  safeFetch: vi.fn(),
  isUrlSafe: vi.fn().mockResolvedValue(true),
  SSRF_PRIVATE_IP_HINT: 'TEST_HINT',
}));
vi.mock('../services/tenant-validator', () => ({
  validateTenantConfigs: vi.fn().mockResolvedValue(true),
  fetchTenantInfo: vi.fn().mockResolvedValue(null),
}));
vi.mock('../services/sso-providers', () => ({
  getLoginProviders: vi
    .fn()
    .mockResolvedValue({ providers: [], misconfigured: [] }),
}));

import { getLoginProviders } from '../services/sso-providers';
import { safeFetch } from '../services/ssrf-guard';

function buildApp() {
  const configs = [
    {
      id: 'ent-1',
      name: 'Ent',
      type: 'intellect-enterprise',
      endpoint: 'https://gw.example',
      adminTokenEnvVar: 'HARNESS_ENT_TOKEN',
      capabilities: {
        canvas: true,
        knowledgeBase: true,
        memory: true,
        mcp: true,
        multiTenant: true,
        modelManagement: true,
      },
    },
  ];
  const stores = {
    harnessStore: {
      load: vi.fn(),
      list: vi.fn(() => configs),
      get: vi.fn((id: string) => (id === 'ent-1' ? configs[0] : undefined)),
      saveConfig: vi.fn(),
      listConfigs: vi.fn(() => configs),
    },
    backendStore: {
      getBackend: vi.fn(),
      listBackends: vi.fn(() => []),
    },
    registry: { invalidate: vi.fn() },
    vault: {
      setCredentials: vi.fn(),
      getCredentials: vi.fn(),
      deleteCredentials: vi.fn(),
      listBackendIds: vi.fn(),
    },
  };
  const app = new Hono<{ Variables: Record<string, unknown> }>();
  app.use('*', async (c, next) => {
    c.set('harnessStore', stores.harnessStore as never);
    c.set('backendStore', stores.backendStore as never);
    c.set('adapterRegistry', stores.registry as never);
    c.set('tokenVault', stores.vault as never);
    await next();
  });
  app.route('/', wizardRoutes);
  return { app, stores };
}

describe('wizard 探测目标白名单（4.4.19/4.4.29）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
    vi.stubEnv('BFF_ENABLE_IMT_CANVAS_AGENTS', 'false');
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
  });

  it('probe 白名单外 endpoint → 400 且不出网', async () => {
    const { app } = buildApp();
    const res = await app.request('/admin/wizard/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'intellect-community',
        endpoint: 'http://10.255.255.1:81/',
      }),
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.healthy).toBe(false);
    expect(body.error).toContain('BFF_ENDPOINT_ALLOWED_HOSTS');
    expect(vi.mocked(safeFetch)).not.toHaveBeenCalled();
  });

  it('sso/providers 白名单外 endpoint → 400 且不拉渠道', async () => {
    const { app } = buildApp();
    const res = await app.request(
      '/admin/wizard/sso/providers?endpoint=http://attacker.example.com/',
    );
    expect(res.status).toBe(400);
    expect(vi.mocked(getLoginProviders)).not.toHaveBeenCalled();
  });

  it('白名单内 endpoint 放行到探测逻辑', async () => {
    vi.mocked(safeFetch).mockResolvedValue(new Response('{}', { status: 200 }));
    const { app } = buildApp();
    const res = await app.request('/admin/wizard/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'intellect-community',
        endpoint: 'http://allowed.test:9091',
      }),
    });
    expect(res.status).toBe(200);
    expect(vi.mocked(safeFetch)).toHaveBeenCalled();
  });
});

describe('wizard setup 角色闸（4.4.22）', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
    vi.stubEnv('BFF_ENABLE_IMT_CANVAS_AGENTS', 'true');
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
  });

  it('有效会话但 role=member → setup 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ id: 'mem_m', role: 'member' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    const { app } = buildApp();
    const res = await app.request('/admin/wizard/setup', {
      method: 'POST',
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_member`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'X',
        type: 'intellect-community',
        endpoint: 'http://allowed.test:9380',
        credentialKind: 'bearer-token',
      }),
    });
    expect(res.status).toBe(403);
  });
});
