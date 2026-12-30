/**
 * proxy 安全整改单测（4.4.20 出站复核 / 4.4.28 预览响应头）。
 */
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUTH_SESSION_KEY } from '../middleware/auth-session';
import type { BackendStore, HarnessStore } from '../types';
import { proxyRoutes } from './proxy';

function createStores(
  ragEndpoint = 'https://rag.test',
  entEndpoint = 'https://ent.test',
) {
  const ent = {
    id: 'ent-1',
    name: 'Enterprise',
    type: 'intellect-enterprise',
    endpoint: entEndpoint,
    capabilities: {},
  };
  const rag = {
    id: 'rag-1',
    name: 'RAG',
    type: 'intellect-rag',
    endpoint: ragEndpoint,
    adminToken: 'rag-api-key',
    capabilities: {},
  };
  const backendStore = {
    getBackend: vi.fn(() => ({
      id: '0',
      intellectBackendId: 'ent-1',
      canvasBackendId: 'rag-1',
    })),
    getIntellectTeamId: vi.fn(() => undefined),
    getIntellectProjectId: vi.fn(() => undefined),
  } as unknown as BackendStore;
  const harnessStore = {
    get: vi.fn((id: string) =>
      id === 'rag-1' ? rag : id === 'ent-1' ? ent : undefined,
    ),
    list: vi.fn(() => [ent, rag]),
  } as unknown as HarnessStore;
  return { backendStore, harnessStore };
}

function createTestApp(stores: ReturnType<typeof createStores>) {
  const app = new Hono<{ Variables: Record<string, unknown> }>();
  app.use('*', async (c, next) => {
    c.set('backendStore', stores.backendStore as never);
    c.set('harnessStore', stores.harnessStore as never);
    c.set(AUTH_SESSION_KEY, {
      token: 'imt_test_token',
      backendId: '0',
      authMode: 'intellect-enterprise',
    } as never);
    await next();
  });
  app.route('/', proxyRoutes);
  return app;
}

/** 每次调用返回全新 Response（成员解析与上游代理各消费一次 body）。 */
function mockFetch(
  fetchMock: ReturnType<typeof vi.fn>,
  upstreamFactory: () => Response,
) {
  fetchMock.mockImplementation(async (url: unknown) => {
    if (String(url).includes('/api/members/me')) {
      return new Response(JSON.stringify({ id: 'mem_1', role: 'admin' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return upstreamFactory();
  });
}

describe('proxy 预览响应安全头（4.4.28）', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('BFF_ENABLE_IMT_CANVAS_AGENTS', 'true');
    delete process.env.RAG_GO_RULES;
    delete process.env.BFF_ENDPOINT_ALLOWED_HOSTS;
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('documents/{id}/preview 响应带 CSP sandbox + Content-Disposition: attachment', async () => {
    mockFetch(
      fetchMock,
      () =>
        new Response('<html><script>alert(1)</script></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    );
    const app = createTestApp(createStores());
    const res = await app.request('/proxy/v1/documents/doc-1/preview');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Security-Policy')).toBe(
      "sandbox; default-src 'none'",
    );
    expect(res.headers.get('Content-Disposition')).toBe('attachment');
  });

  it('尾斜杠 /preview/ 与 /documents/artifact/*.html 同样加安全头（P1 回归）', async () => {
    mockFetch(
      fetchMock,
      () =>
        new Response('<html><script>alert(1)</script></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    );
    const app = createTestApp(createStores());
    const slash = await app.request('/proxy/v1/documents/doc-1/preview/');
    expect(slash.status).toBe(200);
    expect(slash.headers.get('Content-Security-Policy')).toBe(
      "sandbox; default-src 'none'",
    );
    expect(slash.headers.get('Content-Disposition')).toBe('attachment');

    const artifact = await app.request('/proxy/v1/documents/artifact/x.html');
    expect(artifact.status).toBe(200);
    expect(artifact.headers.get('Content-Security-Policy')).toBe(
      "sandbox; default-src 'none'",
    );
    expect(artifact.headers.get('Content-Disposition')).toBe('attachment');
  });

  it('普通路径不附加预览安全头', async () => {
    mockFetch(
      fetchMock,
      () =>
        new Response(JSON.stringify({ code: 0, data: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const app = createTestApp(createStores());
    const res = await app.request('/proxy/v1/datasets');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Security-Policy')).toBeNull();
    expect(res.headers.get('Content-Disposition')).toBeNull();
  });
});

describe('proxy 出站二次复核（4.4.20）', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('BFF_ENABLE_IMT_CANVAS_AGENTS', 'true');
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('RULES 指向白名单外私网主机 → 502 且不调用 fetch', async () => {
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
    vi.stubEnv('RAG_GO_RULES', '/api/v1/datasets=http://10.0.0.9:9382');
    const app = createTestApp(createStores());
    const res = await app.request('/proxy/v1/datasets');
    expect(res.status).toBe(502);
    const calledUrls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes('10.0.0.9'))).toBe(false);
    const body = await res.json();
    expect(body.message).toContain('endpoint blocked');
  });

  it('白名单内主机正常出站', async () => {
    vi.stubEnv('BFF_ENDPOINT_ALLOWED_HOSTS', 'allowed.test');
    vi.stubEnv('RAG_GO_RULES', '/api/v1/datasets=http://allowed.test:9382');
    mockFetch(
      fetchMock,
      () =>
        new Response(JSON.stringify({ code: 0, data: [] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const app = createTestApp(createStores());
    const res = await app.request('/proxy/v1/datasets');
    expect(res.status).toBe(200);
    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).includes('allowed.test')),
    ).toBe(true);
  });
});
