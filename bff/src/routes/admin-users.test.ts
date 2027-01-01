import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adaptV2ToFlask, createAdminUserRoutes } from './admin-users';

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
    delete process.env.KB_PLATFORM_SELF_URL;
    delete process.env.KB_PLATFORM_RAG_URL;
    delete process.env.INTELLECT_ADMIN_URL;
    delete process.env.BFF_RAG_SERVICE_TOKEN;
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
        new Response(
          JSON.stringify({ code: 0, message: 'Get all users', data: [] }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-Total-Count': '42',
            },
          },
        ),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users?limit=1',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Total-Count')).toBe('42');
  });

  it('S4.6 a refusal inside the window still reaches the console', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    const refusal = {
      code: -1,
      message: "Can't delete the super user.",
      data: null,
    };
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(400, refusal),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/root%40example.com',
      { method: 'DELETE' },
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(refusal);
  });

  it('S4.7 a cascade that outlives the window is accepted with 202, not reported as 502', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    // 上游一直不答，直到窗口到期被 abort —— 正是大账号级联的真实形态。
    let forwarded: Record<string, string> | undefined;
    const upstreamFetch = vi.fn<typeof fetch>((_url, init) => {
      forwarded = init?.headers as Record<string, string>;
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    vi.useFakeTimers();
    try {
      const pending = appWithFetch(upstreamFetch as typeof fetch).request(
        '/api/v1/admin/users/big%40example.com',
        { method: 'DELETE' },
      );
      await vi.advanceTimersByTimeAsync(5_000);
      const res = await pending;

      expect(res.status).toBe(202);
      const body = (await res.json()) as {
        code: number;
        message: string;
        data: { request_id: string; email: string };
      };
      expect(body.code).toBe(0);
      expect(body.message).toContain('accepted');
      // 202 必须自带对账标识：rag-server 会复用同一个 X-Request-Id 写完成日志。
      expect(body.data.email).toBe('big@example.com');
      expect(body.data.request_id).toBeTruthy();
      expect(forwarded?.['X-Request-Id']).toBe(body.data.request_id);
    } finally {
      vi.useRealTimers();
    }
  });

  it('S4.3 rag-server upstream owns user deletion', async () => {
    // F-D6-01 已关闭：rag-server 的 DELETE /users/{email} 跑完整级联，归属表不再
    // 把它交回 Flask。rag-server 在缺存储/引擎时仍会回 501，那时走通用回落。
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const goBody = {
      code: 0,
      message: 'Successfully deleted user. Details:\n',
      data: null,
    };
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, goBody),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com',
      { method: 'DELETE' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(goBody);
    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:9381/api/v1/admin/users/user%40example.com',
    );
  });

  it('S4.3b a business 501 keeps the Go answer after Flask retired the handler', async () => {
    // P2-9：Flask 的 /variables handler 已删，回落只会把明确原因换成 404。
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, {
        code: 100,
        message: 'Variables are not configured',
        data: null,
      }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/variables',
      { method: 'GET' },
    );

    expect(res.status).toBe(501);
    expect(upstreamFetch).toHaveBeenCalledOnce();
  });

  it('S4.4 default upstream stays kb-platform with the v2 adapter', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(500, { code: 50001, message: 'Internal error', data: {} }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      { method: 'GET' },
    );

    // The adapter collapses upstream failures to HTTP 200 + data null; that is
    // today's behaviour and must not change while the switch is unset.
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 50001,
      message: 'Internal error',
      data: null,
    });
  });

  // A2 决策（2026-11-29）：平台自述能力恒发 kb-platform。rag-server 模式下
  // `KB_PLATFORM_URL` 指向 rag-server，因此这两条要用独立基址；否则停掉 Flask
  // admin 后 /version 必然 502。
  it('S4.5 rag-server mode sends version to kb-platform via KB_PLATFORM_SELF_URL', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.KB_PLATFORM_SELF_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: { version: '0.7.0' } }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 0,
      message: 'ok',
      data: { version: '0.7.0' },
    });
    // 只有一跳：没有再回落 Flask，也仍然走 v2 适配器。
    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/version',
    );
  });

  it('S4.5b rag-server mode sends log_levels to kb-platform via KB_PLATFORM_SELF_URL', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.KB_PLATFORM_SELF_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: {} }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/log_levels',
      {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ package_name: 'kb-platform', level: 'DEBUG' }),
      },
    );

    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/log_levels',
    );
  });

  it('C8.1 python mode forwards Flask response unchanged', async () => {
    process.env.KB_PLATFORM_ADMIN = 'python';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const flaskBody = { code: 40401, message: 'flask-shaped', data: null };
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, flaskBody),
    );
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
    const rows = [{ version: '1.2.3' }];
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: rows }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 0,
      message: 'ok',
      data: rows,
    });
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/version',
    );
  });

  it.each([
    ['C8.4', 404, 40401, '/api/v1/admin/version', 'GET'],
    ['C8.5', 409, 40901, '/api/v1/admin/log_levels', 'PUT'],
  ])(
    '%s Go business error becomes HTTP 200 with data null',
    async (_name, goStatus, goCode, path, method) => {
      process.env.KB_PLATFORM_ADMIN = 'go';
      process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
      process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(goStatus, { code: goCode, message: 'failed', data: {} }),
      );
      const res = await appWithFetch(upstreamFetch as typeof fetch).request(
        path,
        {
          method,
        },
      );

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
    // adaptV2ToFlask 是这里被验证的对象：X-Total-Count 只在响应改写时才有机会
    // 落回 Flask 形状的 body（裸数组），所以直接喂它一个上游 Response。
    const rows = [{ email: 'page@example.com' }];
    const upstream = new Response(
      JSON.stringify({ code: 0, message: 'ok', data: rows }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'X-Total-Count': '42' },
      },
    );
    const res = await adaptV2ToFlask(upstream);

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Total-Count')).toBe('42');
    expect(await res.json()).toEqual({ code: 0, message: 'ok', data: rows });
  });

  it('C8.14 go truncation flag travels in X-Truncated', async () => {
    const upstream = new Response(
      JSON.stringify({ code: 0, message: 'ok', data: [] }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'X-Total-Count': '9000',
          'X-Truncated': 'true',
        },
      },
    );
    const res = await adaptV2ToFlask(upstream);

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Truncated')).toBe('true');
    expect(res.headers.get('X-Total-Count')).toBe('9000');
  });

  it('C8.15 rag-server probe duration header travels through the BFF', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({ code: 0, message: 'Success', data: [] }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'X-Probe-Duration-Ms': '1234',
            },
          },
        ),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/services',
      { method: 'GET' },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('X-Probe-Duration-Ms')).toBe('1234');
  });

  it('C8.7 a 501 from a retired capability is surfaced, not converted into a Flask 404', async () => {
    // P2-9：Flask 的 /version handler 已删，唯一还值得再问 Flask 的 501 是单用户
    // 删除（见 B4）。其余 501 原样透传，保留上游给出的真实原因。
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, { code: 50101, message: 'not configured', data: {} }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      { method: 'GET' },
    );

    // 平台自述能力走 v2 适配：HTTP 200、结论在 body 的 code，且不再回落 Flask。
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 50101,
      message: 'not configured',
      data: null,
    });
    expect(upstreamFetch).toHaveBeenCalledOnce();
  });

  // P2-7：`platform`（缺省）态的 Go 上游是 kb-platform，已交付业务域必须直达它，
  // 并且 legacy 信封与真实状态码原样透传（不走 v2 适配器）。F-D5-01 的旧口径
  // （业务面一律回落 Flask）随 P2-2/P2-4/P2-5 的回迁作废。
  it.each([
    ['C8.16', 'GET', '/api/v1/admin/users'],
    ['C8.17', 'POST', '/api/v1/admin/users'],
    ['C8.18', 'GET', '/api/v1/admin/users/user%40example.com'],
    ['C8.19', 'GET', '/api/v1/admin/services'],
    ['C8.20', 'GET', '/api/v1/admin/environments'],
  ])(
    '%s platform mode sends %s %s to kb-app and keeps the legacy envelope',
    async (_name, method, path) => {
      process.env.KB_PLATFORM_ADMIN = 'go';
      process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
      process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
      const upstreamFetch = vi.fn<typeof fetch>(async () =>
        jsonResponse(404, { code: 100, message: 'not found', data: null }),
      );
      const res = await appWithFetch(upstreamFetch as typeof fetch).request(
        path,
        {
          method,
        },
      );

      expect(upstreamFetch).toHaveBeenCalledOnce();
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(
        `http://kb-platform.test:9381${path}`,
      );
      // 真实状态码不被压成 200：控制台据此清 token / 展示错误。
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({
        code: 100,
        message: 'not found',
        data: null,
      });
    },
  );
  it('C8.20b platform mode still falls back to Flask for a domain kb-app does not serve', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'served by Flask', data: [] }),
    );
    // sandbox 自 P2-8 起由 kb-app 认领，回落样本换成 platform 态仍归 Flask 的会话端点。
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/login',
      { method: 'POST' },
    );

    expect(res.status).toBe(200);
    expect(upstreamFetch).toHaveBeenCalledOnce();
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/login',
    );
  });

  it('C8.8 missing KB_PLATFORM_ADMIN defaults to go', async () => {
    process.env.KB_PLATFORM_URL = 'http://kb-platform-default.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
    );
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://kb-platform-default.test:9381/api/v1/admin/version',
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
      new Request(
        'http://bff.test/api/v1/admin/users/user%40example.com/keys',
        {
          method: 'POST',
          body,
          duplex: 'half',
        } as RequestInit,
      ),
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
        '/api/v1/admin/version',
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

  it('C10 admin 请求带门面 _legacy_auth 服务令牌（BFF_RAG_SERVICE_TOKEN → X-Intellect-Service-Token）', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.BFF_RAG_SERVICE_TOKEN = 'svc-token-e2e';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      { headers: { Authorization: 'Bearer admin-jwt' } },
    );
    const init = upstreamFetch.mock.calls[0][1] as RequestInit;
    expect((init.headers as Headers).get('x-intellect-service-token')).toBe(
      'svc-token-e2e',
    );

    // 未配置时不带头（保持直连 9381 旧行为，不破坏既有部署）
    delete process.env.BFF_RAG_SERVICE_TOKEN;
    upstreamFetch.mockClear();
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      {},
    );
    const init2 = upstreamFetch.mock.calls[0][1] as RequestInit;
    expect(
      (init2.headers as Headers).get('x-intellect-service-token'),
    ).toBeNull();
  });

  it('C8.12 历史基址 /api/bff/proxy/v1/admin/* 归一化后仍按归属分流', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    // 业务面归属 rag-server，这条链路才有“Go 承接”的一跳。
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:19381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    const app = appWithFetch(upstreamFetch as typeof fetch);

    // Go 归属：命中 rag-server，路径已还原成 /api/v1/admin/services
    await app.request('/api/bff/proxy/v1/admin/services', { method: 'GET' });
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:19381/api/v1/admin/services',
    );

    // Flask 归属：PUT /services/{id} 不在业务表内（只有 GET 归 Go），转发 Flask
    // 且路径已还原。注：login 自 S2 起在 rag-server 模式下改归 Go，见 S5.1。
    await app.request('/api/bff/proxy/v1/admin/services/redis', {
      method: 'PUT',
      body: '{}',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/services/redis',
    );
  });

  // 2026-11-29 现网 502 复盘：上游其实是 Flask，返回 HTML 401。只回一句
  // "invalid kb-platform response" 会让排查绕远路，所以错误里必须带 content-type
  // 与上游地址。
  it('C8.21 non-JSON upstream reports content-type and upstream address', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(
      async () =>
        new Response('<!doctype html><h1>Unauthorized</h1>', {
          status: 401,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version',
      { method: 'GET' },
    );

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      code: 50200,
      message:
        'invalid kb-platform response (content-type: text/html; charset=utf-8, upstream: http://kb-platform.test:9381/api/v1/admin/version)',
      data: null,
    });
  });

  it('C8.22 upstream label drops the query string', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 'not-a-number', message: 'ok', data: [] }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/version?var_name=secret.param',
      { method: 'GET' },
    );

    const body = await res.json();
    expect(res.status).toBe(502);
    expect(body.message).toContain('content-type: application/json');
    expect(body.message).toContain(
      'upstream: http://kb-platform.test:9381/api/v1/admin/version',
    );
    expect(body.message).not.toContain('secret.param');
  });
});

