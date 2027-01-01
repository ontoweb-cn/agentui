// Multi-Harness P4b (US1):auth 路由单元测试
// Constitution Principle VII (Test-First):测试先于/同步于实现。
// 覆盖:企业版登录成功/失败/502、社区版登录透传、/auth/me 企业版/社区版。
// Mock fetch + BackendStore,隔离路由层逻辑。

import { Hono } from 'hono';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_SESSION_KEY } from '../middleware/auth-session';
import { getIdpTokens } from '../services/idp-token-store';
import { loadSsoConfig, validateSsoConfig } from '../services/sso-config';
import { clearProviderCache } from '../services/sso-providers';
import { sanitizeReturnTo } from '../services/sso-state';
import type { AuthSession } from '../types/auth';
import type { HarnessBackend } from '../types/harness';
import type { BackendStore, HarnessStore } from '../types/stores';
import type { BffTenant } from '../types/tenant';
import { authRoutes, resetOAuthConfigWarning } from './auth';

// ---------------------------------------------------------------------------
// Test fixtures
// ---------------------------------------------------------------------------

const enterpriseTenant: BffTenant = {
  id: 'tenant-enterprise',
  name: 'Enterprise',
  intellectTenantId: '0',
  intellectBackendId: 'intellect-enterprise-default',
  createdAt: '2026-06-26T00:00:00Z',
  updatedAt: '2026-06-26T00:00:00Z',
};

const ragTenant: BffTenant = {
  id: 'tenant-rag',
  name: 'RAG',
  intellectBackendId: 'intellect-rag-default',
  createdAt: '2026-06-26T00:00:00Z',
  updatedAt: '2026-06-26T00:00:00Z',
};

const enterpriseBackend: HarnessBackend = {
  id: 'intellect-enterprise-default',
  name: 'Intellect Enterprise Default',
  type: 'intellect-enterprise',
  endpoint: 'http://mock-enterprise:9381',
  adminTokenEnvVar: 'HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY',
  adminToken: 'test-api-server-key',
  capabilities: {
    canvas: false,
    knowledgeBase: false,
    memory: true,
    mcp: true,
    multiTenant: true,
    modelManagement: false,
  },
};

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

function createMockBackendStore(tenants: BffTenant[]): BackendStore {
  return {
    load: vi.fn().mockResolvedValue(undefined),
    getBackend: vi.fn((id: string) => tenants.find((t) => t.id === id)),
    listBackends: vi.fn(() => tenants),
    createBackend: vi.fn(),
    setHarnessBinding: vi.fn(),
    getHarnessBinding: vi.fn(),
    setCanvasBinding: vi.fn(),
    getCanvasBinding: vi.fn(),
    setIntellectBinding: vi.fn(),
    getIntellectTeamId: vi.fn(),
    getIntellectProjectId: vi.fn(),
  };
}

function createMockHarnessStore(backends: HarnessBackend[]): HarnessStore {
  return {
    load: vi.fn().mockResolvedValue(undefined),
    get: vi.fn((id: string) => backends.find((b) => b.id === id)),
    list: vi.fn(() => backends),
    saveConfig: vi.fn(),
  };
}

interface TestVariables {
  backendStore: BackendStore;
  harnessStore: HarnessStore;
  [AUTH_SESSION_KEY]?: AuthSession;
}

