import { Hono } from 'hono';
import { describe, expect, it, vi } from 'vitest';

import { authSessionMiddleware } from '../middleware/auth-session';
import { createKgGate } from '../middleware/kg-gate';
import type { KgConfigResult } from '../services/kg-config';
import {
  createKgRoutes,
  isKgUpstreamAllowed,
  resolveKgUpstreamPath,
} from './kg';

const okConfig: KgConfigResult = {
  ok: true,
  config: { baseUrl: 'http://kg.test' },
};

const SESSION_HEADERS = { Cookie: 'imt_token=test-token' };

function buildApp(
  deps: Parameters<typeof createKgRoutes>[0] = {},
  memberId: string | null = 'member-1',
  backendStore?: { getBackend: (id: string) => unknown },
  harnessStore?: unknown,
) {
  const app = new Hono();
  if (backendStore) {
    app.use('*', async (c, next) => {
      const setter = c as unknown as { set: (key: string, value: unknown) => void };
      setter.set('backendStore', backendStore);
      // 认证模式由租户主后端类型推导,auth-session 中间件需要 harnessStore 解析后端类型
      if (harnessStore) setter.set('harnessStore', harnessStore);
      await next();
    });
  }
  app.use('*', authSessionMiddleware);
  app.route(
    '/',
    createKgRoutes({
      configLoader: () => okConfig,
      resolveMemberId: async () => memberId ?? undefined,
      ...deps,
    }),
  );
  return app;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** 收集结构化埋点（`[kg.metric] {...}`）以便断言。 */
function captureSink() {
  const lines: string[] = [];
  return {
    lines,
    sink: { info: (line: string) => lines.push(line) },
  };
}

function parseEvents(lines: string[]): Array<Record<string, unknown>> {
  return lines.map((line) =>
    JSON.parse(line.replace(/^\[kg\.metric\] /, '')) as Record<string, unknown>,
  );
}

describe('resolveKgUpstreamPath', () => {
  it('maps both BFF prefixes to the upstream root', () => {
    expect(resolveKgUpstreamPath('/api/bff/kg/api/taskcenter/tasks')).toBe(
      '/api/taskcenter/tasks',
    );
    expect(resolveKgUpstreamPath('/kg/api/kgmcp/status')).toBe(
      '/api/kgmcp/status',
    );
    expect(resolveKgUpstreamPath('/kg')).toBe('/');
    expect(resolveKgUpstreamPath('/other')).toBeUndefined();
  });
});

describe('isKgUpstreamAllowed', () => {
  it('allows only whitelisted prefixes', () => {
    expect(isKgUpstreamAllowed('/api/taskcenter/tasks')).toBe(true);
    expect(isKgUpstreamAllowed('/api/kgmcp/status')).toBe(true);
    expect(isKgUpstreamAllowed('/api/auth/context')).toBe(true);
    expect(isKgUpstreamAllowed('/api/spaces')).toBe(true);
    expect(isKgUpstreamAllowed('/api/ontology/list')).toBe(false);
    expect(isKgUpstreamAllowed('/api/taskcenterx')).toBe(false);
  });
});

describe('kg gate', () => {
  it('returns 404 when kg is disabled', async () => {
    const app = new Hono();
    app.use(
      '/kg/*',
      createKgGate(() => false),
    );
    app.route('/', createKgRoutes({ configLoader: () => okConfig }));
    const res = await app.request('/kg/api/kgmcp/status');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('FEATURE_DISABLED');
  });
});

describe('kg proxy', () => {
  it('rejects requests without a host session', async () => {
    const app = buildApp();
    const res = await app.request('/api/bff/kg/api/kgmcp/status');
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('KG_SESSION_REQUIRED');
  });

  it('maps out-of-whitelist paths to 404', async () => {
    const app = buildApp();
    const res = await app.request('/kg/api/ontology/list', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(404);
  });

  it('rejects path traversal', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl });
    const res = await app.request('/kg/api/taskcenter/%2e%2e/ontology', {
      headers: SESSION_HEADERS,
    });
    // Hono/URL 可能先行归一化：无论 400（显式拒绝）还是 404（归一化后越界），都不得转发。
    expect([400, 404]).toContain(res.status);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('allows reads and task-center POST only', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl });

    const get = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(get.status).toBe(200);

    const blocked = await app.request('/kg/api/kgmcp/tasks/abc/pause', {
      method: 'POST',
      headers: SESSION_HEADERS,
    });
    expect(blocked.status).toBe(405);

    const taskOp = await app.request('/kg/api/taskcenter/tasks/abc/cancel', {
      method: 'POST',
      headers: SESSION_HEADERS,
    });
    expect(taskOp.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('injects tenant/user headers and never forwards cookie or host credentials', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl }, 'member-9');
    const res = await app.request('/kg/api/taskcenter/context', {
      headers: {
        ...SESSION_HEADERS,
        Authorization: 'Bearer host-jwt',
        'X-Backend-Id': '7',
        'X-Kg-Space': 'TEAM:team-01',
        'X-User-Id': 'spoofed',
        Accept: 'application/json',
      },
    });
    expect(res.status).toBe(200);

    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    const [url, init] = calls[0];
    expect(url).toBe('http://kg.test/api/taskcenter/context');
    const headers = init.headers as Headers;
    expect(headers.get('X-Tenant-Id')).toBe('7');
    expect(headers.get('X-User-Id')).toBe('member-9');
    expect(headers.get('X-Kg-Space')).toBe('TEAM:team-01');
    expect(headers.get('Cookie')).toBeNull();
    // 宿主 RAG JWT 不得泄露给 ONTOWEB。
    expect(headers.get('Authorization')).toBeNull();
  });

  it('rejects an unregistered tenant instead of forwarding it upstream', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl }, 'member-1', {
      getBackend: () => undefined,
    });
    const res = await app.request('/kg/api/taskcenter/tasks', {
      headers: { ...SESSION_HEADERS, 'X-Backend-Id': 'ghost-tenant' },
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('KG_TENANT_INVALID');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('does not fabricate X-User-Id when member cannot be resolved', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl }, null);
    const res = await app.request('/kg/api/taskcenter/tasks', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(200);
    const headers = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1]
      .headers as Headers;
    expect(headers.get('X-User-Id')).toBeNull();
  });

  it('requires a resolvable member for enterprise tenants', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    // 租户 ent-1 的主后端是企业版 → 认证模式推导为 intellect-enterprise
    const enterpriseBackend = { id: 'ent-primary', type: 'intellect-enterprise' };
    const app = buildApp(
      { fetchImpl, resolveMemberId: async () => undefined },
      null,
      {
        getBackend: (id) =>
          id === 'ent-1' ? { id, intellectBackendId: enterpriseBackend.id } : undefined,
      },
      {
        get: (id: string) => (id === enterpriseBackend.id ? enterpriseBackend : undefined),
        list: () => [enterpriseBackend],
      },
    );
    const res = await app.request('/kg/api/taskcenter/tasks', {
      headers: { ...SESSION_HEADERS, 'X-Backend-Id': 'ent-1' },
    });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('KG_SESSION_INVALID');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a malformed X-Kg-Space instead of silently dropping it', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl });
    const res = await app.request('/kg/api/taskcenter/tasks', {
      headers: { ...SESSION_HEADERS, 'X-Kg-Space': 'space-1' },
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('KG_INVALID_SPACE');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects an oversized chunked body before calling the upstream', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl });
    const chunk = new Uint8Array(600 * 1024);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk);
        controller.enqueue(chunk);
        controller.close();
      },
    });
    const res = await app.request('/kg/api/taskcenter/tasks/abc/cancel', {
      method: 'POST',
      headers: SESSION_HEADERS,
      body,
      duplex: 'half',
    } as RequestInit);
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe('PAYLOAD_TOO_LARGE');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('forwards request query string', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ ok: true }));
    const app = buildApp({ fetchImpl });
    await app.request('/kg/api/taskcenter/tasks?limit=5&status=running', {
      headers: SESSION_HEADERS,
    });
    const calls = fetchImpl.mock.calls as unknown as [string][];
    expect(calls[0][0]).toBe(
      'http://kg.test/api/taskcenter/tasks?limit=5&status=running',
    );
  });

  it('returns 503 with Retry-After when the upstream is unreachable', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const app = buildApp({ fetchImpl });
    const res = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('30');
    expect((await res.json()).error).toBe('KG_UNAVAILABLE');
  });

  it('fails fast during the breaker cooldown window', async () => {
    let clock = 1_000;
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const app = buildApp({ fetchImpl, now: () => clock });

    for (let i = 0; i < 3; i += 1) {
      const res = await app.request('/kg/api/kgmcp/status', {
        headers: SESSION_HEADERS,
      });
      expect(res.status).toBe(503);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(3);

    clock += 1_000;
    const cooling = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(cooling.status).toBe(503);
    expect(fetchImpl).toHaveBeenCalledTimes(3);

    clock += 30_000;
    const recovered = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(recovered.status).toBe(503);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('passes through upstream 4xx/5xx and strips set-cookie', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ code: 500 }), {
          status: 500,
          headers: {
            'content-type': 'application/json',
            'set-cookie': 'kg=1; Path=/',
          },
        }),
    );
    const app = buildApp({ fetchImpl });
    const res = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(500);
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('reports misconfiguration as 503', async () => {
    const app = buildApp({
      configLoader: () => ({
        ok: false,
        statusCode: 503,
        error: 'KG_PROXY_MISCONFIGURED',
        message: 'missing base url',
      }),
      fetchImpl: vi.fn(),
    });
    const res = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('KG_PROXY_MISCONFIGURED');
  });
});

