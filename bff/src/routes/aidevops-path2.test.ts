/**
 * Path-2: AI DevOps 用户级 uid 断言注入回归。
 *
 * 覆盖：
 * - 插件代理 /plugins/ai-devops/proxy/* 在 user/auto 模式按用户注入断言、剥离浏览器凭据；
 * - 未登录/会话缺失 fail-closed 401；auto 无断言回落既有通道；
 * - /api/bff/aidevops/* 路由的 user 模式注入与 401 失效重试；
 * - 非 ai-devops 插件与 service 缺省模式保持旧行为。
 */
import { Hono } from 'hono';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

const resolveMock = vi.hoisted(() => vi.fn());
const invalidateMock = vi.hoisted(() => vi.fn());

vi.mock('../services/uid-assertion-exchange', () => ({
  IDP_SESSION_COOKIE: 'bff_idp_session',
  resolveUidAssertion: resolveMock,
  invalidateUidAssertions: invalidateMock,
}));

let aidevopsRoutes: typeof import('./aidevops').aidevopsRoutes;
let pluginsRoutes: typeof import('./plugins').pluginsRoutes;
let fixtureDir: string;
// 随机不透明会话键格式（真实登录由 idpSessionKey 生成；此处固定样本便于断言）
const IDP_SESSION = `0:s2.${'a'.repeat(43)}`;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeAll(async () => {
  fixtureDir = await mkdtemp(join(tmpdir(), 'agentui-path2-test-'));
  process.env.BFF_PLUGINS_DIR = fixtureDir;
  process.env.BFF_PLUGIN_STATE_FILE = join(fixtureDir, 'plugin-state.json');
  process.env.BFF_PLUGIN_AUDIT_FILE = join(fixtureDir, 'plugin-audit.jsonl');
  process.env.BFF_PLUGIN_INSTALL_TOKEN = 'test-admin-token';
  process.env.AIDEVOPS_ENABLED = 'true';
  process.env.AIDEVOPS_BASE_URL = 'http://aidevops.test';
  process.env.AIDEVOPS_USERNAME = 'admin';
  process.env.AIDEVOPS_PASSWORD = 'test-password';

  for (const [id, target, label] of [
    ['ai-devops', 'http://127.0.0.1:5566', 'AI DevOps'],
    ['other-plugin', 'http://127.0.0.1:5566', '其他插件'],
  ] as const) {
    const dir = join(fixtureDir, id);
    await mkdir(join(dir, 'ui/dist'), { recursive: true });
    await writeFile(
      join(dir, 'app.json'),
      JSON.stringify({
        id,
        path: `/${id}`,
        label,
        entry: 'ui/dist/index.js',
        backend: { type: 'proxy', target },
      }),
    );
    await writeFile(join(dir, 'ui/dist/index.js'), 'export {}');
  }

  ({ aidevopsRoutes } = await import('./aidevops'));
  ({ pluginsRoutes } = await import('./plugins'));
});

afterAll(async () => {
  delete process.env.BFF_PLUGINS_DIR;
  delete process.env.BFF_PLUGIN_STATE_FILE;
  delete process.env.BFF_PLUGIN_AUDIT_FILE;
  delete process.env.BFF_PLUGIN_INSTALL_TOKEN;
  delete process.env.AIDEVOPS_AUTH_MODE;
  await rm(fixtureDir, { recursive: true, force: true });
});

beforeEach(() => {
  resolveMock.mockReset();
  invalidateMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.AIDEVOPS_AUTH_MODE;
  delete process.env.BFF_UID_ASSERTION_AUD_AIDEVOPS;
});

