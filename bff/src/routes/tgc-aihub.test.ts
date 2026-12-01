import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

import { authSessionMiddleware } from '../middleware/auth-session';
import { createTgcAihubGate } from '../middleware/tgc-aihub-gate';
import { loadTgcAihubConfig } from '../services/tgc-aihub-config';
import type { TgcAihubConfigResult } from '../services/tgc-aihub-config';
import {
  createTgcAihubRoutes,
  isTgcAihubUpstreamAllowed,
  resolveTgcAihubMaxBodyBytes,
  resolveTgcAihubUpstreamPath,
} from './tgc-aihub';

const okConfig: TgcAihubConfigResult = {
  ok: true,
  config: { baseUrl: 'http://tgc-aihub.test' },
};

const SESSION_HEADERS = { Cookie: 'imt_token=test-token' };

function buildApp(
  deps: Parameters<typeof createTgcAihubRoutes>[0] = {},
  memberId: string | null = 'member-1',
  backendStore?: { getBackend: (id: string) => unknown },
) {
  const app = new Hono();
  if (backendStore) {
    app.use('*', async (c, next) => {
      (
        c as unknown as { set: (key: string, value: unknown) => void }
      ).set('backendStore', backendStore);
      await next();
    });
  }
  app.use('*', authSessionMiddleware);
  app.route(
    '/',
    createTgcAihubRoutes({
      configLoader: () => okConfig,
      resolveMemberId: async () => memberId ?? undefined,
      ...deps,
    }),
  );
  return app;
}

describe('resolveTgcAihubUpstreamPath', () => {
  it('maps both BFF prefixes to the upstream root', () => {
    expect(resolveTgcAihubUpstreamPath('/api/bff/tgc-aihub/api/v1/datasets')).toBe(
      '/api/v1/datasets',
    );
    expect(resolveTgcAihubUpstreamPath('/tgc-aihub/api/v1/tasks')).toBe(
      '/api/v1/tasks',
    );
    expect(resolveTgcAihubUpstreamPath('/other')).toBeUndefined();
  });
});

describe('isTgcAihubUpstreamAllowed', () => {
  it('allows only the versioned API prefix', () => {
    expect(isTgcAihubUpstreamAllowed('/api/v1')).toBe(true);
    expect(isTgcAihubUpstreamAllowed('/api/v1/datasets')).toBe(true);
    expect(isTgcAihubUpstreamAllowed('/api/v2/datasets')).toBe(false);
    expect(isTgcAihubUpstreamAllowed('/internal/debug')).toBe(false);
    expect(isTgcAihubUpstreamAllowed('/')).toBe(false);
  });
});

describe('loadTgcAihubConfig', () => {
  it('fails closed when the base url is missing', () => {
    const result = loadTgcAihubConfig({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('TGC_AIHUB_PROXY_MISCONFIGURED');
    }
  });

  it('rejects non-http protocols, credentials and query strings', () => {
    expect(loadTgcAihubConfig({ TGC_AIHUB_BASE_URL: 'ftp://x' }).ok).toBe(false);
    expect(
      loadTgcAihubConfig({ TGC_AIHUB_BASE_URL: 'http://u:p@host' }).ok,
    ).toBe(false);
    expect(
      loadTgcAihubConfig({ TGC_AIHUB_BASE_URL: 'http://host?a=1' }).ok,
    ).toBe(false);
    const ok = loadTgcAihubConfig({ TGC_AIHUB_BASE_URL: 'http://host:9490/' });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.config.baseUrl).toBe('http://host:9490');
    }
  });
});

describe('resolveTgcAihubMaxBodyBytes', () => {
  it('falls back to 10MB on missing or invalid values', () => {
    expect(resolveTgcAihubMaxBodyBytes({})).toBe(10 * 1024 * 1024);
    expect(resolveTgcAihubMaxBodyBytes({ TGC_AIHUB_MAX_BODY_BYTES: 'nope' })).toBe(
      10 * 1024 * 1024,
    );
    expect(resolveTgcAihubMaxBodyBytes({ TGC_AIHUB_MAX_BODY_BYTES: '1024' })).toBe(
      1024,
    );
  });
});

