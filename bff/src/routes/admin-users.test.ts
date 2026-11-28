import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAdminUserRoutes } from './admin-users';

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

describe('admin users backend proxy', () => {
  afterEach(() => {
    delete process.env.KB_PLATFORM_ADMIN;
    delete process.env.KB_PLATFORM_ADMIN_UPSTREAM;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.INTELLECT_ADMIN_URL;
    vi.restoreAllMocks();
  });

  it('S4.1 rag-server upstream keeps the legacy envelope and the real HTTP status', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const legacy = { code: 401, message: 'Unauthorized', data: null };
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(401, legacy),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users',
      { method: 'GET' },
    );

    // rag-server speaks legacy already: the adapter must not rewrite this to 200.
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(legacy);
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:9381/api/v1/admin/users',
    );
    expect(upstreamFetch).toHaveBeenCalledTimes(1);
  });

  it('S4.2 rag-server upstream passes X-Total-Count through untouched', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ code: 0, message: 'Get all users', data: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Total-Count': '42' },
        }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users?limit=1',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Total-Count')).toBe('42');
  });

  it('S4.3 rag-server upstream still falls back to Flask on 501', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const flaskBody = { code: 0, message: 'deleted by flask', data: null };
    const upstreamFetch = vi.fn<typeof fetch>(async (input: RequestInfo | URL) =>
      String(input).startsWith('http://rag-server.test')
        ? jsonResponse(501, { code: 100, message: 'User deletion is not configured', data: null })
        : jsonResponse(200, flaskBody),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com',
      { method: 'DELETE' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(flaskBody);
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/users/user%40example.com',
    );
  });

  it('S4.4 default upstream stays kb-platform with the v2 adapter', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(500, { code: 50001, message: 'Internal error', data: {} }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users',
      { method: 'GET' },
    );

    // The adapter collapses upstream failures to HTTP 200 + data null; that is
    // today's behaviour and must not change while the switch is unset.
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ code: 50001, message: 'Internal error', data: null });
  });

  it('C8.1 python mode forwards Flask response unchanged', async () => {
    process.env.KB_PLATFORM_ADMIN = 'python';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const flaskBody = { code: 40401, message: 'flask-shaped', data: null };
    const upstreamFetch = vi.fn<typeof fetch>(async () => jsonResponse(200, flaskBody));
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com?verbose=1',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(flaskBody);
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/users/user%40example.com?verbose=1',
    );
  });

  it('C8.2 C8.3 go success becomes Flask-style HTTP 200 code 0', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const rows = [{ email: 'user@example.com' }];
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'Get all users', data: rows }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 0,
      message: 'Get all users',
      data: rows,
    });
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/users',
    );
  });

  it.each([
    ['C8.4', 404, 40401, '/api/v1/admin/users/missing%40example.com', 'GET'],
    ['C8.5', 409, 40901, '/api/v1/admin/users/admin%40example.com/admin', 'PUT'],
  ])(
    '%s Go business error becomes HTTP 200 with data null',
    async (_name, goStatus, goCode, path, method) => {
      process.env.KB_PLATFORM_ADMIN = 'go';
      process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
      process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(goStatus, { code: goCode, message: 'failed', data: {} }),
      );
      const res = await appWithFetch(upstreamFetch as typeof fetch).request(path, {
        method,
      });

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        code: goCode,
        message: 'failed',
        data: null,
      });
      expect(upstreamFetch).toHaveBeenCalledOnce();
    },
  );

  it('C8.13 go pagination total travels in X-Total-Count', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const rows = [{ email: 'page@example.com' }];
    const upstreamFetch = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ code: 0, message: 'Get all users', data: rows }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-Total-Count': '42' },
        }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users?limit=10&offset=0&q=page',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Total-Count')).toBe('42');
    expect(await res.json()).toEqual({ code: 0, message: 'Get all users', data: rows });
    // 查询参数与端口一致地透传给 kb-platform
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/users?limit=10&offset=0&q=page',
    );
  });

  it('C8.14 go truncation flag travels in X-Truncated', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ code: 0, message: 'Get all users', data: [] }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Total-Count': '9000',
            'X-Truncated': 'true',
          },
        }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Truncated')).toBe('true');
    expect(res.headers.get('X-Total-Count')).toBe('9000');
  });

  it('C8.15 go probe duration header travels through the BFF', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify({ code: 0, message: 'Success', data: [] }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Probe-Duration-Ms': '1234',
          },
        }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/services',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Probe-Duration-Ms')).toBe('1234');
  });

  it('C8.7 exact DELETE user 501 falls back to Flask', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(501, { code: 50101, message: 'use Flask', data: {} }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { code: 0, message: 'deleted by Flask', data: null }),
      );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com',
      { method: 'DELETE' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 0,
      message: 'deleted by Flask',
      data: null,
    });
    expect(upstreamFetch).toHaveBeenCalledTimes(2);
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/users/user%40example.com',
    );
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/users/user%40example.com',
    );
  });

  it('C8.7 any 501 falls back to Flask', async () => {
    // 1b-rest: the fallback used to be limited to DELETE /users/:u. A 501 from
    // kb-platform always means "this build cannot serve it" (unconfigured store or
    // a capability left on Flask), so every Go-owned path falls back the same way.
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(501, { code: 50101, message: 'not configured', data: {} }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { code: 0, message: 'served by Flask', data: null }),
      );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com/keys/key',
      { method: 'DELETE' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 0,
      message: 'served by Flask',
      data: null,
    });
    expect(upstreamFetch).toHaveBeenCalledTimes(2);
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/users/user%40example.com/keys/key',
    );
  });

  it('C8.8 missing KB_PLATFORM_ADMIN defaults to go', async () => {
    process.env.KB_PLATFORM_URL = 'http://kb-platform-default.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users',
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform-default.test:9381/api/v1/admin/users',
    );
  });

  it('C8.10 declared oversized body is rejected without reaching upstream', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com/keys',
      {
        method: 'POST',
        headers: { 'content-length': String(9 * 1024 * 1024) },
        body: 'x',
      },
    );

    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe(41300);
    expect(upstreamFetch).not.toHaveBeenCalled();
  });

  it('C8.11 chunked body over the limit is aborted mid-read', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const chunk = new Uint8Array(1024 * 1024);
    let sent = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent >= 9) {
          controller.close();
          return;
        }
        sent += 1;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      new Request('http://bff.test/api/v1/admin/users/user%40example.com/keys', {
        method: 'POST',
        body,
        duplex: 'half',
      } as RequestInit),
    );

    expect(res.status).toBe(413);
    expect((await res.json()).code).toBe(41300);
    expect(upstreamFetch).not.toHaveBeenCalled();
    expect(cancelled).toBe(true);
  });

  it.each(['go', 'python'])(
    'C8.9 %s receives Bearer and Cookie headers',
    async (mode) => {
      process.env.KB_PLATFORM_ADMIN = mode;
      process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
      process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(200, { code: 0, message: 'ok', data: [] }),
      );
      await appWithFetch(upstreamFetch as typeof fetch).request(
        '/api/v1/admin/users',
        {
          headers: {
            Authorization: 'Bearer admin-jwt',
            Cookie: 'kb_admin_session=cookie-jwt; other=1',
          },
        },
      );
      const init = upstreamFetch.mock.calls[0][1] as RequestInit;
      expect((init.headers as Headers).get('Authorization')).toBe(
        'Bearer admin-jwt',
      );
      expect((init.headers as Headers).get('Cookie')).toBe(
        'kb_admin_session=cookie-jwt; other=1',
      );
    },
  );

  it('C8.12 历史基址 /api/bff/proxy/v1/admin/* 归一化后仍按归属分流', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:19381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    const app = appWithFetch(upstreamFetch as typeof fetch);

    // Go 归属：命中 kb-platform，路径已还原成 /api/v1/admin/services
    await app.request('/api/bff/proxy/v1/admin/services', { method: 'GET' });
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:19381/api/v1/admin/services',
    );

    // Flask 归属：login 不在 Go 归属表内，转发 Flask 且路径已还原
    await app.request('/api/bff/proxy/v1/admin/login', {
      method: 'POST',
      body: '{}',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/login',
    );
  });
});
