import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { createAistackGate } from '../middleware/aistack-gate';
import { authSessionMiddleware } from '../middleware/auth-session';
import type { AistackConfigResult } from '../services/aistack-config';
import {
  loadAistackConfig,
  selectAistackApiKey,
} from '../services/aistack-config';
import {
  createAistackRoutes,
  isAistackUpstreamAllowed,
  resolveAistackAllowSensitive,
  resolveAistackAllowWrite,
  resolveAistackMaxBodyBytes,
  resolveAistackReadTimeoutMs,
  resolveAistackUpstreamPath,
} from './aistack';

const okConfig: AistackConfigResult = {
  ok: true,
  config: { baseUrl: 'http://aistack.test/aistack', apiKey: 'sk-service-key' },
};

const SESSION_HEADERS = { Cookie: 'imt_token=test-token' };

function buildApp(
  deps: Parameters<typeof createAistackRoutes>[0] = {},
  memberId: string | null = 'member-1',
  backendStore?: { getBackend: (id: string) => unknown },
) {
  const app = new Hono();
  if (backendStore) {
    app.use('*', async (c, next) => {
      (c as unknown as { set: (key: string, value: unknown) => void }).set(
        'backendStore',
        backendStore,
      );
      await next();
    });
  }
  app.use('*', authSessionMiddleware);
  app.route(
    '/',
    createAistackRoutes({
      configLoader: () => okConfig,
      resolveMemberInfo: async () =>
        memberId ? { memberId, role: 'member' } : undefined,
      ...deps,
    }),
  );
  return app;
}

describe('resolveAistackUpstreamPath', () => {
  it('maps both BFF prefixes to the upstream root', () => {
    expect(resolveAistackUpstreamPath('/api/bff/aistack/v2/models')).toBe(
      '/v2/models',
    );
    expect(resolveAistackUpstreamPath('/aistack/v2/model-instances')).toBe(
      '/v2/model-instances',
    );
    expect(resolveAistackUpstreamPath('/other')).toBeUndefined();
  });
});

describe('isAistackUpstreamAllowed', () => {
  it('allows the model management domain prefixes', () => {
    expect(isAistackUpstreamAllowed('/v2/models')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/models/42')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/model-routes')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/model-routes/7/access')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/model-providers/3/test-model')).toBe(
      true,
    );
    expect(isAistackUpstreamAllowed('/v2/my-models')).toBe(true);
    expect(
      isAistackUpstreamAllowed('/v2/benchmark-profiles/default-config'),
    ).toBe(true);
    expect(isAistackUpstreamAllowed('/v1/models')).toBe(true);
    expect(isAistackUpstreamAllowed('/v1/chat/completions')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/dashboard/usage/stats')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/cache-services')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/gpu-instances')).toBe(true);
    expect(isAistackUpstreamAllowed('/v2/gpu-instance-types/aggregated')).toBe(
      true,
    );
  });

  it('rejects resource, identity and credential surfaces', () => {
    expect(isAistackUpstreamAllowed('/v2/clusters')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/workers')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/gpu-devices')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/cloud-credentials')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/users')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/organizations')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/api-keys')).toBe(false);
    expect(isAistackUpstreamAllowed('/auth/login')).toBe(false);
    expect(isAistackUpstreamAllowed('/v1/api-keys')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/model-sets')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/model-evaluations')).toBe(false);
  });

  it('uses segment boundaries and rejects encoded traversal', () => {
    expect(isAistackUpstreamAllowed('/v2/models-evil')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/models/../clusters')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/models/%2e%2e/clusters')).toBe(false);
    expect(isAistackUpstreamAllowed('/v2/models//42')).toBe(false);
  });

  it('keeps the SSH public-key surface disabled unless explicitly allowed', () => {
    expect(isAistackUpstreamAllowed('/v2/gpu-instance-ssh-public-keys')).toBe(
      false,
    );
    expect(
      isAistackUpstreamAllowed('/v2/gpu-instance-ssh-public-keys', {
        allowSensitive: true,
      }),
    ).toBe(true);
  });
});

