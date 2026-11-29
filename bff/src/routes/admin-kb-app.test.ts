import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdminUserRoutes, kbAppOwned, ownedByGo } from './admin-users';

// P2-7 / P2-8：BFF 第三张归属表与三态分流。
//
// 三态指同一个业务 admin 请求可能落到的三个去向：
//   - platform（缺省）：kb-platform，承接已交付域（`KB_APP_OWNED`，P2-8 起含 sandbox）；
//   - rag-server：rag-server，全域业务面；
//   - Flask：未认领的路径（roles、会话端点…）以及任何 Go 上游回 501 时的回落。
//
// 单测把 `upstreamFetch` 换成 spy，因此断言的是「请求去了哪里、回来长什么样」，
// 不依赖真进程。

const GO = 'http://kb-platform.test:9381';
const SELF = 'http://kb-self.test:9381';
const RAG = 'http://rag-server.test:9382';
const FLASK = 'http://flask-admin.test:9381';

function appWithFetch(upstreamFetch: typeof fetch): Hono {
  const app = new Hono();
  app.route('/', createAdminUserRoutes({ upstreamFetch }));
  return app;
}

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function setEnv(upstream: 'platform' | 'rag-server' | '', extra: Record<string, string> = {}) {
  if (upstream) {
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = upstream;
  } else {
    // 空字符串代表「缺省 platform 态」：必须真的删掉开关，否则上一个用例留下的
    // rag-server 会让「三态」变成两态。
    delete process.env.KB_PLATFORM_ADMIN_UPSTREAM;
  }
  process.env.KB_PLATFORM_ADMIN = 'go';
  process.env.KB_PLATFORM_URL = upstream === 'rag-server' ? RAG : GO;
  process.env.KB_PLATFORM_SELF_URL = SELF;
  process.env.INTELLECT_ADMIN_URL = FLASK;
  for (const [key, value] of Object.entries(extra)) {
    process.env[key] = value;
  }
}