function createApp(
  backendStore: BackendStore,
  session?: AuthSession,
  harnessStore?: HarnessStore,
): Hono<{ Variables: TestVariables }> {
  const app = new Hono<{ Variables: TestVariables }>();
  app.use('*', async (c, next) => {
    c.set('backendStore', backendStore);
    c.set(
      'harnessStore',
      harnessStore ?? createMockHarnessStore([enterpriseBackend]),
    );
    if (session) {
      c.set(AUTH_SESSION_KEY, session);
    }
    await next();
  });
  app.route('/', authRoutes as unknown as Hono<{ Variables: TestVariables }>);
  return app;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('auth 路由 (P4b US1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // 默认环境变量
    process.env.INTELLECT_ENTERPRISE_BASE_URL = 'http://mock-enterprise:9381';
    process.env.INTELLECT_RAG_URL = 'http://mock-rag:9380';
    // 渠道登录用例默认开启 SSO；关闭场景在各自用例内 delete。
    process.env.BFF_SSO_ENABLED = 'true';
    // 注册门（4.18.1）：默认开启，透传类用例维持原语义；关闭/无邀请码场景在各自用例内覆盖。
    process.env.BFF_AUTH_REGISTER_ENABLED = 'true';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.BFF_RAG_SERVICE_TOKEN;
    delete process.env.RAG_GO_RULES;
    delete process.env.BFF_PROFILE_SOURCE;
    delete process.env.BFF_PROFILE_WRITE;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.KB_PLATFORM_SELF_URL;
  });

  // -------------------------------------------------------------------------
  // GET /auth/config — 认证配置(公开端点)
  // -------------------------------------------------------------------------

  it('auth config:企业版 tenant → 返回 authMode=intellect-enterprise', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/config', {
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data.authMode).toBe('intellect-enterprise');
  });

  it('auth config:社区版 tenant → 返回 authMode=intellect-community(非企业主后端一律社区版)', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/config', {
      headers: { 'X-Backend-Id': 'tenant-rag' },
    });

    expect(resp.status).toBe(200);
    const body = await resp.json();
    // 历史上这里回显租户记录里的 'intellect-rag';认证模式改由主后端类型推导后,
    // 非企业后端统一归一为 'intellect-community'(两者行为相同,见 types/tenant.ts)
    expect(body.data.authMode).toBe('intellect-community');
  });

  it('auth config:无 X-Backend-Id → 默认 intellect-community', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/config');

    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data.authMode).toBe('intellect-community');
  });

  it('auth config:下发 sso 自动跳转字段(企业版)', async () => {
    process.env.BFF_SSO_ENABLED = 'true';
    process.env.BFF_SSO_AUTO_REDIRECT = 'true';
    process.env.BFF_SSO_PROVIDERS = 'wust-sso';
    process.env.BFF_SSO_AUTO_PROVIDER = 'wust-sso';
    process.env.BFF_OAUTH_IDP_LOGOUT_URL = 'https://idp.example.com/logout';
    process.env.BFF_OAUTH_CLIENT_ID = 'ia-agentui';
    try {
      const app = createApp(createMockBackendStore([enterpriseTenant]));
      const resp = await app.request('/auth/config', {
        headers: { 'X-Backend-Id': 'tenant-enterprise' },
      });
      expect(resp.status).toBe(200);
      const body = await resp.json();
      expect(body.data.sso).toEqual({
        enabled: true,
        autoRedirect: true,
        defaultProvider: 'wust-sso',
      });
    } finally {
      delete process.env.BFF_SSO_ENABLED;
      delete process.env.BFF_SSO_AUTO_REDIRECT;
      delete process.env.BFF_SSO_PROVIDERS;
      delete process.env.BFF_SSO_AUTO_PROVIDER;
      delete process.env.BFF_OAUTH_IDP_LOGOUT_URL;
      delete process.env.BFF_OAUTH_CLIENT_ID;
    }
  });

  it('auth config:SSO 自动跳转门控只取决于主后端类型——租户记录残留 authMode=intellect-community 不再能关闭它(2026-12-26 生产事故回归)', async () => {
    process.env.BFF_SSO_ENABLED = 'true';
    process.env.BFF_SSO_AUTO_REDIRECT = 'true';
    process.env.BFF_OAUTH_IDP_LOGOUT_URL = 'https://idp.example.com/logout';
    process.env.BFF_OAUTH_CLIENT_ID = 'ia-agentui';
    try {
      // 事故现场:默认租户绑定的仍是企业后端,但 bff-tenants.json 里被单独写入了
      // authMode=intellect-community。旧实现据此返回 community + autoRedirect=false,
      // 登录页退回本地账号密码表单;现在认证模式由主后端类型推导,副本没有话语权。
      const staleTenant = {
        ...enterpriseTenant,
        authMode: 'intellect-community',
      } as BffTenant & { authMode: string };
      const app = createApp(createMockBackendStore([staleTenant]));

      const resp = await app.request('/auth/config', {
        headers: { 'X-Backend-Id': 'tenant-enterprise' },
      });

      expect(resp.status).toBe(200);
      const body = await resp.json();
      expect(body.data.authMode).toBe('intellect-enterprise');
      expect(body.data.sso.autoRedirect).toBe(true);
    } finally {
      delete process.env.BFF_SSO_ENABLED;
      delete process.env.BFF_SSO_AUTO_REDIRECT;
      delete process.env.BFF_OAUTH_IDP_LOGOUT_URL;
      delete process.env.BFF_OAUTH_CLIENT_ID;
    }
  });

  // -------------------------------------------------------------------------
  // POST /auth/login — 企业版
  // -------------------------------------------------------------------------

  it('US1:企业版登录成功 → 200 + Set-Cookie + 不含 token 的 body', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: 'imt_abc123',
          member: {
            id: 'm-001',
            display_name: 'Alice',
            enabled: 1,
            role: 'member',
          },
          email: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-enterprise:9381/api/members/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
      }),
    );

    expect(resp.status).toBe(200);
    const setCookie = resp.headers.get('set-cookie');
    expect(setCookie).toContain('imt_token=imt_abc123');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');
    expect(setCookie).toContain('Path=/');

    const body = await resp.json();
    expect(body.code).toBe(0);
    expect(body.data).toEqual({
      member_id: 'm-001',
      display_name: 'Alice',
      role: 'member',
      email: null,
      tenant_id: 'tenant-enterprise',
    });
    // 关键:token 不在 body(只在 cookie),email 透传(减少 /auth/me probe)
    expect(JSON.stringify(body)).not.toContain('imt_abc123');
  });

  it('US1:企业版登录支持 email → login_name 字段映射(前端社区版字段兼容)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: 'imt_xyz',
          member: {
            id: 'm-002',
            display_name: 'Bob',
            enabled: 1,
            role: 'member',
          },
          email: null,
        }),
        { status: 200 },
      ),
    );

    await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ email: 'bob@example.com', password: 'pw' }),
    });

    // email 映射到 login_name
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ login_name: 'bob@example.com', password: 'pw' }),
      }),
    );
  });

  it('US1:企业版登录失败(401 无效凭据)→ 401 + 无 Set-Cookie', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Invalid credentials' }), {
        status: 401,
      }),
    );

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ login_name: 'alice', password: 'wrong' }),
    });

    expect(resp.status).toBe(401);
    expect(resp.headers.get('set-cookie')).toBeNull();
    const body = await resp.json();
    expect(body.code).toBe(401);
    expect(body.message).toContain('Invalid credentials');
  });

  it('US1:企业版登录失败(429 brute-force 锁定)→ 429 + 透传上游 message', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: 'too_many_attempts',
          message: 'Too many failed attempts. Try again later.',
        }),
        { status: 429 },
      ),
    );

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ login_name: 'alice', password: 'wrong' }),
    });

    expect(resp.status).toBe(429);
    expect(resp.headers.get('set-cookie')).toBeNull();
    const body = await resp.json();
    expect(body.code).toBe(429);
    expect(body.message).toContain('Too many failed attempts');
  });

  it('US1:企业版登录 intellect-team 不可达 → 502', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
    });

    expect(resp.status).toBe(502);
    const body = await resp.json();
    expect(body.code).toBe(502);
    expect(body.message).toContain('intellect-team unreachable');
  });

  it('US1:企业版登录缺 login_name → 400', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ password: 'secret' }),
    });

    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('login_name');
  });

  it('US1:无 X-Backend-Id header + 单租户 → 自动使用该租户(企业版)', async () => {
    // D-04: 只有一个租户时不再静默落 "0",直接使用唯一租户。
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          token: 'imt_single',
          member: { id: 'm-001', display_name: 'Alice', role: 'member' },
          email: null,
        }),
        { status: 200 },
      ),
    );

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-enterprise:9381/api/members/login',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data.tenant_id).toBe('tenant-enterprise');
  });

  it('US1:无 X-Backend-Id header + 多租户 → 400 tenant_required', async () => {
    // D-04: 多租户部署必须显式选择，不能静默认证到默认租户。
    const backendStore = createMockBackendStore([enterpriseTenant, ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.message).toContain('Tenant is unavailable');
  });

  it('US1:单租户 + 未注册的 X-Backend-Id → 400（不得降级 community）', async () => {
    // 单租户部署同样不能接受任意 header，否则会走 RAG 本地登录。
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Backend-Id': 'bogus' },
      body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(resp.status).toBe(400);
  });

  it('US1:多租户 + 未注册的 X-Backend-Id → 400 tenant_required', async () => {
    // 前端历史默认值 '0' 在多租户下不是合法选择。
    const backendStore = createMockBackendStore([enterpriseTenant, ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch');
    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Backend-Id': '0' },
      body: JSON.stringify({ login_name: 'alice', password: 'secret' }),
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(resp.status).toBe(400);
  });

  // -------------------------------------------------------------------------
  // POST /auth/login — 社区版透传
  // -------------------------------------------------------------------------

  it('US1:社区版登录(authMode=intellect-rag)透传到 intellect-rag /api/v1/auth/login', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          data: {
            access_token: 'rag-token-xxx',
            email: 'alice@rag.com',
            nickname: 'Alice',
          },
        }),
        { status: 200 },
      ),
    );

    const resp = await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-rag',
      },
      body: JSON.stringify({ email: 'alice@rag.com', password: 'secret' }),
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/auth/login',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ email: 'alice@rag.com', password: 'secret' }),
      }),
    );

    expect(resp.status).toBe(200);
    // 社区版:不设置 HttpOnly cookie(前端自己存 access_token)
    expect(resp.headers.get('set-cookie')).toBeNull();
    const body = await resp.json();
    expect(body.code).toBe(0);
    expect(body.data.access_token).toBe('rag-token-xxx');
  });

  it('US1:authMode 未设置时默认走社区版透传(向后兼容)', async () => {
    const legacyTenant: BffTenant = {
      id: 'tenant-legacy',
      name: 'Legacy',
      intellectBackendId: 'intellect-rag-default',
      // 无 authMode 字段
      createdAt: '2026-06-26T00:00:00Z',
      updatedAt: '2026-06-26T00:00:00Z',
    };
    const backendStore = createMockBackendStore([legacyTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 }),
      );

    await app.request('/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-legacy',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'p' }),
    });

    // 默认透传到 intellect-rag
    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/auth/login',
      expect.anything(),
    );
  });

  // -------------------------------------------------------------------------
  // GET /auth/me — 企业版
  // -------------------------------------------------------------------------

  it('US1:企业版 /auth/me 有 cookie → 调 intellect-team /api/members/me', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 'm-001',
          display_name: 'Alice',
          role: 'member',
          enabled: 1,
          email: 'alice@enterprise.com',
        }),
        { status: 200 },
      ),
    );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-enterprise:9381/api/members/me',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer imt_abc123',
        }),
      }),
    );

    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data.member_id).toBe('m-001');
    expect(body.data.display_name).toBe('Alice');
    expect(body.data.email).toBe('alice@enterprise.com');
  });

  // -------------------------------------------------------------------------
  // GET /auth/me — 企业版 profile 合并（F-PROFILE-01）
  // -------------------------------------------------------------------------

  function createProfileMergeFixtures() {
    const tenant: BffTenant = {
      ...enterpriseTenant,
      canvasBackendId: 'mock-rag-profile',
    };
    const enterpriseBackendWithTenant: HarnessBackend = {
      ...enterpriseBackend,
      intellectTenantId: 'tenant-zero-0000',
    };
    const ragBackend: HarnessBackend = {
      id: 'mock-rag-profile',
      name: 'Mock RAG',
      type: 'intellect-rag',
      endpoint: 'http://mock-rag:9380',
      adminTokenEnvVar: 'HARNESS_MOCK_RAG_TOKEN',
      adminToken: '',
      capabilities: {
        canvas: true,
        knowledgeBase: true,
        memory: false,
        mcp: false,
        multiTenant: false,
        modelManagement: false,
      },
    };
    return {
      backendStore: createMockBackendStore([tenant]),
      harnessStore: createMockHarnessStore([
        enterpriseBackendWithTenant,
        ragBackend,
      ]),
    };
  }

  it('US1:企业版 /auth/me 合并 rag profile 字段并把合成昵称回退为 display_name', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'admin',
            enabled: 1,
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 0,
            message: 'success',
            data: {
              id: 'mem_abc123',
              nickname: 'mem_abc123',
              email: 'mem_abc123@team.local',
              avatar: 'data:image/png;base64,AAAA',
              timezone: 'Asia/Shanghai',
              language: 'zh',
              color_schema: 'dark',
            },
          }),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://mock-rag:9380/api/v1/users/me',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'X-Intellect-User': 'mem_abc123',
          'X-Intellect-Tenant': 'tenant-zero-0000',
          'X-Intellect-Role': 'admin',
          'X-Intellect-Service-Token': 'svc-test-token',
        }),
      }),
    );
    const body = await resp.json();
    expect(body.data.member_id).toBe('mem_abc123');
    expect(body.data.display_name).toBe('Alice');
    expect(body.data.email).toBe('alice@enterprise.com');
    expect(body.data.nickname).toBe('Alice');
    expect(body.data.avatar).toBe('data:image/png;base64,AAAA');
    expect(body.data.timezone).toBe('Asia/Shanghai');
    expect(body.data.language).toBe('zh');
    expect(body.data.color_schema).toBe('dark');
  });

  it('US1:企业版 /auth/me 保留用户自定义 nickname，profile 不可用则降级回 gateway 字段', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 0,
            data: {
              id: 'mem_abc123',
              nickname: '自定义用户名',
              email: 'alice@enterprise.com',
              avatar: null,
              timezone: null,
            },
          }),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });
    const body = await resp.json();
    expect(body.data.nickname).toBe('自定义用户名');
    expect(body.data.avatar).toBeNull();

    // Second round: the rag profile call fails -> gateway fields still returned.
    const app2 = createApp(
      createMockBackendStore([
        { ...enterpriseTenant, canvasBackendId: 'mock-rag-profile' },
      ]),
      session,
      harnessStore,
    );
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockRejectedValueOnce(new Error('rag unreachable'));
    const resp2 = await app2.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });
    expect(resp2.status).toBe(200);
    const body2 = await resp2.json();
    expect(body2.data.member_id).toBe('mem_abc123');
    expect(body2.data.nickname).toBe('Alice');
    expect(body2.data.avatar).toBeNull();
  });

  // -------------------------------------------------------------------------
  // kbapp-profile Phase 1: GET /auth/me — kb-app profile source + rollback
  // -------------------------------------------------------------------------

  it('kbapp-profile: BFF_PROFILE_SOURCE=kbapp 调 kb-app /api/v1/users/me 合并偏好', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_SOURCE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'admin',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 0,
            message: 'success',
            data: {
              id: 'local-abc123',
              nickname: 'Alice',
              display_name: 'Alice',
              email: 'alice@enterprise.com',
              avatar: 'data:image/png;base64,AAAA',
              timezone: 'Asia/Shanghai',
              language: 'zh',
              color_schema: 'dark',
            },
          }),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });
    expect(resp.status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://mock-kb-admin:9381/kb/admin/api/v1/users/me',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          'X-Intellect-User': 'mem_abc123',
          'X-Intellect-Tenant': 'tenant-zero-0000',
          'X-Intellect-Role': 'admin',
          'X-Intellect-Service-Token': 'svc-test-token',
        }),
      }),
    );
    const body = await resp.json();
    expect(body.data.member_id).toBe('mem_abc123');
    expect(body.data.display_name).toBe('Alice');
    expect(body.data.nickname).toBe('Alice');
    expect(body.data.avatar).toBe('data:image/png;base64,AAAA');
    expect(body.data.timezone).toBe('Asia/Shanghai');
    expect(body.data.language).toBe('zh');
    expect(body.data.color_schema).toBe('dark');
  });

  it('kbapp-profile: kb-app profile 失败时降级回 gateway 身份字段', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_SOURCE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockRejectedValueOnce(new Error('kb-app unreachable'));

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data.member_id).toBe('mem_abc123');
    expect(body.data.nickname).toBe('Alice');
    expect(body.data.avatar).toBeNull();
    expect(body.data.timezone).toBeNull();
  });

  it('kbapp-profile: 未设 BFF_PROFILE_SOURCE 时回退 rag 旧来源（默认回滚）', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 0,
            data: { nickname: 'Alice', timezone: 'Asia/Shanghai' },
          }),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });
    expect(resp.status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://mock-rag:9380/api/v1/users/me',
      expect.objectContaining({ method: 'GET' }),
    );
    const body = await resp.json();
    expect(body.data.timezone).toBe('Asia/Shanghai');
  });

  // -------------------------------------------------------------------------
  // kbapp-profile Phase 1: PATCH /auth/me
  // -------------------------------------------------------------------------

  it('kbapp-profile: 企业 PATCH + BFF_PROFILE_WRITE=kbapp 走 kb-app 白名单写', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_WRITE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'admin',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 0,
            message: 'success',
            data: { timezone: 'Asia/Shanghai', avatar: null },
          }),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        avatar: 'data:image/png;base64,AAAA',
        timezone: 'Asia/Shanghai',
      }),
    });
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.code).toBe(0);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://mock-kb-admin:9381/kb/admin/api/v1/users/me',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          'X-Intellect-User': 'mem_abc123',
          'X-Intellect-Tenant': 'tenant-zero-0000',
          'X-Intellect-Role': 'admin',
          'X-Intellect-Service-Token': 'svc-test-token',
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          avatar: 'data:image/png;base64,AAAA',
          timezone: 'Asia/Shanghai',
        }),
      }),
    );
  });

  it('kbapp-profile: 企业 PATCH 默认/rag 开关走 rag 回退路径', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: 0, message: 'success', data: true }),
          {
            status: 200,
          },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ timezone: 'Asia/Shanghai' }),
    });
    expect(resp.status).toBe(200);
    expect((await resp.json()).code).toBe(0);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://mock-rag:9380/api/v1/users/me',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('kbapp-profile: 企业 PATCH 拒绝身份/密码字段（400，不调用上游）', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_WRITE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    for (const payload of [
      { display_name: 'x' },
      { nickname: 'x' },
      { email: 'x@y.com' },
      { password: 'x', new_password: 'y' },
      { role: 'admin' },
      { timezone: 'Asia/Shanghai', display_name: 'x' },
    ]) {
      const resp = await app.request('/auth/me', {
        method: 'PATCH',
        headers: {
          'X-Backend-Id': 'tenant-enterprise',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      expect(resp.status).toBe(400);
      const body = await resp.json();
      expect(body.code).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('kbapp-profile: 企业 PATCH 无 session / 空 body / 非法 JSON → 401/400', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const noSessionApp = createApp(backendStore, undefined, harnessStore);
    const resp401 = await noSessionApp.request('/auth/me', {
      method: 'PATCH',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
      body: JSON.stringify({ timezone: 'Asia/Shanghai' }),
    });
    expect(resp401.status).toBe(401);

    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    const resp400 = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    expect(resp400.status).toBe(400);

    const respBadJson = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: 'null',
    });
    expect(respBadJson.status).toBe(400);
  });

  it('kbapp-profile: 企业 PATCH kb-app 返回业务错误码时原样透传', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_WRITE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 101,
            message: 'invalid timezone',
            data: false,
          }),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ timezone: 'Mars/Olympus' }),
    });
    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.code).toBe(101);
    expect(body.message).toBe('invalid timezone');
  });

  it('kbapp-profile: 企业 PATCH BFF_PROFILE_WRITE 未设时跟随 BFF_PROFILE_SOURCE=kbapp', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_SOURCE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: 0, message: 'success', data: true }),
          {
            status: 200,
          },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ timezone: 'Asia/Shanghai' }),
    });
    expect(resp.status).toBe(200);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://mock-kb-admin:9381/kb/admin/api/v1/users/me',
      expect.objectContaining({ method: 'PATCH' }),
    );
  });

  it('kbapp-profile: 企业 PATCH 超限 body → 413，字段过多/超长字段名 → 400', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_WRITE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const hugeBody = JSON.stringify({
      avatar: 'data:image/png;base64,' + 'A'.repeat(512 * 1024),
    });
    const resp413 = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: hugeBody,
    });
    expect(resp413.status).toBe(413);
    expect((await resp413.json()).code).toBe(413);

    const many = JSON.stringify(
      Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}`, 'x'])),
    );
    const respMany = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: many,
    });
    expect(respMany.status).toBe(400);

    const longName = 'x'.repeat(100);
    const respLong = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ [longName]: 'v' }),
    });
    expect(respLong.status).toBe(400);
    const longMsg = (await respLong.json()).message as string;
    expect(longMsg.length).toBeLessThan(200);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('kbapp-profile: 企业 PATCH kb-app 上游 401（服务令牌配置错）→ 502 而非 401', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.BFF_PROFILE_WRITE = 'kbapp';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'member',
            email: 'alice@enterprise.com',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            code: 401,
            data: null,
            message: "<Unauthorized '401: Unauthorized'>",
          }),
          { status: 401 },
        ),
      );

    const resp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ timezone: 'Asia/Shanghai' }),
    });
    expect(resp.status).toBe(502);
    const body = await resp.json();
    expect(body.code).toBe(502);
  });

  it('kbapp-profile: 社区 PATCH 带 Authorization 透传 rag /api/v1/users/me', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ code: 0, message: 'success', data: true }),
        {
          status: 200,
        },
      ),
    );
    const resp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-rag',
        Authorization: 'Bearer community-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ nickname: 'New Name', timezone: 'Asia/Shanghai' }),
    });
    expect(resp.status).toBe(200);
    expect((await resp.json()).code).toBe(0);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/users/me',
      expect.objectContaining({
        method: 'PATCH',
        headers: expect.objectContaining({
          Authorization: 'Bearer community-token',
        }),
        body: JSON.stringify({
          nickname: 'New Name',
          timezone: 'Asia/Shanghai',
        }),
      }),
    );

    const noAuthResp = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-rag',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ timezone: 'Asia/Shanghai' }),
    });
    expect(noAuthResp.status).toBe(401);
  });

  it('kbapp-profile: 跨站 Origin/Referer 的 PATCH /auth/me 被 403 拒绝（SEC-KBP-05）', async () => {
    const { backendStore, harnessStore } = createProfileMergeFixtures();
    const session: AuthSession = {
      token: 'imt_abc123',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session, harnessStore);
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    process.env.CORS_ALLOWED_ORIGINS = 'https://ai.wust.edu.cn';

    const body = JSON.stringify({ timezone: 'Asia/Shanghai' });

    const badOrigin = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
      },
      body,
    });
    expect(badOrigin.status).toBe(403);
    expect((await badOrigin.json()).code).toBe(403);

    const badReferer = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
        Referer: 'https://evil.example/page',
      },
      body,
    });
    expect(badReferer.status).toBe(403);

    // 允许来源放行到下游（mock gateway /me → kb-app PATCH）
    process.env.BFF_PROFILE_WRITE = 'kbapp';
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-test-token';
    process.env.KB_PLATFORM_URL = 'http://mock-kb-admin:9381/kb/admin';
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'mem_abc123',
            display_name: 'Alice',
            role: 'admin',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ code: 0, message: 'success', data: true }),
          { status: 200 },
        ),
      );
    const goodOrigin = await app.request('/auth/me', {
      method: 'PATCH',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        'Content-Type': 'application/json',
        Origin: 'https://ai.wust.edu.cn',
      },
      body,
    });
    expect(goodOrigin.status).toBe(200);
    expect((await goodOrigin.json()).code).toBe(0);
  });

  it('US1:企业版 /auth/me 无 cookie(session 缺失)→ 401', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore); // 不注入 session

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(401);
    const body = await resp.json();
    expect(body.code).toBe(401);
    expect(body.message).toContain('no valid session');
  });

  it('US1:企业版 /auth/me token 无效(intellect-team 返回 401)→ 401', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const session: AuthSession = {
      token: 'imt_invalid',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'token expired' }), { status: 401 }),
    );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(401);
  });

  // -------------------------------------------------------------------------
  // GET /auth/me — 社区版
  // -------------------------------------------------------------------------

  it('US1:社区版 /auth/me 透传到 intellect-rag /api/v1/users/me(带 Authorization)', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          code: 0,
          data: {
            id: 'u-1',
            email: 'alice@rag.com',
            nickname: 'Alice',
            role: 'user',
          },
        }),
        { status: 200 },
      ),
    );

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: {
        'X-Backend-Id': 'tenant-rag',
        Authorization: 'Bearer rag-access-token',
      },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/users/me',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({
          Authorization: 'Bearer rag-access-token',
        }),
      }),
    );

    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data.email).toBe('alice@rag.com');
  });

  // -------------------------------------------------------------------------
  // POST /auth/register — 企业版
  // -------------------------------------------------------------------------

  it('US2:企业版注册成功 → 201 + {member_id, registration_pending}', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ member_id: 'm-new', registration_pending: 0 }),
          { status: 201 },
        ),
      );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'newuser',
        password: 'pw123',
        display_name: 'New User',
        email: 'new@enterprise.com',
        invite_code: 'inv-e2e-1',
      }),
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-enterprise:9381/api/members/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          login_name: 'newuser',
          password: 'pw123',
          display_name: 'New User',
          email: 'new@enterprise.com',
          invite_code: 'inv-e2e-1',
        }),
      }),
    );

    expect(resp.status).toBe(201);
    const body = await resp.json();
    expect(body.code).toBe(0);
    expect(body.data.member_id).toBe('m-new');
    expect(body.data.registration_pending).toBe(0);
  });

  it('US2:企业版注册带 invite_code → 原样透传网关;网关 400 提及 invite 时返回可自助修复文案', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Missing invite code' }), {
        status: 400,
      }),
    );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'invited',
        password: 'pw123',
        display_name: 'Invited User',
        invite_code: ' INVITE-2026 ',
      }),
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-enterprise:9381/api/members/register',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          login_name: 'invited',
          password: 'pw123',
          display_name: 'Invited User',
          invite_code: 'INVITE-2026',
        }),
      }),
    );
    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.message).toContain('邀请码');
  });

  it('US2/D6:网关结构化 400 code=invite_required → 转译可自助修复文案(优先于正则兜底)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            message: 'Registration requires a valid invite code',
            code: 'invite_required',
          },
        }),
        { status: 400 },
      ),
    );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'invited',
        password: 'pw123',
        display_name: 'Invited User',
        invite_code: 'inv-bad',
      }),
    });

    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.message).toBe('注册需要邀请码,请向管理员获取后重试');
  });

  it('US2/D6:结构化 400 code=invite_used / invite_expired → 分别转译', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);
    const cases: Array<[string, string]> = [
      ['invite_used', '邀请码已被使用'],
      ['invite_expired', '邀请码已过期,请向管理员重新获取'],
      ['invite_revoked', '邀请码已被管理员撤销,请向管理员重新获取'],
      ['display_name_taken', '显示名已被占用,请更换后重试'],
    ];
    for (const [code, expected] of cases) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: code, code } }), {
          status: 400,
        }),
      );
      const resp = await app.request('/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Backend-Id': 'tenant-enterprise',
        },
        body: JSON.stringify({
          login_name: 'invited',
          password: 'pw123',
          display_name: 'Invited User',
          invite_code: 'IM-CH-XXXXXXXX',
        }),
      });
      expect(resp.status).toBe(400);
      expect((await resp.json()).message).toBe(expected);
    }
  });

  it('US2:企业版注册支持 nickname→display_name 字段映射', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ member_id: 'm-nick', registration_pending: 1 }),
          { status: 201 },
        ),
      );

    await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        email: 'nick@enterprise.com',
        password: 'pw',
        nickname: 'NickName',
        invite_code: 'inv-3',
      }),
    });

    // email→login_name, nickname→display_name
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({
          login_name: 'nick@enterprise.com',
          password: 'pw',
          display_name: 'NickName',
          email: 'nick@enterprise.com',
          invite_code: 'inv-3',
        }),
      }),
    );
  });

  it('US2:企业版注册冲突(login_name 已存在)→ 409', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'login_name already in use' }), {
        status: 409,
      }),
    );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'existing',
        password: 'pw',
        display_name: 'Dup',
        invite_code: 'inv-4',
      }),
    });

    expect(resp.status).toBe(409);
    const body = await resp.json();
    expect(body.code).toBe(409);
    expect(body.message).toContain('Registration conflict');
  });

  it('US2/4.18.1:注册门关闭（env 未设）→ 403 不透传', async () => {
    delete process.env.BFF_AUTH_REGISTER_ENABLED;
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'x',
        password: 'p',
        display_name: 'X',
        invite_code: 'inv-1',
      }),
    });

    expect(resp.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('US2/4.18.1:企业版注册缺邀请码 → 403（门开也拒）', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'x',
        password: 'p',
        display_name: 'X',
      }),
    });

    expect(resp.status).toBe(403);
    const body = await resp.json();
    expect(body.message).toContain('invite code');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('US2:企业版注册开关关闭 → 403', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'registration disabled' }), {
        status: 403,
      }),
    );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'x',
        password: 'p',
        display_name: 'X',
        invite_code: 'inv-2',
      }),
    });

    expect(resp.status).toBe(403);
    const body = await resp.json();
    expect(body.message).toContain('Registration disabled');
  });

  it('US2:企业版注册 intellect-team 不可达 → 502', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({
        login_name: 'x',
        password: 'p',
        display_name: 'X',
        invite_code: 'inv-5',
      }),
    });

    expect(resp.status).toBe(502);
  });

  it('US2:企业版注册缺必填字段 → 400', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-enterprise',
      },
      body: JSON.stringify({ password: 'p' }),
    });

    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.message).toContain('required');
  });

  // -------------------------------------------------------------------------
  // POST /auth/register — 社区版透传
  // -------------------------------------------------------------------------

  it('US2:社区版注册透传到 intellect-rag /api/v1/users', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'u-new' }), { status: 201 }),
      );

    const resp = await app.request('/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Backend-Id': 'tenant-rag',
      },
      body: JSON.stringify({ email: 'a@b.com', password: 'p', nickname: 'A' }),
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/users',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          email: 'a@b.com',
          password: 'p',
          nickname: 'A',
        }),
      }),
    );

    expect(resp.status).toBe(201);
  });

  // -------------------------------------------------------------------------
  // POST /auth/logout — 企业版
  // -------------------------------------------------------------------------

  it('US2:企业版登出成功 → 200 + 清 cookie + 调 intellect-team /api/members/logout', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const session: AuthSession = {
      token: 'imt_logout',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    const resp = await app.request('/auth/logout', {
      method: 'POST',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-enterprise:9381/api/members/logout',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer imt_logout',
        }),
      }),
    );

    expect(resp.status).toBe(200);
    // cookie 应被清除(Max-Age=0 或空值)
    const setCookie = resp.headers.get('set-cookie');
    expect(setCookie).toMatch(/imt_token=;/);
    const body = await resp.json();
    expect(body.data.logged_out).toBe(true);
  });

  it('US2:企业版登出后 /auth/me 返回 401(无有效 session)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    // 登出后 cookie 已清,auth-session 中间件无法提取 token → 无 session
    const app = createApp(backendStore); // 不注入 session

    const resp = await app.request('/auth/me', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(401);
  });

  it('US2:企业版登出 intellect-team 不可达 → 仍清 cookie + 200(本地登出成功)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const session: AuthSession = {
      token: 'imt_x',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );

    const resp = await app.request('/auth/logout', {
      method: 'POST',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    // 网络错误也清 cookie(本地登出),返回 200(用户视角已登出,与社区版行为一致)
    expect(resp.status).toBe(200);
    const setCookie = resp.headers.get('set-cookie');
    expect(setCookie).toMatch(/imt_token=;/);
    const body = await resp.json();
    expect(body.data.logged_out).toBe(true);
  });

  it('US2:企业版登出 token 已过期(intellect-team 返回 401)→ 仍清 cookie + 200(用户视角已登出)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const session: AuthSession = {
      token: 'imt_expired',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    };
    const app = createApp(backendStore, session);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'token expired' }), { status: 401 }),
    );

    const resp = await app.request('/auth/logout', {
      method: 'POST',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    // 上游 401 但本地 cookie 已清,返回 200(用户视角已登出)
    expect(resp.status).toBe(200);
    const setCookie = resp.headers.get('set-cookie');
    expect(setCookie).toMatch(/imt_token=;/);
    const body = await resp.json();
    expect(body.data.logged_out).toBe(true);
  });

  it('US2:无 cookie 登出也清 cookie + 200(防御性,允许登出已过期会话)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore); // 不注入 session

    const resp = await app.request('/auth/logout', {
      method: 'POST',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    expect(resp.headers.get('set-cookie')).toMatch(/imt_token=;/);
    const body = await resp.json();
    expect(body.data.logged_out).toBe(true);
  });

  // -------------------------------------------------------------------------
  // POST /auth/logout — 社区版透传
  // -------------------------------------------------------------------------

  it('US2:社区版登出透传到 intellect-rag /api/v1/auth/logout(带 Authorization)', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), { status: 200 }),
      );

    const resp = await app.request('/auth/logout', {
      method: 'POST',
      headers: {
        'X-Backend-Id': 'tenant-rag',
        Authorization: 'Bearer rag-token',
      },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/auth/logout',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer rag-token',
        }),
      }),
    );

    expect(resp.status).toBe(200);
  });

  // -------------------------------------------------------------------------
  // GET /auth/login/channels — OAuth 渠道列表
  // -------------------------------------------------------------------------

  it('US3:企业版 SSO 关闭 → channels 返回空列表，不请求上游', async () => {
    delete process.env.BFF_SSO_ENABLED;
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const resp = await app.request('/auth/login/channels', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    const body = await resp.json();
    expect(body.data).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('US3:企业版 SSO 关闭 → 登录请求被拒绝（回登录页 sso_disabled）', async () => {
    delete process.env.BFF_SSO_ENABLED;
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const resp = await app.request('/auth/login/wust-sso', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location')).toContain('ssoError=sso_disabled');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('US3:社区版 channels 透传到 intellect-rag', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ channel: 'github', display_name: 'GitHub' }]),
          { status: 200 },
        ),
      );

    const resp = await app.request('/auth/login/channels', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-rag' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://mock-rag:9380/api/v1/auth/login/channels',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(resp.status).toBe(200);
  });

  // -------------------------------------------------------------------------
  // GET /auth/login/:channel — OAuth 授权重定向
  // -------------------------------------------------------------------------

  it('US3:企业版 login/{channel} 调 intellect-team GET /api/oauth/login/{provider} 并透传 302', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      // intellect-team P4a-4 返回 302 + Location(BFF 透传)
      new Response(null, {
        status: 302,
        headers: {
          Location:
            'https://github.com/login/oauth/authorize?client_id=x&state=abc',
        },
      }),
    );

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    // 验证调 GET /api/oauth/login/github?usage=login&redirect_uri=...(redirect: manual 不跟随)
    // F-CB-01:BFF 必须显式传公开回调,否则 intellect-team 推导自身回调、IdP 回调落不到 BFF。
    // 无 env、无转发头时按请求推导:http://localhost/api/bff/auth/oauth/callback
    expect(fetchMock).toHaveBeenCalledWith(
      `http://mock-enterprise:9381/api/oauth/login/github?usage=login&redirect_uri=${encodeURIComponent('http://localhost/api/bff/auth/oauth/callback')}`,
      expect.objectContaining({
        method: 'GET',
        redirect: 'manual',
      }),
    );

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location')).toBe(
      'https://github.com/login/oauth/authorize?client_id=x&state=abc',
    );
  });

  it('M2:企业版 login/{channel}?probe=1 → 透传 probe 且不落 state cookie', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: {
          Location:
            'https://github.com/login/oauth/authorize?client_id=x&state=abc',
        },
      }),
    );

    const resp = await app.request('/auth/login/github?probe=1', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `http://mock-enterprise:9381/api/oauth/login/github?usage=login&probe=1&redirect_uri=${encodeURIComponent('http://localhost/api/bff/auth/oauth/callback')}`,
      expect.objectContaining({ method: 'GET', redirect: 'manual' }),
    );
    expect(resp.status).toBe(302);
    // probe 由服务端发起:不设置 oauth_state Cookie
    expect(resp.headers.get('set-cookie')).toBeNull();
  });

  it('US3:企业版 login/{channel} 优先使用 BFF_OAUTH_REDIRECT_URI(env 显式回调)', async () => {
    process.env.BFF_OAUTH_REDIRECT_URI =
      'https://agentui.example.edu.cn/api/bff/auth/oauth/callback';
    try {
      const backendStore = createMockBackendStore([enterpriseTenant]);
      const app = createApp(backendStore);

      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: {
            Location:
              'https://github.com/login/oauth/authorize?client_id=x&state=abc',
          },
        }),
      );

      await app.request('/auth/login/github', {
        method: 'GET',
        headers: { 'X-Backend-Id': 'tenant-enterprise' },
      });

      // env 显式回调优先于请求头推导(生产推荐,防 Host 伪造)
      expect(fetchMock).toHaveBeenCalledWith(
        `http://mock-enterprise:9381/api/oauth/login/github?usage=login&redirect_uri=${encodeURIComponent('https://agentui.example.edu.cn/api/bff/auth/oauth/callback')}`,
        expect.objectContaining({ method: 'GET', redirect: 'manual' }),
      );
    } finally {
      delete process.env.BFF_OAUTH_REDIRECT_URI;
    }
  });

  it('US3:企业版 login/{channel} env 回调形态异常时告警一次仍按配置使用(评审 F-Q4)', async () => {
    process.env.BFF_OAUTH_REDIRECT_URI =
      'https://agentui.example.edu.cn/some/other/path';
    resetOAuthConfigWarning();
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const backendStore = createMockBackendStore([enterpriseTenant]);
      const app = createApp(backendStore);
      const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(null, {
          status: 302,
          headers: { Location: 'https://x/auth?state=s' },
        }),
      );

      // 第一次请求:触发告警,仍按配置值使用(最终由 IdP 白名单 fail-closed)
      await app.request('/auth/login/github', {
        method: 'GET',
        headers: { 'X-Backend-Id': 'tenant-enterprise' },
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0]?.[0])).toContain(
        '/api/bff/auth/oauth/callback',
      );
      expect(fetchMock).toHaveBeenCalledWith(
        `http://mock-enterprise:9381/api/oauth/login/github?usage=login&redirect_uri=${encodeURIComponent('https://agentui.example.edu.cn/some/other/path')}`,
        expect.objectContaining({ method: 'GET', redirect: 'manual' }),
      );

      // 第二次请求:告警只发一次,不刷屏
      await app.request('/auth/login/github', {
        method: 'GET',
        headers: { 'X-Backend-Id': 'tenant-enterprise' },
      });
      expect(warnSpy).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
      delete process.env.BFF_OAUTH_REDIRECT_URI;
      resetOAuthConfigWarning();
    }
  });

  it('US3:企业版 login/{channel} 多级代理转发头取第一跳(评审 F-Q1)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(null, {
        status: 302,
        headers: {
          Location:
            'https://github.com/login/oauth/authorize?client_id=x&state=abc',
        },
      }),
    );

    await app.request('/auth/login/github', {
      method: 'GET',
      headers: {
        'X-Backend-Id': 'tenant-enterprise',
        // 多级代理链:逗号分隔 + 夹带空白
        'X-Forwarded-Proto': 'https, http',
        'X-Forwarded-Host': 'ai.wust.edu.cn, inner.example:9391',
      },
    });

    expect(fetchMock).toHaveBeenCalledWith(
      `http://mock-enterprise:9381/api/oauth/login/github?usage=login&redirect_uri=${encodeURIComponent('https://ai.wust.edu.cn/api/bff/auth/oauth/callback')}`,
      expect.objectContaining({ method: 'GET', redirect: 'manual' }),
    );
  });

  it('US3:企业版 login/{channel} intellect-team 返回非 302(错误)→ 302 回登录页+错误参数(agentui-sso-logout-loop B1)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      // intellect-team 返回 400(provider 不存在)
      new Response(JSON.stringify({ error: 'provider not found' }), {
        status: 400,
      }),
    );

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    // B1:浏览器导航 302 到登录页并携带 ssoError（替换原 400 透传/裸 JSON）
    expect(resp.status).toBe(302);
    expect(resp.headers.get('location')).toContain(
      '/login-next?ssoError=idp_error',
    );
  });

  it('US3:企业版 logout 配置 IDP_LOGOUT_URL → 响应携带 idp_logout_url(A2)', async () => {
    process.env.BFF_OAUTH_IDP_LOGOUT_URL = 'http://127.0.0.1:8000/api/logout';
    process.env.BFF_OAUTH_EXPECTED_AUD = 'ia-intellect-team';
    process.env.BFF_OAUTH_REDIRECT_URI =
      'http://localhost:9391/api/bff/auth/oauth/callback';
    try {
      const backendStore = createMockBackendStore([enterpriseTenant]);
      const app = createApp(
        backendStore,
        undefined,
        createMockHarnessStore([enterpriseBackend]),
      );

      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(null, { status: 204 }),
      );

      const resp = await app.request('/auth/logout', {
        method: 'POST',
        headers: {
          'X-Backend-Id': 'tenant-enterprise',
          Cookie: 'imt_token=imt_fake',
        },
      });

      const body = (await resp.json()) as {
        data?: { logged_out?: boolean; idp_logout_url?: string };
      };
      expect(body.data?.logged_out).toBe(true);
      expect(body.data?.idp_logout_url).toContain('/api/logout');
      expect(body.data?.idp_logout_url).toContain('post_logout_redirect_uri=');
      expect(body.data?.idp_logout_url).toContain(
        'client_id=ia-intellect-team',
      );
      // 回跳 origin 取 env 回调的 origin（9391），而非代理链下失真的请求 Host（9390）
      expect(body.data?.idp_logout_url).toContain(
        'post_logout_redirect_uri=http%3A%2F%2Flocalhost%3A9391%2F',
      );
    } finally {
      delete process.env.BFF_OAUTH_IDP_LOGOUT_URL;
      delete process.env.BFF_OAUTH_EXPECTED_AUD;
      delete process.env.BFF_OAUTH_REDIRECT_URI;
    }
  });

  it('US3:企业版 logout 可用 BFF_OAUTH_POST_LOGOUT_REDIRECT_URI 覆盖回跳（白名单兜底）', async () => {
    process.env.BFF_OAUTH_IDP_LOGOUT_URL = 'http://127.0.0.1:8000/api/logout';
    process.env.BFF_OAUTH_REDIRECT_URI =
      'http://localhost:9391/api/bff/auth/oauth/callback';
    process.env.BFF_OAUTH_POST_LOGOUT_REDIRECT_URI =
      'http://localhost:9391/api/bff/auth/oauth/callback?logged_out=1';
    try {
      const app = createApp(
        createMockBackendStore([enterpriseTenant]),
        undefined,
        createMockHarnessStore([enterpriseBackend]),
      );
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(null, { status: 204 }),
      );

      const resp = await app.request('/auth/logout', {
        method: 'POST',
        headers: {
          'X-Backend-Id': 'tenant-enterprise',
          Cookie: 'imt_token=imt_fake',
        },
      });

      const body = (await resp.json()) as {
        data?: { idp_logout_url?: string };
      };
      expect(body.data?.idp_logout_url).toContain(
        'post_logout_redirect_uri=http%3A%2F%2Flocalhost%3A9391%2Fapi%2Fbff%2Fauth%2Foauth%2Fcallback%3Flogged_out%3D1',
      );
    } finally {
      delete process.env.BFF_OAUTH_IDP_LOGOUT_URL;
      delete process.env.BFF_OAUTH_REDIRECT_URI;
      delete process.env.BFF_OAUTH_POST_LOGOUT_REDIRECT_URI;
    }
  });

  it('US3:登出回跳的跨源覆盖值被忽略，回落登录页', async () => {
    process.env.BFF_OAUTH_IDP_LOGOUT_URL = 'http://127.0.0.1:8000/api/logout';
    process.env.BFF_OAUTH_REDIRECT_URI =
      'http://localhost:9391/api/bff/auth/oauth/callback';
    process.env.BFF_OAUTH_POST_LOGOUT_REDIRECT_URI =
      'https://evil.example.com/logout-done';
    try {
      const app = createApp(
        createMockBackendStore([enterpriseTenant]),
        undefined,
        createMockHarnessStore([enterpriseBackend]),
      );
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        new Response(null, { status: 204 }),
      );

      const resp = await app.request('/auth/logout', {
        method: 'POST',
        headers: {
          'X-Backend-Id': 'tenant-enterprise',
          Cookie: 'imt_token=imt_fake',
        },
      });

      const body = (await resp.json()) as {
        data?: { idp_logout_url?: string };
      };
      expect(body.data?.idp_logout_url).not.toContain('evil.example.com');
      expect(body.data?.idp_logout_url).toContain(
        'post_logout_redirect_uri=http%3A%2F%2Flocalhost%3A9391%2Flogin-next',
      );
    } finally {
      delete process.env.BFF_OAUTH_IDP_LOGOUT_URL;
      delete process.env.BFF_OAUTH_REDIRECT_URI;
      delete process.env.BFF_OAUTH_POST_LOGOUT_REDIRECT_URI;
    }
  });

  it('US3:登出兜底回跳落在 oauth/callback 且带 logged_out=1 → 302 回登录页', async () => {
    process.env.BFF_OAUTH_REDIRECT_URI =
      'http://localhost:9391/api/bff/auth/oauth/callback';
    try {
      const app = createApp(createMockBackendStore([enterpriseTenant]));
      const resp = await app.request('/auth/oauth/callback?logged_out=1', {
        method: 'GET',
      });

      expect(resp.status).toBe(302);
      expect(resp.headers.get('location')).toBe(
        'http://localhost:9391/login-next?signed_out=1',
      );
    } finally {
      delete process.env.BFF_OAUTH_REDIRECT_URI;
    }
  });

  it('US3:企业版 login/{channel} 302 但缺 Location 头 → 302 回登录页+错误参数(B1)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      // 异常:302 但无 Location
      new Response(null, { status: 302 }),
    );

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location')).toContain(
      '/login-next?ssoError=idp_invalid_response',
    );
  });

  it('US3:企业版 login/{channel} intellect-team 不可达 → 302 回登录页+错误参数(B1)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location')).toContain(
      '/login-next?ssoError=idp_unavailable',
    );
  });

  it('US3:社区版 login/{channel} 302 重定向到 intellect-rag', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-rag' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location')).toBe(
      'http://mock-rag:9380/api/v1/auth/login/github',
    );
  });

  // -------------------------------------------------------------------------
  // GET /auth/oauth/callback — OAuth 回调 + token 签发
  // -------------------------------------------------------------------------

  it('US3:企业版 callback 成功 → 302 + Set-Cookie（直接使用 callback 返回的 token）', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      // callback 已签发 token，无需二次调用 /api/members/{id}/token
      new Response(
        JSON.stringify({
          ok: true,
          provider_id: 'github',
          member_id: 'm-oauth-001',
          token: 'imt_oauth_token_xxx',
          claims: { sub: 'gh:123' },
        }),
        { status: 200 },
      ),
    );

    const resp = await app.request(
      '/auth/oauth/callback?code=gh-code&state=gh-state',
      { method: 'GET', headers: { 'X-Backend-Id': 'tenant-enterprise' } },
    );

    // 仅调用一次 callback，不再调用 token 签发端点
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://mock-enterprise:9381/api/oauth/callback?code=gh-code&state=gh-state&include_idp_tokens=1',
      expect.objectContaining({ method: 'GET' }),
    );

    expect(resp.status).toBe(302);
    // 验证 Set-Cookie
    const setCookie = resp.headers.get('set-cookie');
    expect(setCookie).toContain('imt_token=imt_oauth_token_xxx');
    expect(setCookie).toContain('HttpOnly');
    // 验证重定向到前端首页
    expect(resp.headers.get('location')).toBe('/');
  });

  it('US3:企业版 callback 返回 idp_tokens → 保存 IdP 会话并下发 bff_idp_session（uid 自动绑定线索）', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'auth-idp-'));
    process.env.BFF_IDP_TOKEN_STORE_FILE = join(dir, 'map.json');
    try {
      const backendStore = createMockBackendStore([enterpriseTenant]);
      const app = createApp(backendStore);
      const b64 = (obj: Record<string, unknown>) =>
        Buffer.from(JSON.stringify(obj)).toString('base64url');
      const jwt = (payload: Record<string, unknown>) =>
        `${b64({ alg: 'RS256' })}.${b64(payload)}.sig`;

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            provider_id: 'wust-sso',
            member_id: 'm-1',
            token: 'imt_token_xxx',
            claims: { sub: '202513704167' },
            idp_tokens: {
              access_token: jwt({
                sub: '202513704167',
                id: 'uuid-1',
                name: '202513704167',
              }),
              id_token: jwt({
                sub: '202513704167',
                id: 'uuid-1',
                name: '202513704167',
              }),
              refresh_token: 'r-1',
              expires_in: 900,
            },
          }),
          { status: 200 },
        ),
      );

      const resp = await app.request('/auth/oauth/callback?code=c&state=s', {
        method: 'GET',
        headers: { 'X-Backend-Id': 'tenant-enterprise' },
      });

      expect(resp.status).toBe(302);
      const setCookie = resp.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('imt_token=imt_token_xxx');
      expect(setCookie).toContain('bff_idp_session=');

      // 会话键是随机能力凭证（idpSessionKey 忽略 subject 参数），从下发 cookie 取真实键；
      // cookie 值经 URL 编码（: → %3A），需先解码再查 store（等价于下次请求 getCookie 的行为）。
      const idpSessionCookie = decodeURIComponent(
        setCookie.match(/bff_idp_session=([^;]+)/)?.[1] ?? '',
      );
      expect(idpSessionCookie).toBeTruthy();
      expect(getIdpTokens(idpSessionCookie)).toMatchObject({
        subject: '202513704167',
        idpUserId: 'uuid-1',
        loginName: '202513704167',
      });
    } finally {
      delete process.env.BFF_IDP_TOKEN_STORE_FILE;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('US3:企业版 callback 缺 code 参数 → 400', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    const resp = await app.request('/auth/oauth/callback?state=abc', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(400);
  });

  it('US3:企业版 callback intellect-team callback 返回 ok=false → 302 降级', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, error: 'invalid code' }), {
        status: 200,
      }),
    );

    const resp = await app.request('/auth/oauth/callback?code=x&state=y', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location') || '').toContain('ssoFallback=1');
  });

  it('US3:企业版 callback 403 member_disabled → account_disabled', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'member_disabled' }), {
        status: 403,
      }),
    );

    const resp = await app.request('/auth/oauth/callback?code=x&state=y', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location') || '').toContain(
      'ssoError=account_disabled',
    );
    expect(resp.headers.get('location') || '').toContain('ssoFallback=1');
  });

  it('US3:企业版 callback 403 其他错误 → idp_error', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 }),
    );

    const resp = await app.request('/auth/oauth/callback?code=x&state=y', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    expect(resp.headers.get('location') || '').toContain('ssoError=idp_error');
  });

  it('US3:企业版 callback 未返回 token → 302 回登录页(降级)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ ok: true, member_id: 'm-x', provider_id: 'github' }),
        { status: 200 },
      ),
    );

    const resp = await app.request('/auth/oauth/callback?code=x&state=y', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    const location = resp.headers.get('location') || '';
    expect(location).toContain('ssoError=idp_invalid_response');
    expect(location).toContain('ssoFallback=1');
  });

  it('US3:企业版 callback 不可达 → 302 回登录页(降级)', async () => {
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );

    const resp = await app.request('/auth/oauth/callback?code=x&state=y', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    const location = resp.headers.get('location') || '';
    expect(location).toContain('ssoError=idp_unavailable');
    expect(location).toContain('ssoFallback=1');
  });

  it('US3:社区版 callback 返回 400(社区版 OAuth 直连 intellect-rag,不走 BFF)', async () => {
    const backendStore = createMockBackendStore([ragTenant]);
    const app = createApp(backendStore);

    // 社区版 callback 不应调用 fetch — BFF /auth/oauth/callback 仅企业版使用
    // 社区版 OAuth 流程: /auth/login/:channel → 302 浏览器到 intellect-rag → provider 回调 intellect-rag → intellect-rag 302 到前端
    const fetchMock = vi.spyOn(globalThis, 'fetch');

    const resp = await app.request('/auth/oauth/callback?code=x&state=y', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-rag' },
    });

    // 不调上游 — 直接返回 400(redirect_uri 配置错误)
    expect(fetchMock).not.toHaveBeenCalled();
    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.code).toBe(400);
    expect(body.message).toContain('enterprise mode');
  });
});

