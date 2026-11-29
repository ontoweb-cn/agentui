import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdminUserRoutes, ownedByGo } from './admin-users';

const GO = 'http://kb-platform.test:9381';
const RAG = 'http://rag-server.test:9381';
const FLASK = 'http://flask-admin.test:9381';

function appWithFetch(upstreamFetch: typeof fetch): Hono {
  const app = new Hono();
  app.route('/', createAdminUserRoutes({ upstreamFetch }));
  return app;
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function upstreamSpy() {
  return vi.fn<typeof fetch>(async () =>
    jsonResponse(200, { code: 0, message: 'ok', data: [] }),
  );
}

describe('1b-rest admin proxy ownership', () => {
  afterEach(() => {
    delete process.env.KB_PLATFORM_ADMIN;
    delete process.env.KB_PLATFORM_ADMIN_UPSTREAM;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.KB_PLATFORM_SELF_URL;
    delete process.env.INTELLECT_ADMIN_URL;
    vi.restoreAllMocks();
  });

  // P2-7 / P2-8：`platform`（缺省）态的 Go 上游是 kb-platform，它已经接回 users / services /
  // configs / environments / variables / sandbox（`KB_APP_OWNED`）；只有 Flask 专属路径
  // （roles 等）回落 Flask，会话三端点只在 rag-server 态认领。
  it('R1 platform upstream owns the platform surface plus the delivered domains', () => {
    expect(ownedByGo('GET', '/api/v1/admin/version')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/log_levels')).toBe(true);
    expect(ownedByGo('PUT', '/api/v1/admin/log_levels')).toBe(true);

    expect(ownedByGo('GET', '/api/v1/admin/users')).toBe(true);
    expect(ownedByGo('DELETE', '/api/v1/admin/users/user%40example.com')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/services')).toBe(true);
    expect(ownedByGo('PUT', '/api/v1/admin/services/kid_1f0d9c0b7a4e4c8d9b2a5f6e7d8c9b0a')).toBe(true);
    expect(ownedByGo('DELETE', '/api/v1/admin/services/conf:redis')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/configs')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/environments')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/variables')).toBe(true);
    expect(ownedByGo('PUT', '/api/v1/admin/variables')).toBe(true);

    // P2-8：沙箱五条已认领（此前回落 Flask → 旧路由已删 → 404）。
    expect(ownedByGo('GET', '/api/v1/admin/sandbox/providers')).toBe(true);
    expect(ownedByGo('POST', '/api/v1/admin/sandbox/config')).toBe(true);

    expect(ownedByGo('GET', '/api/v1/admin/roles')).toBe(false);
    expect(ownedByGo('POST', '/api/v1/admin/login')).toBe(false);
  });

  it('R1b rag-server upstream owns the business surface only', () => {
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    expect(ownedByGo('GET', '/api/v1/admin/users')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/users/user%40example.com')).toBe(true);
    // F-D6-01 关闭后单个用户的级联删除也归 rag-server。
    expect(ownedByGo('DELETE', '/api/v1/admin/users/user%40example.com')).toBe(true);
    // 其余 users 子路径（撤销 admin、删 key）仍在 rag-server。
    expect(ownedByGo('DELETE', '/api/v1/admin/users/user%40example.com/admin')).toBe(true);
    expect(ownedByGo('DELETE', '/api/v1/admin/users/user%40example.com/keys/intellect-key')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/services')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/configs')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/environments')).toBe(true);
    expect(ownedByGo('PUT', '/api/v1/admin/variables')).toBe(true);
    expect(ownedByGo('GET', '/api/v1/admin/sandbox/providers/local/schema')).toBe(true);
    expect(ownedByGo('POST', '/api/v1/admin/sandbox/test')).toBe(true);

    // A2 决策（2026-11-29）：rag-server 没有 /version、/log_levels，但它们也不是
    // 业务域，恒由 kb-platform 承接，不再回落 Flask。
    expect(ownedByGo('GET', '/api/v1/admin/version')).toBe(true);
    expect(ownedByGo('PUT', '/api/v1/admin/log_levels')).toBe(true);
    // C8（2026-11-29）：services 的三条死接口（`GET /service_types/{type}`、
    // `PUT`/`DELETE /services/{id}`）两侧都已删除，归属表不再为它们保留例外；
    // 沿默认规则落到 Flask，两边都不存在时以 404 呈现。
    expect(ownedByGo('POST', '/api/v1/admin/roles')).toBe(false);
  });

  it('R2 GET /services is served by rag-server', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = RAG;
    process.env.INTELLECT_ADMIN_URL = FLASK;
    const upstreamFetch = upstreamSpy();
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/services',
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${RAG}/api/v1/admin/services`);
  });

  it('R3 Flask-only service paths stay on Flask', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = RAG;
    process.env.INTELLECT_ADMIN_URL = FLASK;

    for (const [method, path] of [
      ['PUT', '/api/v1/admin/services/0'],
      ['DELETE', '/api/v1/admin/services/0'],
    ] as const) {
      const upstreamFetch = upstreamSpy();
      await appWithFetch(upstreamFetch as typeof fetch).request(path, { method });
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${FLASK}${path}`);
    }
  });

  it('R4 GET /sandbox/providers is served by rag-server', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = RAG;
    process.env.INTELLECT_ADMIN_URL = FLASK;
    const upstreamFetch = upstreamSpy();
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/sandbox/providers',
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      `${RAG}/api/v1/admin/sandbox/providers`,
    );
  });

  it('R5 variables GET and PUT are served by rag-server', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = RAG;
    process.env.INTELLECT_ADMIN_URL = FLASK;

    const getSpy = upstreamSpy();
    await appWithFetch(getSpy as typeof fetch).request('/api/v1/admin/variables');
    expect(String(getSpy.mock.calls[0][0])).toBe(`${RAG}/api/v1/admin/variables`);

    const putSpy = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'Set variable successfully', data: {} }),
    );
    await appWithFetch(putSpy as typeof fetch).request('/api/v1/admin/variables', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ var_name: 'a.b', var_value: 'c' }),
    });
    expect(String(putSpy.mock.calls[0][0])).toBe(`${RAG}/api/v1/admin/variables`);
  });

  it('R6 python mode keeps every new path on Flask', async () => {
    process.env.KB_PLATFORM_ADMIN = 'python';
    process.env.KB_PLATFORM_URL = GO;
    process.env.INTELLECT_ADMIN_URL = FLASK;
    const upstreamFetch = upstreamSpy();
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/environments',
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      `${FLASK}/api/v1/admin/environments`,
    );
  });

  // P2-7 / P2-8：`platform`（缺省）态下 kb-platform 已经接回 users / services / configs /
  // environments / variables / sandbox，这几条直达 kb-platform；只有 Flask 专属路径回落。
  it('R7 platform mode routes the delivered surface to kb-app and the rest to Flask', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = GO;
    process.env.INTELLECT_ADMIN_URL = FLASK;

    for (const path of [
      '/api/v1/admin/users',
      '/api/v1/admin/configs',
      '/api/v1/admin/environments',
      '/api/v1/admin/variables',
      '/api/v1/admin/services',
      '/api/v1/admin/sandbox/providers',
      '/api/v1/admin/sandbox/config',
    ]) {
      const upstreamFetch = upstreamSpy();
      const res = await appWithFetch(upstreamFetch as typeof fetch).request(path);
      expect(res.status).toBe(200);
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(`${GO}${path}`);
    }

    // 未认领的会话端点在 platform 态仍回落 Flask（挂载面里唯一的真回落样本）。
    const sessionSpy = upstreamSpy();
    await appWithFetch(sessionSpy as typeof fetch).request('/api/v1/admin/login', {
      method: 'POST',
    });
    expect(String(sessionSpy.mock.calls[0][0])).toBe(`${FLASK}/api/v1/admin/login`);
  });
});
