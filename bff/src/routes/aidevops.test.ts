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
});
