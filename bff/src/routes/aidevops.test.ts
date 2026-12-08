import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { aidevopsRoutes } from './aidevops';

process.env.AIDEVOPS_USERNAME = 'admin';
process.env.AIDEVOPS_PASSWORD = 'test-password';
process.env.AIDEVOPS_ENABLED = 'true';
process.env.AIDEVOPS_BASE_URL = 'http://aidevops.test';

describe('aidevops dataset detail fallback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves a 500 detail response from the paged dataset list', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('', {
          status: 302,
          headers: { 'set-cookie': 'session=test-session; Path=/' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('Internal Server Error', { status: 500 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          status: 0,
          message: 'success',
          result: {
            count: 1,
            data: [{ id: 5, name: 'identity', version: '2024' }],
          },
        }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const app = new Hono();
    app.route('/', aidevopsRoutes);
    const response = await app.request(
      '/api/bff/aidevops/dataset_modelview/api/5',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 0,
      message: 'success',
      result: { id: 5, name: 'identity', version: '2024' },
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[2][0])).toContain(
      '/dataset_modelview/api/?form_data=',
    );
    expect(decodeURIComponent(String(fetchMock.mock.calls[2][0]))).toContain(
      '"columns"',
    );
  });

  it('rejects paths outside the Aidevops whitelist', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const response = await app.request(
      '/api/bff/aidevops/notebook_modelview/api/',
    );

    expect(response.status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('strips server-rendered HTML fields from JSON responses', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        status: 0,
        result: {
          count: 1,
          data: [
            {
              id: 5,
              name: 'identity',
              icon_html: '<img onerror="alert(1)">',
              label_html: '<a href="/dataset/5">身份数据</a>',
            },
          ],
        },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const response = await app.request(
      '/api/bff/aidevops/dataset_modelview/api/',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 0,
      result: {
        count: 1,
        data: [{ id: 5, name: 'identity', label: '身份数据' }],
      },
    });
  });

  it('maps an absent items endpoint to an explicit 501', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('Not Found', { status: 404 }));
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const response = await app.request(
      '/api/bff/aidevops/dataset_modelview/api/items?datasetId=5',
    );

    expect(response.status).toBe(501);
    expect((await response.json()).code).toBe('UPSTREAM_NOT_IMPLEMENTED');
  });

  it('未配置 AIDEVOPS_ALLOW_WRITE 时默认拒绝写（fail-closed）', async () => {
    delete process.env.AIDEVOPS_ALLOW_WRITE;
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const response = await app.request(
      '/api/bff/aidevops/dataset_modelview/api/5',
      { method: 'PUT', body: '{}' },
    );

    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('AIDEVOPS_WRITE_DISABLED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks writes when AIDEVOPS_ALLOW_WRITE=false', async () => {
    process.env.AIDEVOPS_ALLOW_WRITE = 'false';
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    try {
      const response = await app.request(
        '/api/bff/aidevops/dataset_modelview/api/5',
        { method: 'PUT', body: '{}' },
      );
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('AIDEVOPS_WRITE_DISABLED');
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      process.env.AIDEVOPS_ALLOW_WRITE = 'true';
    }
  });

  it('放行训练门户只读接口（portal context/tasks）', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).endsWith('/login/')) {
        return new Response('', {
          status: 302,
          headers: { 'set-cookie': 'session=test-session; Path=/' },
        });
      }
      return Response.json({
        status: 0,
        message: 'success',
        result: { items: [], total: 0, limit: 100, offset: 0 },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const response = await app.request(
      '/api/bff/aidevops/api/v1/portal/tasks?project=portal-gpu',
    );

    expect(response.status).toBe(200);
    expect((await response.json()).result.total).toBe(0);
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain(
      '/api/v1/portal/tasks?project=portal-gpu',
    );
  });

  it('训练门户写操作与数据集写一样受 AIDEVOPS_ALLOW_WRITE 门控', async () => {
    delete process.env.AIDEVOPS_ALLOW_WRITE;
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    try {
      const response = await app.request(
        '/api/bff/aidevops/api/v1/portal/tasks/1/start',
        { method: 'POST', body: '{}' },
      );
      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('AIDEVOPS_WRITE_DISABLED');
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      process.env.AIDEVOPS_ALLOW_WRITE = 'true';
    }
  });

  it('训练门户未开放的方法仍返回 405', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const response = await app.request(
      '/api/bff/aidevops/api/v1/portal/tasks/1/delete',
      { method: 'POST', body: '{}' },
    );

    expect(response.status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('配置服务账号时走 client_credentials Bearer 且令牌复用', async () => {
    process.env.AIDEVOPS_CLIENT_ID = 'ia-ai-devops-service';
    process.env.AIDEVOPS_CLIENT_SECRET = 'service-secret';
    process.env.AIDEVOPS_TOKEN_URL = 'http://idp.test/oauth/token';
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      if (String(input).startsWith('http://idp.test/oauth/token')) {
        return Response.json({ access_token: 'svc-token', expires_in: 7200 });
      }
      return Response.json({ status: 0, result: { enabled: true } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    try {
      const first = await app.request(
        '/api/bff/aidevops/api/v1/portal/context',
      );
      const second = await app.request(
        '/api/bff/aidevops/api/v1/portal/templates',
      );

      expect(first.status).toBe(200);
      expect(second.status).toBe(200);
      // 两次业务请求共用一次令牌获取
      expect(
        fetchMock.mock.calls.filter(([input]) =>
          String(input).startsWith('http://idp.test/oauth/token'),
        ),
      ).toHaveLength(1);
      const lastHeaders = new Headers(
        fetchMock.mock.calls.at(-1)?.[1]?.headers as HeadersInit,
      );
      expect(lastHeaders.get('Authorization')).toBe('Bearer svc-token');
      expect(lastHeaders.get('Cookie')).toBeNull();
    } finally {
      delete process.env.AIDEVOPS_CLIENT_ID;
      delete process.env.AIDEVOPS_CLIENT_SECRET;
      delete process.env.AIDEVOPS_TOKEN_URL;
    }
  });
});