describe('loadAistackConfig', () => {
  it('fails closed when base url or api key is missing', () => {
    expect(loadAistackConfig({}).ok).toBe(false);
    expect(
      loadAistackConfig({
        AISTACK_BASE_URL: 'http://aistack.test',
        AISTACK_API_KEY: '',
      }).ok,
    ).toBe(false);
  });

  it('rejects non-http protocols, credentials in url and query strings', () => {
    expect(
      loadAistackConfig({
        AISTACK_BASE_URL: 'ftp://x',
        AISTACK_API_KEY: 'k',
      }).ok,
    ).toBe(false);
    expect(
      loadAistackConfig({
        AISTACK_BASE_URL: 'http://u:p@host',
        AISTACK_API_KEY: 'k',
      }).ok,
    ).toBe(false);
    expect(
      loadAistackConfig({
        AISTACK_BASE_URL: 'http://host?a=1',
        AISTACK_API_KEY: 'k',
      }).ok,
    ).toBe(false);
    const ok = loadAistackConfig({
      AISTACK_BASE_URL: 'https://ai.wust.edu.cn/aistack/',
      AISTACK_API_KEY: 'sk-k',
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.config.baseUrl).toBe('https://ai.wust.edu.cn/aistack');
    }
  });

  it('keeps the admin key optional', () => {
    const withAdmin = loadAistackConfig({
      AISTACK_BASE_URL: 'http://aistack.test',
      AISTACK_API_KEY: 'sk-read',
      AISTACK_ADMIN_API_KEY: ' sk-admin ',
    });
    expect(withAdmin.ok).toBe(true);
    if (withAdmin.ok) {
      expect(withAdmin.config.apiKey).toBe('sk-read');
      expect(withAdmin.config.adminApiKey).toBe('sk-admin');
    }

    const withoutAdmin = loadAistackConfig({
      AISTACK_BASE_URL: 'http://aistack.test',
      AISTACK_API_KEY: 'sk-read',
      AISTACK_ADMIN_API_KEY: '  ',
    });
    expect(withoutAdmin.ok).toBe(true);
    if (withoutAdmin.ok) {
      expect(withoutAdmin.config.adminApiKey).toBeUndefined();
    }
  });
});

describe('selectAistackApiKey', () => {
  const config = {
    baseUrl: 'http://aistack.test',
    apiKey: 'sk-read',
    adminApiKey: 'sk-admin',
  };

  it('uses the admin key only for global admin roles', () => {
    expect(selectAistackApiKey(config, 'owner').tier).toBe('admin');
    expect(selectAistackApiKey(config, ' ADMIN ').apiKey).toBe('sk-admin');
    expect(selectAistackApiKey(config, 'member').apiKey).toBe('sk-read');
    expect(selectAistackApiKey(config, undefined).apiKey).toBe('sk-read');
  });

  it('falls back to the read key when no admin key is configured', () => {
    expect(
      selectAistackApiKey(
        { baseUrl: config.baseUrl, apiKey: 'sk-read' },
        'owner',
      ),
    ).toEqual({ apiKey: 'sk-read', tier: 'read' });
  });
});

describe('resolveAistackMaxBodyBytes', () => {
  it('falls back to 10MB on missing or invalid values', () => {
    expect(resolveAistackMaxBodyBytes({})).toBe(10 * 1024 * 1024);
    expect(resolveAistackMaxBodyBytes({ AISTACK_MAX_BODY_BYTES: 'nope' })).toBe(
      10 * 1024 * 1024,
    );
    expect(resolveAistackMaxBodyBytes({ AISTACK_MAX_BODY_BYTES: '2048' })).toBe(
      2048,
    );
  });
});

describe('aistack policy flags', () => {
  it('defaults writes and sensitive APIs to disabled', () => {
    expect(resolveAistackAllowWrite({})).toBe(false);
    expect(resolveAistackAllowSensitive({})).toBe(false);
    expect(resolveAistackAllowWrite({ AISTACK_ALLOW_WRITE: 'true' })).toBe(
      true,
    );
    expect(
      resolveAistackAllowSensitive({ AISTACK_ALLOW_SENSITIVE: 'true' }),
    ).toBe(true);
  });

  it('gives logs and exports the long read timeout', () => {
    expect(resolveAistackReadTimeoutMs('/v2/models')).toBe(60_000);
    expect(
      resolveAistackReadTimeoutMs('/v2/model-instances/3/logs?follow=true'),
    ).toBe(600_000);
    expect(resolveAistackReadTimeoutMs('/v2/models/export')).toBe(600_000);
  });
});