// S2（2026-11-29）：会话端点原先恒落 Flask。切流前必须让 BFF 先认领它们，
// 否则改 KB_PLATFORM_ADMIN_UPSTREAM 也只会把业务面切走、登录永远留在 Flask。
describe('admin session endpoints (S2)', () => {
  afterEach(() => {
    delete process.env.KB_PLATFORM_ADMIN;
    delete process.env.KB_PLATFORM_ADMIN_UPSTREAM;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.KB_PLATFORM_SELF_URL;
    delete process.env.KB_PLATFORM_RAG_URL;
    delete process.env.INTELLECT_ADMIN_URL;
    delete process.env.BFF_RAG_SERVICE_TOKEN;
    vi.restoreAllMocks();
  });

  function ragServerEnv(): void {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
  }

  it('S5.1 rag-server mode sends POST /login upstream and keeps the Bearer header', async () => {
    ragServerEnv();
    let forwarded: RequestInit | undefined;
    const upstreamFetch = vi.fn<typeof fetch>(async (_url, init) => {
      forwarded = init;
      return new Response(
        JSON.stringify({
          code: 0,
          message: 'Welcome back!',
          data: { access_token: 'signed' },
        }),
        {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer signed',
          },
        },
      );
    });
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/login',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'root@example.com', password: 'cipher' }),
      },
    );

    expect(res.status).toBe(200);
    // 控制台读响应头 Authorization；BFF 若改写或丢掉它，登录后每个请求都会 401。
    expect(res.headers.get('authorization')).toBe('Bearer signed');
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:9381/api/v1/admin/login',
    );
    const sent = new TextDecoder().decode(forwarded?.body as Uint8Array);
    expect(sent).toContain('root@example.com');
  });

  it('S5.2 default upstream keeps POST /login on Flask (rollback path)', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: null }),
    );
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/login',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'root@example.com', password: 'cipher' }),
      },
    );

    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/login',
    );
  });

  it('S5.3 GET /auth keeps HTTP 200 + body code in rag-server mode', async () => {
    ragServerEnv();
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, {
        code: 401,
        message: 'Authentication required',
        data: null,
      }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/auth',
      {
        method: 'GET',
        headers: { authorization: 'Bearer signed' },
      },
    );

    // 会话结论在 body 的 code：改写状态码会让控制台把「已登出」读成「网络错误」。
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      code: 401,
      message: 'Authentication required',
      data: null,
    });
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:9381/api/v1/admin/auth',
    );
  });

  it('S5.4 GET /logout reaches rag-server with the session header', async () => {
    ragServerEnv();
    let forwarded: Headers | undefined;
    const upstreamFetch = vi.fn<typeof fetch>(async (_url, init) => {
      forwarded = init?.headers as Headers;
      return jsonResponse(200, { code: 0, message: '', data: true });
    });
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/logout',
      {
        method: 'GET',
        headers: { authorization: 'Bearer signed' },
      },
    );

    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:9381/api/v1/admin/logout',
    );
    expect(forwarded?.get('authorization')).toBe('Bearer signed');
  });

  it('S5.5 a 501 login falls back to Flask (admin not wired upstream)', async () => {
    ragServerEnv();
    const upstreamFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(501, {
          code: 100,
          message: 'Admin service is not configured',
          data: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(200, { code: 0, message: 'ok', data: null }),
      );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/login',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'root@example.com', password: 'cipher' }),
      },
    );

    expect(res.status).toBe(200);
    expect(upstreamFetch).toHaveBeenCalledTimes(2);
    expect(String(upstreamFetch.mock.calls[1][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/login',
    );
  });

  it('S5.6 a non-session method on /login is not claimed (PUT stays on Flask)', async () => {
    ragServerEnv();
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(405, {
        code: 100,
        message: 'method not allowed',
        data: null,
      }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/login',
      {
        method: 'PUT',
      },
    );

    expect(res.status).toBe(405);
    expect(String(upstreamFetch.mock.calls[0][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/login',
    );
  });

  // F-S2-02：rag-server 的登录限流按 RemoteAddr 计数，只有 trust_proxy 打开时
  // 才看 XFF 的最后一跳。BFF 不传，10 次/分/人就会退化成全体共用 10 次/分。
  it('S5.7 forwards X-Forwarded-For / X-Real-IP so per-client throttling survives the hop', async () => {
    ragServerEnv();
    let forwarded: Headers | undefined;
    const upstreamFetch = vi.fn<typeof fetch>(async (_url, init) => {
      forwarded = init?.headers as Headers;
      return jsonResponse(200, {
        code: 200,
        message: 'unauthorized',
        data: null,
      });
    });
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/login',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-forwarded-for': '203.0.113.7',
          'x-real-ip': '203.0.113.7',
        },
        body: JSON.stringify({ email: 'root@example.com', password: 'cipher' }),
      },
    );

    expect(forwarded?.get('x-forwarded-for')).toBe('203.0.113.7');
    expect(forwarded?.get('x-real-ip')).toBe('203.0.113.7');
  });

  it('S5.8 does not invent forwarding headers when the caller sent none', async () => {
    ragServerEnv();
    let forwarded: Headers | undefined;
    const upstreamFetch = vi.fn<typeof fetch>(async (_url, init) => {
      forwarded = init?.headers as Headers;
      return jsonResponse(200, { code: 0, message: 'ok', data: null });
    });
    await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/auth',
      {
        method: 'GET',
        headers: { authorization: 'Bearer signed' },
      },
    );

    // 直连（无边缘代理）时不能凭空生成 XFF：rag-server 开着 trust_proxy 时
    // 会把注入值当成客户端标识，等于给限流开了后门。
    expect(forwarded?.get('x-forwarded-for')).toBeNull();
    expect(forwarded?.get('x-real-ip')).toBeNull();
  });
});