// ---------------------------------------------------------------------------
// spec-014 P2:SSO 配置面（BFF-as-RP 登录链路已移除）
// 覆盖：公开渠道列表、登出清理、returnTo 白名单、配置校验。
// ---------------------------------------------------------------------------

const PUBLIC_PROVIDERS = [
  {
    id: 'intellect-auth',
    name: '统一认证',
    usage: 'login',
    enabled: true,
    client_id: 'ia-agentui',
    authorize_url: 'https://idp.example.com/auth/login/oauth/authorize',
    scopes: 'openid profile email',
    pkce: true,
    has_token: true,
  },
  {
    // 2026-12-03 gap-audit P0-1：client_id 不再作为渠道必需字段（登录跳转由网关按
    // DB 取），这里改为缺 authorize_url —— 那才是真正不可用的 provider。
    id: 'broken-provider',
    name: '缺授权地址',
    usage: 'login',
    enabled: true,
    client_id: 'ia-agentui',
    pkce: true,
  },
  {
    id: 'disabled-provider',
    name: '停用',
    usage: 'login',
    enabled: false,
    client_id: 'ia-agentui',
    authorize_url: 'https://idp.example.com/auth/login/oauth/authorize',
    pkce: true,
  },
];

function readSetCookies(resp: Response): string[] {
  const headers = resp.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  const raw = resp.headers.get('set-cookie');
  return raw ? [raw] : [];
}