describe('createAistackRoutes', () => {
  it('rejects non-whitelisted upstream paths with 404', async () => {
    const app = buildApp();
    const res = await app.request('/aistack/v2/cloud-credentials', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(404);
  });

  it('requires a host session before touching the upstream', async () => {
    const app = buildApp();
    const res = await app.request('/aistack/v2/models');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('AISTACK_SESSION_REQUIRED');
  });

  it('rejects unregistered tenants chosen via X-Backend-Id', async () => {
    const app = buildApp({}, 'member-1', { getBackend: () => undefined });
    const res = await app.request('/aistack/v2/models', {
      headers: { ...SESSION_HEADERS, 'X-Backend-Id': 'tenant-unknown' },
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('AISTACK_TENANT_INVALID');
  });

  it('proxies to the configured upstream with service-account bearer and no host identity leak', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const accessLogs: string[] = [];
    const app = buildApp({
      allowWrite: true,
      resolveMemberInfo: async () => ({ memberId: 'member-1', role: 'admin' }),
      accessLog: (line) => accessLogs.push(line),
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    const res = await app.request('/api/bff/aistack/v2/models?page=1', {
      method: 'POST',
      headers: {
        ...SESSION_HEADERS,
        'content-type': 'application/json',
        Authorization: 'Bearer host-user-token',
      },
      body: JSON.stringify({ name: 'qwen' }),
    });
    expect(res.status).toBe(200);
    expect(seen).toHaveLength(1);
    // baseUrl 含子路径 base_path 时拼接为 /aistack/v2/models
    expect(seen[0].url).toBe('http://aistack.test/aistack/v2/models?page=1');
    const headers = new Headers(seen[0].init.headers);
    // 上游鉴权 = 服务账号 API Key（覆盖宿主 Authorization）
    expect(headers.get('Authorization')).toBe('Bearer sk-service-key');
    expect(headers.get('X-Request-Id')).toBeTruthy();
    // 宿主身份不得外发
    expect(headers.get('Cookie')).toBeNull();
    // 代理响应剥离 set-cookie
    expect(res.headers.get('set-cookie')).toBeNull();
    // 访问审计含用户归因
    expect(accessLogs.join('\n')).toContain('"user":"member-1"');
  });

  it('rejects management writes for member role even when writes are enabled', async () => {
    let attempts = 0;
    const logs: string[] = [];
    const app = buildApp({
      allowWrite: true,
      accessLog: (line) => logs.push(line),
      fetchImpl: async () => {
        attempts += 1;
        return new Response('{}', { status: 200 });
      },
    });
    const res = await app.request('/aistack/v2/models', {
      method: 'POST',
      headers: SESSION_HEADERS,
      body: '{}',
    });
    expect(res.status).toBe(403);
    expect(attempts).toBe(0);
    expect(await res.json()).toMatchObject({
      error: 'AISTACK_WRITE_FORBIDDEN',
    });
    expect(logs.join('\n')).toContain('write_role_denied');
  });

  it('injects the admin key for admin roles and the read key otherwise', async () => {
    const seen: string[] = [];
    const accessLogs: string[] = [];
    const app = buildApp({
      configLoader: () => ({
        ok: true,
        config: {
          baseUrl: 'http://aistack.test/aistack',
          apiKey: 'sk-read',
          adminApiKey: 'sk-admin',
        },
      }),
      resolveMemberInfo: async (c) => ({
        memberId: 'member-1',
        role: c.req.header('X-Test-Role') ?? 'member',
      }),
      accessLog: (line) => accessLogs.push(line),
      fetchImpl: async (_url, init) => {
        seen.push(new Headers(init?.headers).get('Authorization') ?? '');
        return new Response(JSON.stringify({ items: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    await app.request('/aistack/v2/models', {
      headers: { ...SESSION_HEADERS, 'X-Test-Role': 'owner' },
    });
    await app.request('/aistack/v2/models', {
      headers: { ...SESSION_HEADERS, 'X-Test-Role': 'member' },
    });

    expect(seen).toEqual(['Bearer sk-admin', 'Bearer sk-read']);
    expect(accessLogs.join('\n')).toContain('"keyTier":"admin"');
    expect(accessLogs.join('\n')).toContain('"keyTier":"read"');
  });

  it('streams inference responses without buffering the SSE body', async () => {
    const app = buildApp({
      fetchImpl: async (url, init) => {
        expect(String(url)).toBe(
          'http://aistack.test/aistack/v1/chat/completions',
        );
        const headers = new Headers(init?.headers);
        expect(headers.get('Authorization')).toBe('Bearer sk-service-key');
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                new TextEncoder().encode('data: {"choices":[]}\n\n'),
              );
              controller.close();
            },
          }),
          {
            status: 200,
            headers: { 'content-type': 'text/event-stream' },
          },
        );
      },
    });

    const res = await app.request('/aistack/v1/chat/completions', {
      method: 'POST',
      headers: {
        ...SESSION_HEADERS,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen',
        messages: [{ role: 'user', content: 'hello' }],
        stream: true,
      }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    expect(res.headers.get('x-accel-buffering')).toBe('no');
    expect(await res.text()).toContain('choices');
  });

  it('returns 401 instead of proceeding anonymously in enterprise mode', async () => {
    const enterprise = new Hono();
    enterprise.use('*', (c, next) => {
      (c as unknown as { set: (key: string, value: unknown) => void }).set(
        'authSession',
        {
          token: 'imt-token',
          backendId: '0',
          authMode: 'intellect-enterprise',
        },
      );
      return next();
    });
    enterprise.route(
      '/',
      createAistackRoutes({
        configLoader: () => okConfig,
        resolveMemberInfo: async () => undefined,
      }),
    );
    const res = await enterprise.request('/aistack/v2/models');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('AISTACK_SESSION_INVALID');
  });

  it('buffers POST bodies and enforces the configured limit', async () => {
    const app = buildApp({
      allowWrite: true,
      maxBodyBytes: 16,
      resolveMemberInfo: async () => ({ memberId: 'member-1', role: 'admin' }),
    });
    const res = await app.request('/aistack/v2/models', {
      method: 'POST',
      headers: SESSION_HEADERS,
      body: 'x'.repeat(64),
    });
    expect(res.status).toBe(413);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('PAYLOAD_TOO_LARGE');
  });

  it('blocks management writes by default before touching the upstream', async () => {
    let attempts = 0;
    const logs: string[] = [];
    const app = buildApp({
      accessLog: (line) => logs.push(line),
      fetchImpl: async () => {
        attempts += 1;
        return new Response('{}', { status: 200 });
      },
    });
    const res = await app.request('/aistack/v2/models', {
      method: 'POST',
      headers: SESSION_HEADERS,
      body: '{}',
    });
    expect(res.status).toBe(403);
    expect(attempts).toBe(0);
    expect((await res.json()) as { error: string }).toMatchObject({
      error: 'AISTACK_WRITE_DISABLED',
    });
    expect(logs.join('\n')).toContain('write_disabled');
  });

  it('allows inference POST while management writes stay disabled', async () => {
    const app = buildApp({
      fetchImpl: async () =>
        new Response('{"ok":true}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    });
    const res = await app.request('/aistack/v1/chat/completions', {
      method: 'POST',
      headers: { ...SESSION_HEADERS, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(200);
  });

  it('blocks sensitive reads by default', async () => {
    let attempts = 0;
    const app = buildApp({
      fetchImpl: async () => {
        attempts += 1;
        return new Response('{}', { status: 200 });
      },
    });
    const res = await app.request('/aistack/v2/gpu-instance-ssh-public-keys', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(403);
    expect(attempts).toBe(0);
    expect((await res.json()) as { error: string }).toMatchObject({
      error: 'AISTACK_SENSITIVE_DISABLED',
    });
  });

  it('opens the breaker after repeated upstream failures', async () => {
    let attempts = 0;
    const app = buildApp({
      fetchImpl: async () => {
        attempts += 1;
        throw new Error('boom');
      },
      now: () => 1_000_000,
    });
    for (let i = 0; i < 3; i += 1) {
      const res = await app.request('/aistack/v2/models', {
        headers: SESSION_HEADERS,
      });
      expect(res.status).toBe(503);
    }
    expect(attempts).toBe(3);
    const cooled = await app.request('/aistack/v2/models', {
      headers: SESSION_HEADERS,
    });
    expect(cooled.status).toBe(503);
    expect(attempts).toBe(3);
    expect(cooled.headers.get('retry-after')).toBe('30');
  });

  it('returns 503 with structured error when misconfigured', async () => {
    const app = buildApp({
      configLoader: () => ({
        ok: false,
        statusCode: 503,
        error: 'AISTACK_PROXY_MISCONFIGURED',
        message: 'missing api key',
      }),
    });
    const res = await app.request('/aistack/v2/models', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('AISTACK_PROXY_MISCONFIGURED');
  });
});

describe('createAistackGate', () => {
  it('blocks with 404 and logs the reason when disabled', async () => {
    const lines: string[] = [];
    const app = new Hono();
    app.use(
      '/aistack/*',
      createAistackGate(() => false, {
        resolveReason: () => 'flag_disabled',
        sink: (l) => lines.push(l),
      }),
    );
    app.route('/', createAistackRoutes({ configLoader: () => okConfig }));
    const res = await app.request('/aistack/v2/models');
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('FEATURE_DISABLED');
    expect(lines.join('\n')).toContain('flag_disabled');
  });

  it('passes through when enabled', async () => {
    const app = new Hono();
    app.use(
      '/aistack/*',
      createAistackGate(() => true),
    );
    app.route(
      '/',
      createAistackRoutes({
        configLoader: () => okConfig,
        fetchImpl: async () =>
          new Response('{"items":[]}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      }),
    );
    const res = await app.request('/aistack/v2/models', {
      headers: { Authorization: 'Bearer community-token' },
    });
    expect(res.status).toBe(200);
  });
});