// P2-9（2026-11-29）：三处同时收口——sandbox 脱离上游开关、501 回落面收窄到
// Flask 的最小保留集、admin 子树整段挂载（否则 nginx 兜底切换后 `/roles`、`/ping`
// 会落进本模块的会话闸，见迁移 spec F-S3-01）。
describe('admin ownership after P2-9', () => {
  afterEach(() => {
    delete process.env.KB_PLATFORM_ADMIN;
    delete process.env.KB_PLATFORM_ADMIN_UPSTREAM;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.KB_PLATFORM_SELF_URL;
    delete process.env.KB_PLATFORM_RAG_URL;
    delete process.env.INTELLECT_ADMIN_URL;
    delete process.env.BFF_RAG_SERVICE_TOKEN;
    vi.restoreAllMocks();
  });

  function splitEnv(): void {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'rag-server';
    // KB_PLATFORM_URL 跟着开关指向 rag-server；kb-platform 自述能力与 sandbox
    // 必须用独立基址，否则切流后沙箱页会打到没有该实现的 rag-server。
    process.env.KB_PLATFORM_URL = 'http://rag-server.test:9381';
    process.env.KB_PLATFORM_SELF_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
  }

  it('B1 sandbox is served by kb-platform even in rag-server mode', async () => {
    splitEnv();
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(401, {
        code: 401,
        message: 'Authentication required',
        data: null,
      }),
    );
    for (const path of [
      '/api/v1/admin/sandbox/providers',
      '/api/v1/admin/sandbox/providers/local/schema',
      '/api/v1/admin/sandbox/config',
    ]) {
      upstreamFetch.mockClear();
      await appWithFetch(upstreamFetch as typeof fetch).request(path, {
        method: 'GET',
      });
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(
        `http://kb-platform.test:9381${path}`,
      );
    }
  });

  it('B2 a retired sandbox 501 is surfaced instead of falling back to Flask', async () => {
    splitEnv();
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, {
        code: 100,
        message: 'Sandbox administration is served by kb-platform',
        data: null,
      }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/sandbox/providers',
      { method: 'GET' },
    );

    expect(res.status).toBe(501);
    // Flask 的沙箱路由已删除：回落只会把明确原因换成 404。
    expect(upstreamFetch).toHaveBeenCalledOnce();
  });

  it('B3 a business 501 is surfaced instead of falling back to Flask', async () => {
    splitEnv();
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, {
        code: 100,
        message: 'Services are not configured',
        data: null,
      }),
    );
    const res = await appWithFetch(upstreamFetch as typeof fetch).request(
      '/api/v1/admin/configs',
      { method: 'GET' },
    );

    expect(res.status).toBe(501);
    expect(upstreamFetch).toHaveBeenCalledOnce();
  });

  it('B4 a cascade 501 is surfaced instead of falling back to the retired Flask admin', async () => {
    splitEnv();
    const deleteFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, {
        code: 50101,
        message: 'User deletion is not configured',
        data: null,
      }),
    );
    const deleted = await appWithFetch(deleteFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com',
      { method: 'DELETE' },
    );
    // D-ADM-15：Flask admin 已下线，回落只会把「缺对象存储/文档引擎」换成 404。
    expect(deleted.status).toBe(501);
    expect(deleteFetch).toHaveBeenCalledOnce();
    expect(String(deleteFetch.mock.calls[0][0])).toBe(
      'http://rag-server.test:9381/api/v1/admin/users/user%40example.com',
    );

    // 同一条路径的读方法不在保留集里：kb-app 恒 501 的是删除，读能力在 Go 侧。
    const listFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(501, {
        code: 100,
        message: 'Users are not configured',
        data: null,
      }),
    );
    const listed = await appWithFetch(listFetch as typeof fetch).request(
      '/api/v1/admin/users',
      {
        method: 'GET',
      },
    );
    expect(listed.status).toBe(501);
    expect(listFetch).toHaveBeenCalledOnce();
  });

  it('B4b platform mode sends single-user DELETE to KB_PLATFORM_RAG_URL (D-ADM-01)', async () => {
    // platform 态：kb-platform 恒 501，级联由同容器的 rag-server 承接。
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_ADMIN_UPSTREAM = 'platform';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.KB_PLATFORM_RAG_URL = 'http://rag-cascade.test:9383/';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const okBody = {
      code: 0,
      message: 'Successfully deleted user. Details:\n',
      data: null,
    };
    const deleteFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, okBody),
    );

    const res = await appWithFetch(deleteFetch as typeof fetch).request(
      '/api/v1/admin/users/user%40example.com',
      { method: 'DELETE' },
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(okBody);
    // 尾部斜杠被归一化，且没有先问恒 501 的 kb-platform。
    expect(String(deleteFetch.mock.calls[0][0])).toBe(
      'http://rag-cascade.test:9383/api/v1/admin/users/user%40example.com',
    );
    expect(deleteFetch).toHaveBeenCalledOnce();
  });

  it('B5 every admin path outside the ownership tables reaches Flask', async () => {
    splitEnv();
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'served by Flask', data: null }),
    );
    for (const path of [
      '/api/v1/admin/roles',
      '/api/v1/admin/ping',
      '/api/v1/admin/whitelist',
    ]) {
      upstreamFetch.mockClear();
      const res = await appWithFetch(upstreamFetch as typeof fetch).request(
        path,
        {
          method: 'GET',
        },
      );
      expect(res.status).toBe(200);
      expect(String(upstreamFetch.mock.calls[0][0])).toBe(
        `http://flask-admin.test:9381${path}`,
      );
    }
  });

  it('B6 the legacy base path is normalised before the ownership tables look at it', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.INTELLECT_ADMIN_URL = 'http://flask-admin.test:9381';
    const flaskFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'served by Flask', data: null }),
    );
    await appWithFetch(flaskFetch as typeof fetch).request(
      '/api/bff/proxy/v1/admin/roles',
      {
        method: 'GET',
      },
    );
    expect(String(flaskFetch.mock.calls[0][0])).toBe(
      'http://flask-admin.test:9381/api/v1/admin/roles',
    );

    const goFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(401, {
        code: 401,
        message: 'Authentication required',
        data: null,
      }),
    );
    await appWithFetch(goFetch as typeof fetch).request(
      '/api/bff/proxy/v1/admin/configs',
      {
        method: 'GET',
      },
    );
    expect(String(goFetch.mock.calls[0][0])).toBe(
      'http://kb-platform.test:9381/api/v1/admin/configs',
    );
  });
});