function findCookie(cookies: string[], name: string): string | undefined {
  // 同一响应可能同时包含删除(空值)与新值，取最后一个匹配项。
  const matches = cookies.filter((cookie) => cookie.startsWith(`${name}=`));
  return matches.length > 0 ? matches[matches.length - 1] : undefined;
}

describe('auth 路由 — SSO 配置面 (spec-014)', () => {
  beforeEach(() => {
    clearProviderCache();
    process.env.BFF_SSO_ENABLED = 'true';
    process.env.BFF_SSO_STATE_SECRET = 's'.repeat(32);
    process.env.BFF_PUBLIC_ORIGIN = 'https://agentui.test';
    process.env.BFF_SSO_SILENT_RELOGIN = 'true';
    process.env.BFF_SSO_EXCHANGE_TIMEOUT_MS = '2000';
    process.env.BFF_SSO_PROVIDER_CACHE_MS = '30000';
    delete process.env.BFF_SSO_PROVIDERS;
  });

  afterEach(() => {
    delete process.env.BFF_SSO_ENABLED;
    delete process.env.BFF_SSO_STATE_SECRET;
    delete process.env.BFF_PUBLIC_ORIGIN;
    delete process.env.BFF_SSO_SILENT_RELOGIN;
    delete process.env.BFF_SSO_EXCHANGE_TIMEOUT_MS;
    delete process.env.BFF_SSO_PROVIDER_CACHE_MS;
    clearProviderCache();
    vi.restoreAllMocks();
  });

  function mockProviders(fetchMock: {
    mockResolvedValueOnce: (value: Response) => unknown;
  }): void {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(PUBLIC_PROVIDERS), { status: 200 }),
    );
  }

  it('channels：开关开启 → 公开端点、不带 Authorization、过滤停用/缺字段', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    mockProviders(fetchMock);
    const app = createApp(createMockBackendStore([enterpriseTenant]));

    const resp = await app.request('/auth/login/channels', {
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as { data: { channel: string }[] };
    expect(body.data.map((item) => item.channel)).toEqual(['intellect-auth']);
    expect((body.data[0] as { ready?: boolean }).ready).toBe(true);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://mock-enterprise:9381/api/members/oauth/providers');
    expect(
      (init.headers as Record<string, string>).Authorization,
    ).toBeUndefined();
  });

  it('channels：has_token=false → ready=false', async () => {
    clearProviderCache();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            id: 'wust-sso',
            name: 'WUST SSO',
            usage: 'login',
            enabled: true,
            client_id: 'ia-agentui',
            authorize_url: 'https://idp.example.com/auth/login/oauth/authorize',
            pkce: true,
            has_token: false,
          },
        ]),
        { status: 200 },
      ),
    );
    const app = createApp(createMockBackendStore([enterpriseTenant]));

    const resp = await app.request('/auth/login/channels', {
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    const body = (await resp.json()) as {
      data: { channel: string; ready?: boolean }[];
    };
    expect(body.data[0].channel).toBe('wust-sso');
    expect(body.data[0].ready).toBe(false);
  });

  it('channels：公开列表不可达 → 502，不影响密码登录', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(
      new Error('ECONNREFUSED'),
    );
    const app = createApp(createMockBackendStore([enterpriseTenant]));

    const resp = await app.request('/auth/login/channels', {
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(502);
  });

  it('登出：清除 imt_token 与 sso_provider', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const backendStore = createMockBackendStore([enterpriseTenant]);
    const app = createApp(backendStore, {
      token: 'imt_session_token',
      backendId: 'tenant-enterprise',
      authMode: 'intellect-enterprise',
    });

    const resp = await app.request('/auth/logout', {
      method: 'POST',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(200);
    const cookies = readSetCookies(resp);
    expect(findCookie(cookies, 'imt_token')).toContain('Max-Age=0');
    expect(findCookie(cookies, 'sso_provider')).toContain('Max-Age=0');
  });

  it('returnTo 白名单：拒绝开放重定向与非法字符', () => {
    expect(sanitizeReturnTo('/chat?x=1')).toBe('/chat?x=1');
    expect(sanitizeReturnTo('//evil.com')).toBe('/');
    expect(sanitizeReturnTo('https://evil.com')).toBe('/');
    expect(sanitizeReturnTo('/\\evil.com')).toBe('/');
    expect(sanitizeReturnTo('/ok\r\nSet-Cookie: x')).toBe('/');
    expect(sanitizeReturnTo(undefined)).toBe('/');
  });

  it('配置校验：stateSecret 不再强制；publicOrigin 缺失/非 https 仍 fail-fast', () => {
    const config = loadSsoConfig({
      BFF_SSO_ENABLED: 'true',
      BFF_SSO_STATE_SECRET: 's'.repeat(32),
      BFF_PUBLIC_ORIGIN: 'https://agentui.test',
    } as NodeJS.ProcessEnv);

    expect(() => validateSsoConfig(config)).not.toThrow();
    // BFF-as-RP 已移除，缺省/过短的 stateSecret 不再阻断启动
    expect(() =>
      validateSsoConfig({ ...config, stateSecret: 'short' }),
    ).not.toThrow();
    expect(() =>
      validateSsoConfig({ ...config, stateSecret: '' }),
    ).not.toThrow();
    expect(() => validateSsoConfig({ ...config, publicOrigin: '' })).toThrow(
      /BFF_PUBLIC_ORIGIN/,
    );
    expect(() =>
      validateSsoConfig(
        { ...config, publicOrigin: 'http://a.test' },
        'production',
      ),
    ).toThrow(/https/);
    expect(() =>
      validateSsoConfig(
        { ...config, publicOrigin: 'http://a.test', allowInsecure: true },
        'production',
      ),
    ).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// 2026-12-03 gap-audit P0-4/P0-5/P0-6：子路径部署的前端基址与落点
// ---------------------------------------------------------------------------

describe('前端基址与落点（子路径部署）', () => {
  beforeEach(() => {
    delete process.env.BFF_OAUTH_REDIRECT_URI;
    delete process.env.BFF_FRONTEND_BASE_PATH;
    delete process.env.BFF_OAUTH_FRONTEND_HOME;
  });

  afterEach(() => {
    delete process.env.BFF_OAUTH_REDIRECT_URI;
    delete process.env.BFF_FRONTEND_BASE_PATH;
    delete process.env.BFF_OAUTH_FRONTEND_HOME;
  });

  it('SSO 错误回跳带子路径前缀（不再跳到根门户）', async () => {
    process.env.BFF_OAUTH_REDIRECT_URI =
      'https://ai.wust.edu.cn/tgc/api/bff/auth/oauth/callback';
    const app = createApp(createMockBackendStore([enterpriseTenant]));
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'provider not found' }), {
        status: 400,
      }),
    );

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    expect(resp.status).toBe(302);
    // 关键断言是「origin + 子路径前缀」；错误码取决于 SSO 是否启用（sso_disabled / idp_error）
    const location = resp.headers.get('location') ?? '';
    expect(
      location.startsWith('https://ai.wust.edu.cn/tgc/login-next?ssoError='),
    ).toBe(true);
  });

  it('未配 BFF_OAUTH_REDIRECT_URI 时由 BFF_FRONTEND_BASE_PATH 补前缀', async () => {
    process.env.BFF_FRONTEND_BASE_PATH = '/tgc';
    const app = createApp(createMockBackendStore([enterpriseTenant]));
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'provider not found' }), {
        status: 400,
      }),
    );

    const resp = await app.request('/auth/login/github', {
      method: 'GET',
      headers: { 'X-Backend-Id': 'tenant-enterprise', Host: 'ai.wust.edu.cn' },
    });

    const location = resp.headers.get('location') ?? '';
    expect(
      location.startsWith('http://ai.wust.edu.cn/tgc/login-next?ssoError='),
    ).toBe(true);
  });

  it('/auth/config 下发去除前缀的 postLoginPath', async () => {
    process.env.BFF_OAUTH_FRONTEND_HOME = '/tgc/aihub/dev';
    process.env.BFF_FRONTEND_BASE_PATH = '/tgc';
    const app = createApp(createMockBackendStore([enterpriseTenant]));

    const resp = await app.request('/auth/config', {
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });

    const body = (await resp.json()) as { data: { postLoginPath?: string } };
    // 前端 router 已配 basename=/tgc，navigate 只能用去掉前缀的路由
    expect(body.data.postLoginPath).toBe('/aihub/dev');
  });

  it('根路径部署时 postLoginPath 保持 /', async () => {
    const app = createApp(createMockBackendStore([enterpriseTenant]));
    const resp = await app.request('/auth/config', {
      headers: { 'X-Backend-Id': 'tenant-enterprise' },
    });
    const body = (await resp.json()) as { data: { postLoginPath?: string } };
    expect(body.data.postLoginPath).toBe('/');
  });
});