describe('admin kb-app ownership (P2-7 / P2-8)', () => {
  afterEach(() => {
    delete process.env.KB_PLATFORM_ADMIN;
    delete process.env.KB_PLATFORM_ADMIN_UPSTREAM;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.KB_PLATFORM_SELF_URL;
    delete process.env.INTELLECT_ADMIN_URL;
    vi.restoreAllMocks();
  });

  it('P7.1 the three ownership tables describe three disjoint surfaces', () => {
    // 已交付域：kb-app 与 rag-server 都认领。
    for (const [method, path] of [
      ['GET', '/api/v1/admin/users'],
      ['POST', '/api/v1/admin/users'],
      ['GET', '/api/v1/admin/users/user%40example.com/keys'],
      ['GET', '/api/v1/admin/services'],
      ['PUT', '/api/v1/admin/services/kid_1f0d9c0b7a4e4c8d9b2a5f6e7d8c9b0a'],
      ['DELETE', '/api/v1/admin/services/conf:redis'],
      ['GET', '/api/v1/admin/configs'],
      ['GET', '/api/v1/admin/environments'],
      ['GET', '/api/v1/admin/variables'],
      ['PUT', '/api/v1/admin/variables'],
    ] as const) {
      expect(kbAppOwned(method, path), `${method} ${path} should be kb-app owned`).toBe(true);
    }

    // 沙箱的认领面由 P8.1 单独守（正/反向逐方法断言），这里不重复。
    // 未认领：Flask 专用路径（roles）。
    for (const [method, path] of [['GET', '/api/v1/admin/roles']] as const) {
      expect(kbAppOwned(method, path), `${method} ${path} must not be kb-app owned`).toBe(false);
    }

    // platform（缺省）态：业务六域给 kb-app，未认领路径回落 Flask，会话端点不认领。
    setEnv('');
    expect(ownedByGo('GET', '/api/v1/admin/configs')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/roles')).toBe(false);
    expect(ownedByGo('POST', '/api/v1/admin/login')).toBe(false);

    // rag-server 态：全域业务面 + 会话端点。
    setEnv('rag-server');
    expect(ownedByGo('GET', '/api/v1/admin/sandbox/providers')).toBe(true);
    expect(ownedByGo('POST', '/api/v1/admin/login')).toBe(true);

    // 平台自述能力在三态都归 kb-platform。
    for (const upstream of ['', 'rag-server'] as const) {
      setEnv(upstream);
      expect(ownedByGo('GET', '/api/v1/admin/version')).toBe(true);
      expect(ownedByGo('PUT', '/api/v1/admin/log_levels')).toBe(true);
    }
  });

  it('P7.2 kb-app keeps the legacy envelope, the real status and the probe header', async () => {
    setEnv('');
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(
        400,
        { code: 100, message: 'Invalid bool value for feature.enabled: expected true or false', data: null },
        { 'X-Probe-Duration-Ms': '37', 'X-Total-Count': '5' },
      ),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/variables',
      { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{"var_name":"a","var_value":"b"}' },
    );

    // 400 不被压成 200：控制台据此走 onError，而不是把失败当成功。
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 100,
      message: 'Invalid bool value for feature.enabled: expected true or false',
      data: null,
    });
    // 头部原样：/services 的探测耗时与分页总数不丢。
    expect(res.headers.get('X-Probe-Duration-Ms')).toBe('37');
    expect(res.headers.get('X-Total-Count')).toBe('5');
  });

  it('P7.3 each state answers the same request exactly once, from its own owner', async () => {
    const cases = [
      { upstream: '' as const, path: '/api/v1/admin/variables', want: `${GO}/api/v1/admin/variables` },
      { upstream: 'rag-server' as const, path: '/api/v1/admin/variables', want: `${RAG}/api/v1/admin/variables` },
      { upstream: 'rag-server' as const, path: '/api/v1/admin/sandbox/providers', want: `${RAG}/api/v1/admin/sandbox/providers` },
      { upstream: '' as const, path: '/api/v1/admin/sandbox/providers', want: `${GO}/api/v1/admin/sandbox/providers` },
      // 会话端点仍归 Flask（platform 态不认领），用于证明「未认领就回落」没被改坏。
      { upstream: '' as const, path: '/api/v1/admin/auth', want: `${FLASK}/api/v1/admin/auth` },
    ];
    for (const tc of cases) {
      setEnv(tc.upstream);
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'Success', data: [] }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request(tc.path);
      expect(upstreamFetch).toHaveBeenCalledOnce();
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(tc.want);
    }
  });

  it('P7.4 a 501 from kb-app falls back to Flask (DELETE /users/{email})', async () => {
    setEnv('');
    const upstreamFetch = vi.fn<typeof fetch>(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith(GO)) {
        return jsonResponse(501, { code: 100, message: 'Admin service is not configured', data: null });
      }
      return jsonResponse(200, { code: 0, message: 'User deleted successfully', data: null });
    });
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/gone%40example.com',
      { method: 'DELETE' },
    );

    expect(upstreamFetch).toHaveBeenCalledTimes(2);
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${GO}/api/v1/admin/users/gone%40example.com`);
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(`${FLASK}/api/v1/admin/users/gone%40example.com`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ code: 0, message: 'User deleted successfully', data: null });
  });

  it('P7.5 platform endpoints (version / log_levels) always use KB_PLATFORM_SELF_URL', async () => {
    for (const upstream of ['', 'rag-server'] as const) {
      setEnv(upstream);
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'ok', data: {} }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request('/api/v1/admin/version');
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${SELF}/api/v1/admin/version`);
    }
  });

  it('P7.6 session endpoints are claimed only in rag-server mode', async () => {
    setEnv('');
    const platformSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'flask login', data: {} }),
    );
    await appWithFetch(platformSpy as typeof fetch).request('/api/v1/admin/login', { method: 'POST' });
    expect(String(platformSpy.mock.calls[0][0])).toBe(`${FLASK}/api/v1/admin/login`);

    setEnv('rag-server');
    const ragSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'rag login', data: {} }),
    );
    await appWithFetch(ragSpy as typeof fetch).request('/api/v1/admin/login', { method: 'POST' });
    expect(String(ragSpy.mock.calls[0][0])).toBe(`${RAG}/api/v1/admin/login`);
  });

  it('P7.7 the historical /api/bff/proxy/v1/admin base is normalised before routing', async () => {
    setEnv('');
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'Success', data: [] }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request('/api/bff/proxy/v1/admin/configs');
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${GO}/api/v1/admin/configs`);
  });

  it('P7.8 the switch rolls back without leaving state behind', async () => {
    const probes = [
      { upstream: '' as const, want: GO },
      { upstream: 'rag-server' as const, want: RAG },
      { upstream: '' as const, want: GO },
    ];
    for (const probe of probes) {
      setEnv(probe.upstream);
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'Success', data: [] }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request('/api/v1/admin/users');
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${probe.want}/api/v1/admin/users`);
    }
  });

  it('P7.9 the BFF forwards the path, the query and the body unchanged', async () => {
    setEnv('');
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'Set variable successfully', data: null }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/variables?var_name=a.b',
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: 'Bearer token' },
        body: JSON.stringify({ var_name: 'a.b', var_value: 'c' }),
      },
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${GO}/api/v1/admin/variables?var_name=a.b`);
    const init = upstreamFetch.mock.calls[0][1] as RequestInit;
    expect(new TextDecoder().decode(init.body as Uint8Array)).toBe('{"var_name":"a.b","var_value":"c"}');
    expect((init.headers as Headers).get('authorization')).toBe('Bearer token');
  });

  // P2-8：沙箱域是最后一个未认领的业务域。P2-6 已把五条路由挂到 kb-platform，
  // 但 `KB_APP_OWNED` 不含 `/sandbox/*` 时缺省态一律转发 Flask，而 Flask 旧路由
  // 已在 1b-r2 N-6 删除 → 沙箱页 404。以下用例锁「认领面 + 三态 + 回滚」。

  const SANDBOX_ROUTES = [
    ['GET', '/api/v1/admin/sandbox/providers'],
    ['GET', '/api/v1/admin/sandbox/providers/local/schema'],
    ['GET', '/api/v1/admin/sandbox/config'],
    ['POST', '/api/v1/admin/sandbox/config'],
    ['POST', '/api/v1/admin/sandbox/test'],
  ] as const;

  it('P8.1 the sandbox surface is claimed by method, exactly like the rag-server table', () => {
    setEnv('');
    for (const [method, path] of SANDBOX_ROUTES) {
      expect(kbAppOwned(method, path), `${method} ${path} should be kb-app owned`).toBe(true);
      expect(ownedByGo(method, path), `${method} ${path} should be Go owned in platform mode`).toBe(true);
    }

    // 不认领：未实现的方法组合（kb-app 只有这五条方法）与更深的子路径。
    for (const [method, path] of [
      ['PUT', '/api/v1/admin/sandbox/config'],
      ['DELETE', '/api/v1/admin/sandbox/providers/local'],
      ['GET', '/api/v1/admin/sandbox'],
      ['GET', '/api/v1/admin/sandbox/config/extra'],
    ] as const) {
      expect(kbAppOwned(method, path), `${method} ${path} must not be kb-app owned`).toBe(false);
      expect(ownedByGo(method, path)).toBe(false);
    }
  });

  it('P8.2 platform mode sends all five sandbox routes to kb-platform', async () => {
    for (const [method, path] of SANDBOX_ROUTES) {
      setEnv('');
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'Success', data: {} }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request(path, { method });
      expect(upstreamFetch).toHaveBeenCalledOnce();
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${GO}${path}`);
    }
  });

  it('P8.3 rag-server mode keeps the same five routes on rag-server', async () => {
    for (const [method, path] of SANDBOX_ROUTES) {
      setEnv('rag-server');
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'Success', data: {} }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request(path, { method });
      expect(upstreamFetch).toHaveBeenCalledOnce();
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${RAG}${path}`);
    }
  });

  it('P8.4 python mode keeps the sandbox surface on Flask', async () => {
    setEnv('', { KB_PLATFORM_ADMIN: 'python' });
    for (const [method, path] of SANDBOX_ROUTES) {
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'flask', data: {} }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request(path, { method });
      expect(upstreamFetch).toHaveBeenCalledOnce();
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${FLASK}${path}`);
    }
  });

  it('P8.5 sandbox validation errors keep the legacy envelope and the real status', async () => {
    setEnv('');
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(400, { code: 100, message: "Required field 'host' is missing", data: null }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/sandbox/config',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider_type: 'ssh', config: {} }),
      },
    );

    // 400 不被压成 200：控制台据此走 toast 并展示后端原文。
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 100,
      message: "Required field 'host' is missing",
      data: null,
    });
  });

  it('P8.6 a 501 from kb-app is passed through, not turned into a Flask 404', async () => {
    setEnv('');
    // 非 default 的 instance_id：kb-app 用 501 表达「执行侧未支持」，这条语义必须原样到达调用方。
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, {
        code: 100,
        message:
          'Sandbox provider configuration is deployment-global; per-instance sandbox is not supported by the runtime yet.',
        data: null,
      }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/sandbox/config?instance_id=prod',
    );

    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      `${GO}/api/v1/admin/sandbox/config?instance_id=prod`,
    );
    expect(res.status).toBe(501);
    expect((await res.json()).message).toContain('per-instance sandbox is not supported');

    // 其余业务面维持既有约定：Flask 还有这条路由，501 仍回落。
    const configsFetch = vi.fn<typeof fetch>(async (input: RequestInfo | URL) =>
      String(input).startsWith(GO)
        ? jsonResponse(501, { code: 100, message: 'Admin service is not configured', data: null })
        : jsonResponse(200, { code: 0, message: 'flask configs', data: [] }),
    );
    const fallback = await appWithFetch(configsFetch as typeof fetch).request(
      '/api/v1/admin/configs',
    );
    expect(configsFetch).toHaveBeenCalledTimes(2);
    expect(String(configsFetch.mock.calls[1][0])).toBe(`${FLASK}/api/v1/admin/configs`);
    expect(fallback.status).toBe(200);
  });

  it('P8.7 platform mode is not a synonym of rag-server mode', () => {
    // 两态唯一的差异面：会话三端点（仅 rag-server 认领）与 services 的写语义
    // （kb-app 有真实语义，rag-server 在 C8 删了 PUT/DELETE）。
    setEnv('');
    expect(ownedByGo('POST', '/api/v1/admin/login')).toBe(false);
    expect(ownedByGo('GET', '/api/v1/admin/auth')).toBe(false);
    expect(ownedByGo('PUT', '/api/v1/admin/services/kid_1f0d9c0b7a4e4c8d9b2a5f6e7d8c9b0a')).toBe(true);
    expect(ownedByGo('DELETE', '/api/v1/admin/services/conf:redis')).toBe(true);

    setEnv('rag-server');
    expect(ownedByGo('POST', '/api/v1/admin/login')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/auth')).toBe(true);
    expect(ownedByGo('PUT', '/api/v1/admin/services/kid_1f0d9c0b7a4e4c8d9b2a5f6e7d8c9b0a')).toBe(false);
    expect(ownedByGo('DELETE', '/api/v1/admin/services/conf:redis')).toBe(false);
  });

  it('P8.8 the historical base normalises sandbox paths before routing', async () => {
    setEnv('');
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'Success', data: {} }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/bff/proxy/v1/admin/sandbox/providers',
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      `${GO}/api/v1/admin/sandbox/providers`,
    );
  });
});