describe('U18-b kb-app 管理面 uid 断言注入', () => {
  afterEach(() => {
    delete process.env.KB_PLATFORM_ADMIN;
    delete process.env.KB_PLATFORM_URL;
    delete process.env.BFF_UID_ASSERTION_AUD_RAG;
    vi.restoreAllMocks();
  });

  it('SSO 会话存在时附带 X-UID-Assertion（aud 缺省 kb-app）；无会话不解析不带头', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    const resolveUidAssertion = vi.fn(
      async (_sessionKey: string, aud: string) => `assertion-for-${aud}`,
    );
    const app = new Hono();
    app.route(
      '/',
      createAdminUserRoutes({ upstreamFetch, resolveUidAssertion }),
    );

    await app.request('/api/v1/admin/version', {
      headers: { Cookie: 'bff_idp_session=idp-sess-1' },
    });
    const headers = (upstreamFetch.mock.calls[0][1] as RequestInit)
      .headers as Headers;
    expect(headers.get('X-UID-Assertion')).toBe('assertion-for-kb-app');
    expect(resolveUidAssertion).toHaveBeenCalledWith('idp-sess-1', 'kb-app');

    // 无 IdP 会话 → 不解析、不带头（legacy 会话通道保持）。
    upstreamFetch.mockClear();
    resolveUidAssertion.mockClear();
    await app.request('/api/v1/admin/version', {
      headers: { Authorization: 'Bearer admin-jwt' },
    });
    const headers2 = (upstreamFetch.mock.calls[0][1] as RequestInit)
      .headers as Headers;
    expect(headers2.get('X-UID-Assertion')).toBeNull();
    expect(resolveUidAssertion).not.toHaveBeenCalled();
  });

  it('BFF_UID_ASSERTION_AUD_RAG 覆盖断言 audience', async () => {
    process.env.KB_PLATFORM_ADMIN = 'go';
    process.env.KB_PLATFORM_URL = 'http://kb-platform.test:9381';
    process.env.BFF_UID_ASSERTION_AUD_RAG = 'rag-go';
    const upstreamFetch = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { code: 0, message: 'ok', data: [] }),
    );
    const resolveUidAssertion = vi.fn(
      async (_sessionKey: string, aud: string) => `assertion-for-${aud}`,
    );
    const app = new Hono();
    app.route(
      '/',
      createAdminUserRoutes({ upstreamFetch, resolveUidAssertion }),
    );
    await app.request('/api/v1/admin/version', {
      headers: { Cookie: 'bff_idp_session=idp-sess-2' },
    });
    expect(resolveUidAssertion).toHaveBeenCalledWith('idp-sess-2', 'rag-go');
    const headers = (upstreamFetch.mock.calls[0][1] as RequestInit)
      .headers as Headers;
    expect(headers.get('X-UID-Assertion')).toBe('assertion-for-rag-go');
  });
});