describe('createTgcAihubRoutes', () => {
  it('rejects non-whitelisted upstream paths with 404', async () => {
    const app = buildApp();
    const res = await app.request('/tgc-aihub/internal/debug', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(404);
  });

  it('requires a host session before touching the upstream', async () => {
    const app = buildApp();
    const res = await app.request('/tgc-aihub/api/v1/datasets');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('TGC_AIHUB_SESSION_REQUIRED');
  });

  it('rejects unregistered tenants chosen via X-Backend-Id', async () => {
    const app = buildApp(
      {},
      'member-1',
      { getBackend: () => undefined },
    );
    const res = await app.request('/tgc-aihub/api/v1/datasets', {
      headers: { ...SESSION_HEADERS, 'X-Backend-Id': 'tenant-unknown' },
    });
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('TGC_AIHUB_TENANT_INVALID');
  });

  it('proxies to the configured upstream and injects tenant/user headers', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const app = buildApp({
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });
    const res = await app.request(
      '/api/bff/tgc-aihub/api/v1/datasets?page=1',
      {
        method: 'POST',
        headers: {
          ...SESSION_HEADERS,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ name: 'ds-1' }),
      },
    );
    expect(res.status).toBe(200);
    expect(seen).toHaveLength(1);
    expect(seen[0].url).toBe('http://tgc-aihub.test/api/v1/datasets?page=1');
    const headers = new Headers(seen[0].init.headers);
    expect(headers.get('X-Tenant-Id')).toBe('0');
    expect(headers.get('X-User-Id')).toBe('member-1');
    expect(headers.get('X-Request-Id')).toBeTruthy();
    // X8：未注入 resolveMemberRole 时不下发 X-User-Role（后端按普通用户处理）
    expect(headers.get('X-User-Role')).toBeNull();
    // 宿主身份不得外发
    expect(headers.get('Authorization')).toBeNull();
    expect(headers.get('Cookie')).toBeNull();
    // 代理响应剥离 set-cookie
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('returns 401 instead of forging X-User-Id in enterprise mode', async () => {
    // 通过自定义 session 注入中间件模拟企业模式（authMode=intellect-enterprise）
    const enterprise = new Hono();
    enterprise.use('*', (c, next) => {
      (
        c as unknown as { set: (key: string, value: unknown) => void }
      ).set('authSession', {
        token: 'imt-token',
        backendId: '0',
        authMode: 'intellect-enterprise',
      });
      return next();
    });
    enterprise.route(
      '/',
      createTgcAihubRoutes({
        configLoader: () => okConfig,
        resolveMemberId: async () => undefined,
      }),
    );
    const res = await enterprise.request('/tgc-aihub/api/v1/datasets');
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('TGC_AIHUB_SESSION_INVALID');
  });

  it('buffers POST bodies and enforces the configured limit', async () => {
    const app = buildApp({ maxBodyBytes: 16 });
    const res = await app.request('/tgc-aihub/api/v1/datasets', {
      method: 'POST',
      headers: SESSION_HEADERS,
      body: 'x'.repeat(64),
    });
    expect(res.status).toBe(413);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('PAYLOAD_TOO_LARGE');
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
      const res = await app.request('/tgc-aihub/api/v1/datasets', {
        headers: SESSION_HEADERS,
      });
      expect(res.status).toBe(503);
    }
    expect(attempts).toBe(3);
    // 冷却窗口内快速失败，不再触达上游
    const cooled = await app.request('/tgc-aihub/api/v1/datasets', {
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
        error: 'TGC_AIHUB_PROXY_MISCONFIGURED',
        message: 'missing base url',
      }),
    });
    const res = await app.request('/tgc-aihub/api/v1/datasets', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('TGC_AIHUB_PROXY_MISCONFIGURED');
  });
});

describe('createTgcAihubGate', () => {
  it('blocks with 404 and logs the reason when disabled', async () => {
    const lines: string[] = [];
    const app = new Hono();
    app.use(
      '/tgc-aihub/*',
      createTgcAihubGate(
        () => false,
        { resolveReason: () => 'flag_disabled', sink: (l) => lines.push(l) },
      ),
    );
    app.route('/', createTgcAihubRoutes({ configLoader: () => okConfig }));
    const res = await app.request('/tgc-aihub/api/v1/datasets');
    expect(res.status).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe('FEATURE_DISABLED');
    expect(lines.join('\n')).toContain('flag_disabled');
  });

  it('passes through when enabled', async () => {
    const app = new Hono();
    app.use('/tgc-aihub/*', createTgcAihubGate(() => true));
    app.route(
      '/',
      createTgcAihubRoutes({
        configLoader: () => okConfig,
        fetchImpl: async () =>
          new Response('{"ok":true}', {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      }),
    );
    const res = await app.request('/tgc-aihub/api/v1/health', {
      // gate 测试未挂 authSessionMiddleware,用 Authorization 头作为宿主鉴权兜底判据
      headers: { Authorization: 'Bearer community-token' },
    });
    expect(res.status).toBe(200);
  });
});

describe('X8: X-User-Role 注入', () => {
  async function capturedHeaders(
    role: string | undefined | null,
  ): Promise<Headers> {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const app = buildApp({
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
      resolveMemberRole: async () => role ?? undefined,
    });
    const res = await app.request('/api/bff/tgc-aihub/api/v1/tasks', {
      headers: SESSION_HEADERS,
    });
    expect(res.status).toBe(200);
    return new Headers(seen[0].init.headers);
  }

  it('owner/admin/member 均在白名单内，原样下发', async () => {
    for (const r of ['owner', 'admin', 'member']) {
      const h = await capturedHeaders(r);
      expect(h.get('X-User-Role')).toBe(r);
    }
  });

  it('大小写归一（OWNER → owner）', async () => {
    const h = await capturedHeaders('ADMIN');
    expect(h.get('X-User-Role')).toBe('admin');
  });

  it('非白名单值不下发（防上游任意字符串透传）', async () => {
    const h = await capturedHeaders('superuser');
    expect(h.get('X-User-Role')).toBeNull();
  });

  it('解析不到角色时不下发（fail-closed：后端按普通用户）', async () => {
    const h = await capturedHeaders(null);
    expect(h.get('X-User-Role')).toBeNull();
  });

  it('客户端自带的 X-User-Role 不被透传', async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const app = buildApp({
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
      resolveMemberRole: async () => undefined,
    });
    await app.request('/api/bff/tgc-aihub/api/v1/tasks', {
      headers: { ...SESSION_HEADERS, 'X-User-Role': 'admin' },
    });
    const h = new Headers(seen[0].init.headers);
    expect(h.get('X-User-Role')).toBeNull();
  });
});