describe('Path-2 插件代理 ai-devops', () => {
  it('user 模式按会话注入 uid 断言并剥离浏览器 cookie/authorization', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    resolveMock.mockResolvedValue('assert-plugin');
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/?form_data=%7B%7D',
      {
        headers: {
          cookie: `bff_idp_session=${IDP_SESSION}; imt_token=secret`,
          authorization: 'Bearer spoofed',
        },
      },
    );

    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      URL,
      RequestInit,
    ];
    expect(String(url)).toBe(
      'http://127.0.0.1:5566/dataset_modelview/api/?form_data=%7B%7D',
    );
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer assert-plugin');
    expect(headers.get('cookie')).toBeNull();
    expect(resolveMock).toHaveBeenCalledWith(IDP_SESSION, 'aidevops');
  });

  it('user 模式无 IdP 会话时 fail-closed 401 且不发上游请求', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
    );

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it('auto 模式无用户会话且无 Authorization 时回落既有透传并告警', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'auto';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
      { headers: { accept: 'application/json' } },
    );

    expect(res.status).toBe(200);
    const headers = new Headers(
      (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers,
    );
    expect(headers.get('accept')).toBe('application/json');
    expect(headers.get('authorization')).toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it('auto 模式 Authorization-only 无 cookie 时 fail-closed 401', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'auto';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
      { headers: { authorization: 'Bearer user-jwt' } },
    );

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('auto 模式已登录用户缺断言时 fail-closed 401（不可降级到共享服务账号）', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'auto';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
      { headers: { cookie: 'imt_token=user-session' } },
    );

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('注入断言后上游 401 失效缓存，GET 用新断言重试一次', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    resolveMock
      .mockResolvedValueOnce('assert-old')
      .mockResolvedValueOnce('assert-new');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
      { headers: { cookie: `bff_idp_session=${IDP_SESSION}` } },
    );

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(invalidateMock).toHaveBeenCalledWith(
      IDP_SESSION,
      'aidevops',
      'assert-old',
    );
    const secondHeaders = new Headers(
      (fetchMock.mock.calls[1] as unknown as [URL, RequestInit])[1].headers,
    );
    expect(secondHeaders.get('authorization')).toBe('Bearer assert-new');
  });

  it('401 刷新断言后重试请求失败返回 502 而非损坏的 401', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    resolveMock
      .mockResolvedValueOnce('assert-old')
      .mockResolvedValueOnce('assert-new');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockRejectedValueOnce(new Error('network down'));
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
      { headers: { cookie: `bff_idp_session=${IDP_SESSION}` } },
    );

    expect(res.status).toBe(502);
    expect(await res.text()).toContain('插件后端不可达');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('service 缺省及其他插件保持原透传行为', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/other-plugin/proxy/api/v1/x',
      {
        headers: {
          cookie: `bff_idp_session=${IDP_SESSION}`,
          authorization: 'Bearer legacy',
        },
      },
    );

    expect(res.status).toBe(200);
    const headers = new Headers(
      (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers,
    );
    expect(headers.get('cookie')).toBe(`bff_idp_session=${IDP_SESSION}`);
    expect(headers.get('authorization')).toBe('Bearer legacy');
    expect(resolveMock).not.toHaveBeenCalled();
  });

  it('支持通过 BFF_UID_ASSERTION_AUD_AIDEVOPS 覆盖 audience', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    process.env.BFF_UID_ASSERTION_AUD_AIDEVOPS = 'ia-ai-devops';
    resolveMock.mockResolvedValue('assert-aud');
    const fetchMock = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    await pluginsRoutes.request('/plugins/ai-devops/proxy/api/v1/x', {
      headers: { cookie: `bff_idp_session=${IDP_SESSION}` },
    });

    expect(resolveMock).toHaveBeenCalledWith(IDP_SESSION, 'ia-ai-devops');
  });

  it('非法 AIDEVOPS_AUTH_MODE fail-closed 为 user 并告警', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'usr';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const res = await pluginsRoutes.request(
      '/plugins/ai-devops/proxy/dataset_modelview/api/',
    );

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
  });
});

describe('Path-2 aidevops 路由', () => {
  it('user 模式注入 Bearer 断言而不使用共享服务凭据', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    resolveMock.mockResolvedValue('assert-route');
    const fetchMock = vi.fn(async () =>
      jsonResponse({ status: 0, result: {} }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const app = new Hono();
    app.route('/', aidevopsRoutes);
    const res = await app.request('/api/bff/aidevops/dataset_modelview/api/', {
      headers: { cookie: `bff_idp_session=${IDP_SESSION}` },
    });

    expect(res.status).toBe(200);
    const init = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1];
    const headers = new Headers(init.headers);
    expect(headers.get('authorization')).toBe('Bearer assert-route');
    expect(headers.get('cookie')).toBeNull();
    expect(resolveMock).toHaveBeenCalledWith(IDP_SESSION, 'aidevops');
  });

  it('auto 模式已登录用户缺断言返回 401，不回落共享服务账号', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'auto';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const res = await app.request('/api/bff/aidevops/dataset_modelview/api/', {
      headers: { cookie: 'imt_token=user-session' },
    });

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('auto 模式 Authorization-only 无 cookie 返回 401，不用共享服务账号', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'auto';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const res = await app.request('/api/bff/aidevops/dataset_modelview/api/', {
      headers: { authorization: 'Bearer user-jwt' },
    });

    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('auto 模式服务级调用无用户会话时回落旧通道并告警', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'auto';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const target = String(input);
      if (target.endsWith('/login/')) {
        return new Response('', {
          status: 302,
          headers: { 'set-cookie': 'session=svc-session; Path=/' },
        });
      }
      return jsonResponse({ status: 0, result: {} });
    });
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const res = await app.request('/api/bff/aidevops/dataset_modelview/api/');

    expect(res.status).toBe(200);
    expect(warn).toHaveBeenCalled();
    const upstreamInit = (
      fetchMock.mock.calls.find(
        (call) => !String(call[0]).endsWith('/login/'),
      ) as unknown as [URL, RequestInit]
    )[1];
    expect(new Headers(upstreamInit.headers).get('cookie')).toBe(
      'session=svc-session',
    );
  });

  it('user 模式无会话返回 401 AIDEVOPS_AUTH_REQUIRED', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const res = await app.request('/api/bff/aidevops/dataset_modelview/api/');

    expect(res.status).toBe(401);
    const body = (await res.json()) as { code?: string };
    expect(body.code).toBe('AIDEVOPS_AUTH_REQUIRED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('上游 401 时失效断言缓存并重试一次新断言', async () => {
    process.env.AIDEVOPS_AUTH_MODE = 'user';
    resolveMock
      .mockResolvedValueOnce('assert-old')
      .mockResolvedValueOnce('assert-new');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ message: 'expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ status: 0, result: { ok: true } }));
    vi.stubGlobal('fetch', fetchMock);
    const app = new Hono();
    app.route('/', aidevopsRoutes);

    const res = await app.request('/api/bff/aidevops/dataset_modelview/api/5', {
      headers: { cookie: `bff_idp_session=${IDP_SESSION}` },
    });

    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(invalidateMock).toHaveBeenCalledWith(
      IDP_SESSION,
      'aidevops',
      'assert-old',
    );
    const secondInit = (
      fetchMock.mock.calls[1] as unknown as [URL, RequestInit]
    )[1];
    expect(new Headers(secondInit.headers).get('authorization')).toBe(
      'Bearer assert-new',
    );
  });
});