describe('kg observability', () => {
  it('emits kg.gate.blocked with the disabled reason', async () => {
    const { lines, sink } = captureSink();
    const app = new Hono();
    app.use(
      '/kg/*',
      createKgGate(() => false, {
        resolveReason: () => 'config_invalid',
        sink,
      }),
    );
    app.route('/', createKgRoutes({ configLoader: () => okConfig }));
    const res = await app.request('/kg/api/kgmcp/status');
    expect(res.status).toBe(404);
    expect(parseEvents(lines)).toEqual([
      { event: 'kg.gate.blocked', reason: 'config_invalid' },
    ]);
  });

  it('emits kg.proxy.error on upstream failure without leaking the full path', async () => {
    const { lines, sink } = captureSink();
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const app = buildApp({ fetchImpl, sink });
    await app.request('/kg/api/taskcenter/tasks/42/detail', {
      headers: SESSION_HEADERS,
    });
    expect(parseEvents(lines)).toEqual([
      {
        event: 'kg.proxy.error',
        reason: 'upstream_unreachable',
        prefix: '/api/taskcenter',
        tenant: '0',
        status: 503,
      },
    ]);
    expect(lines[0]).not.toContain('/api/taskcenter/tasks/42/detail');
  });

  it('emits kg.proxy.error for upstream 5xx with status', async () => {
    const { lines, sink } = captureSink();
    const fetchImpl = vi.fn(
      async () => new Response(JSON.stringify({ ok: false }), { status: 502 }),
    );
    const app = buildApp({ fetchImpl, sink });
    const res = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(502);
    expect(parseEvents(lines)).toEqual([
      {
        event: 'kg.proxy.error',
        reason: 'upstream_5xx',
        prefix: '/api/kgmcp',
        tenant: '0',
        status: 502,
      },
    ]);
  });

  it('emits kg.proxy.error with breaker_open during cooldown', async () => {
    let clock = 1_000;
    const { lines, sink } = captureSink();
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const app = buildApp({ fetchImpl, sink, now: () => clock });

    for (let i = 0; i < 3; i += 1) {
      await app.request('/kg/api/kgmcp/status', { headers: SESSION_HEADERS });
    }
    lines.length = 0;
    clock += 1_000;
    const cooling = await app.request('/kg/api/kgmcp/status', {
      headers: SESSION_HEADERS,
    });
    expect(cooling.status).toBe(503);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(parseEvents(lines)).toEqual([
      {
        event: 'kg.proxy.error',
        reason: 'breaker_open',
        prefix: '/api/kgmcp',
        tenant: '0',
        status: 503,
      },
    ]);
  });

  it('emits kg.proxy.error when the proxy is misconfigured', async () => {
    const { lines, sink } = captureSink();
    const app = buildApp({
      configLoader: () => ({
        ok: false,
        statusCode: 503,
        error: 'KG_PROXY_MISCONFIGURED',
        message: 'missing base url',
      }),
      fetchImpl: vi.fn(),
      sink,
    });
    await app.request('/kg/api/kgmcp/status', { headers: SESSION_HEADERS });
    expect(parseEvents(lines)[0]).toMatchObject({
      event: 'kg.proxy.error',
      reason: 'misconfigured',
      prefix: '/api/kgmcp',
    });
  });
});
