// uid 断言代理路由单元测试。
// 覆盖:路径映射、成功代理(断言可验签 / X-Request-Id / Cookie 不转发)、
// 客户端伪造 X-UID-* 被剥离、缺失/无效会话 → 401 + auth.reject 审计、
// 未启用 → 503、租户/超时/重定向/请求体上限。

import { Hono } from 'hono';
import { createPrivateKey, generateKeyPairSync, verify } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authMiddleware } from '../middleware/auth';
import { authSessionMiddleware } from '../middleware/auth-session';
import { idpSessionKey, putIdpTokens } from '../services/idp-token-store';
import type {
  UidAssertionClaims,
  UidAssertionConfig,
  UidConfigResult,
} from '../services/uid-assertion';
import { IDP_SESSION_COOKIE } from '../services/uid-assertion-exchange';
import type { UidAuditSink, UidAuthRejectEvent } from '../services/uid-audit';
import { AUTH_COOKIE_NAME } from '../types/auth';
import type { BackendStore, HarnessStore } from '../types/stores';
import { createUidRoutes, limitBodyStream } from './uid';

interface TestVariables {
  backendStore: BackendStore;
  harnessStore: HarnessStore;
}

const keyPair = generateKeyPairSync('ed25519', {
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const config: UidAssertionConfig = {
  baseUrl: 'http://uid.test',
  iss: 'agentui-bff',
  aud: 'intellect-uid',
  org: 'wust',
  keys: [
    {
      kid: 'primary-kid',
      privateKey: createPrivateKey(keyPair.privateKey),
    },
  ],
};

interface FetchCall {
  url: string;
  init?: RequestInit;
}

function createFetchMock(
  body: unknown = { ok: true },
  status = 200,
): { calls: FetchCall[]; fetchImpl: typeof fetch } {
  const calls: FetchCall[] = [];
  const fetchImpl = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    calls.push({ url, init });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  return { calls, fetchImpl: fetchImpl as typeof fetch };
}

interface CreateAppOptions {
  configResult?: UidConfigResult;
  resolveMemberId?: () => Promise<string | undefined>;
  resolveIdpClaims?: () => { subject?: string; loginName?: string } | undefined;
  auditSink?: UidAuditSink;
  fetchImpl?: typeof fetch;
  requestIdFactory?: () => string;
  /** 模拟 index.ts:在 uid 路由之后挂载通用 /api/* authMiddleware */
  legacyAuthAfterRoutes?: boolean;
}

function createApp(
  options: CreateAppOptions = {},
): Hono<{ Variables: TestVariables }> {
  const app = new Hono<{ Variables: TestVariables }>();
  app.use('*', authSessionMiddleware);
  app.route(
    '/',
    createUidRoutes({
      configLoader: () => options.configResult ?? { ok: true, config },
      resolveMemberId: options.resolveMemberId ?? (async () => 'member-42'),
      ...(options.resolveIdpClaims
        ? { resolveIdpClaims: options.resolveIdpClaims }
        : {}),
      auditSink: options.auditSink,
      fetchImpl: options.fetchImpl,
      requestIdFactory: options.requestIdFactory,
    }),
  );
  if (options.legacyAuthAfterRoutes) {
    app.use('/api/*', authMiddleware);
  }
  return app;
}

function decodePart<T>(part: string): T {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;
}

function verifyAssertion(assertion: string): boolean {
  const [header, payload, signature] = assertion.split('.');
  return verify(
    null,
    Buffer.from(`${header}.${payload}`, 'utf8'),
    keyPair.publicKey,
    Buffer.from(signature, 'base64url'),
  );
}

describe('uid 断言代理路由', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('成功代理:路径映射正确,断言可验签,客户端 Cookie/Authorization 不转发', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({ fetchImpl });

    const res = await app.request('/api/bff/uid/api/me?x=1', {
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token`,
        Authorization: 'Bearer client-token',
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Request-Id': 'req-client-1',
        'X-UID-Assertion': 'forged-assertion',
        'X-UID-User': 'attacker',
        'If-Match': '"v1"',
      },
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://uid.test/api/me?x=1');

    const headers = new Headers(calls[0].init?.headers);
    // 客户端伪造的断言/额外 X-UID-* 全部被剥离
    expect(headers.get('X-UID-Assertion')).not.toBe('forged-assertion');
    expect(headers.get('X-UID-User')).toBeNull();
    // 浏览器 Cookie / Authorization 不转发
    expect(headers.get('Cookie')).toBeNull();
    expect(headers.get('Authorization')).toBeNull();
    // 白名单头保留
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Accept')).toBe('application/json');
    // 合法 X-Request-Id 保留
    expect(headers.get('X-Request-Id')).toBe('req-client-1');
    // If-Match 透传（并发控制依赖它触发后端 409）
    expect(headers.get('If-Match')).toBe('"v1"');

    // 注入的断言结构/claims 正确且可验签
    const assertion = headers.get('X-UID-Assertion') ?? '';
    const [header, payload, signature] = assertion.split('.');
    expect(decodePart(header)).toEqual({ alg: 'EdDSA', kid: 'primary-kid' });
    expect(verifyAssertion(assertion)).toBe(true);
    const claims = decodePart<UidAssertionClaims>(payload);
    expect(claims.sub).toBe('intellect:member-42');
    expect(claims.iss).toBe('agentui-bff');
    expect(claims.aud).toBe('intellect-uid');
    expect(claims.org).toBe('wust');
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(60);
    expect(signature).not.toBe('');
  });

  it('断言携带 IdP 线索(idp_sub/idp_login)供 uid 自动绑定成员键', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({
      fetchImpl,
      resolveIdpClaims: () => ({ subject: 'idp-uuid-1', loginName: 'simon' }),
    });

    const res = await app.request('/api/bff/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    const headers = new Headers(calls[0].init?.headers);
    const claims = decodePart<UidAssertionClaims>(
      headers.get('X-UID-Assertion')!.split('.')[1],
    );
    expect(claims.sub).toBe('intellect:member-42');
    expect(claims.idp_sub).toBe('idp-uuid-1');
    expect(claims.idp_login).toBe('simon');
  });

  it('无 IdP 线索时不写入空 claims 字段', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({ fetchImpl });

    const res = await app.request('/api/bff/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(200);
    const headers = new Headers(calls[0].init?.headers);
    const claims = decodePart<UidAssertionClaims>(
      headers.get('X-UID-Assertion')!.split('.')[1],
    );
    expect(claims).not.toHaveProperty('idp_sub');
    expect(claims).not.toHaveProperty('idp_login');
  });

  it('默认线索解析：从 IdP 会话存储读取 idpUserId(UUID) 写入 idp_sub', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'uid-idp-'));
    process.env.BFF_IDP_TOKEN_STORE_FILE = join(dir, 'map.json');
    try {
      const sessionKey = idpSessionKey('0', '202513704167');
      putIdpTokens(sessionKey, {
        accessToken: 'access-1',
        expiresAt: Date.now() + 900_000,
        issuer: 'https://ai.example/auth',
        subject: '202513704167',
        idpUserId: '68bcbe61-cdff-4699-92d3-6e5783a6737d',
        loginName: '202513704167',
        updatedAt: new Date().toISOString(),
      });

      const { calls, fetchImpl } = createFetchMock();
      const app = createApp({ fetchImpl });

      const res = await app.request('/api/bff/uid/api/me', {
        headers: {
          Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token; ${IDP_SESSION_COOKIE}=${sessionKey}`,
        },
      });

      expect(res.status).toBe(200);
      const headers = new Headers(calls[0].init?.headers);
      const claims = decodePart<UidAssertionClaims>(
        headers.get('X-UID-Assertion')!.split('.')[1],
      );
      expect(claims.idp_sub).toBe('68bcbe61-cdff-4699-92d3-6e5783a6737d');
      expect(claims.idp_login).toBe('202513704167');
    } finally {
      delete process.env.BFF_IDP_TOKEN_STORE_FILE;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('非法 If-Match（弱标签/控制字符）→ 400 且不转发', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({ fetchImpl });

    const res = await app.request('/api/bff/uid/api/units/1', {
      method: 'PUT',
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token`,
        'If-Match': 'W/"v1"',
      },
    });

    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      code: 400,
      error: 'INVALID_IF_MATCH',
    });
    expect(calls).toHaveLength(0);
  });

  it('无客户端 X-Request-Id → 生成并注入', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({
      fetchImpl,
      requestIdFactory: () => 'bff-generated-id',
    });

    const res = await app.request('/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(200);
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get('X-Request-Id')).toBe('bff-generated-id');
  });

  it('客户端 X-Request-Id 非法(含空格)→ 重新生成', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({
      fetchImpl,
      requestIdFactory: () => 'bff-generated-id',
    });

    const res = await app.request('/uid/api/me', {
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token`,
        'X-Request-Id': 'not valid id',
      },
    });

    expect(res.status).toBe(200);
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get('X-Request-Id')).toBe('bff-generated-id');
  });

  it('PATCH 方法放行并转发请求体（应用编辑/自动建链设置）', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({ fetchImpl });

    const res = await app.request('/api/bff/uid/api/apps/ai-devops', {
      method: 'PATCH',
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ auto_link_projects: true }),
    });

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('http://uid.test/api/apps/ai-devops');
    expect(calls[0].init?.method).toBe('PATCH');
    expect(calls[0].init?.body).toBeTruthy();
    const headers = new Headers(calls[0].init?.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-UID-Assertion')).toBeTruthy();
  });

  it('不在白名单的 OPTIONS 方法 → 405 且不转发', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({ fetchImpl });

    const res = await app.request('/api/bff/uid/api/apps/ai-devops', {
      method: 'OPTIONS',
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(405);
    await expect(res.json()).resolves.toMatchObject({
      code: 405,
      error: 'METHOD_NOT_ALLOWED',
    });
    expect(calls).toHaveLength(0);
  });

  it('无 session → 401 + auth.reject(missing_session)', async () => {
    const auditEvents: UidAuthRejectEvent[] = [];
    const app = createApp({
      auditSink: (event) => auditEvents.push(event),
      requestIdFactory: () => 'req-missing-session',
    });

    const res = await app.request('/uid/api/me');

    expect(res.status).toBe(401);
    const body = (await res.json()) as {
      code: number;
      error: string;
      reason: string;
    };
    expect(body.code).toBe(401);
    expect(body.error).toBe('UID_AUTH_REJECTED');
    expect(body.reason).toBe('missing_session');
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]).toMatchObject({
      event: 'auth.reject',
      requestId: 'req-missing-session',
      method: 'GET',
      path: '/uid/api/me',
      reason: 'missing_session',
    });
  });

  it('token 无效(memberId 解析失败)→ 401 + auth.reject(invalid_session)', async () => {
    const auditEvents: UidAuthRejectEvent[] = [];
    const app = createApp({
      resolveMemberId: async () => undefined,
      auditSink: (event) => auditEvents.push(event),
      requestIdFactory: () => 'req-invalid-session',
    });

    const res = await app.request('/api/bff/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_invalid_token` },
    });

    expect(res.status).toBe(401);
    const body = (await res.json()) as { reason: string };
    expect(body.reason).toBe('invalid_session');
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0]).toMatchObject({
      event: 'auth.reject',
      requestId: 'req-invalid-session',
      reason: 'invalid_session',
    });
  });

  it('memberId 为空 → 403 + auth.reject(missing_member_id)', async () => {
    const auditEvents: UidAuthRejectEvent[] = [];
    const app = createApp({
      resolveMemberId: async () => '   ',
      auditSink: (event) => auditEvents.push(event),
      requestIdFactory: () => 'req-missing-member',
    });

    const res = await app.request('/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(403);
    const body = (await res.json()) as { reason: string };
    expect(body.reason).toBe('missing_member_id');
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].reason).toBe('missing_member_id');
  });

  it('注册顺序:通用 /api/* authMiddleware 不抢先拦截 uid 路由(401 且写审计)', async () => {
    const auditEvents: UidAuthRejectEvent[] = [];
    const app = createApp({
      legacyAuthAfterRoutes: true,
      auditSink: (event) => auditEvents.push(event),
      requestIdFactory: () => 'req-order',
    });

    const res = await app.request('/api/bff/uid/api/me');

    expect(res.status).toBe(401);
    // 通用 authMiddleware 不会写 auth.reject；有审计说明请求确实进了 uid 路由。
    expect(auditEvents).toHaveLength(1);
  });

  it('未启用(UID_AUTH_MODE!=gateway)→ 503,不触发上游/审计', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const auditSink = vi.fn<UidAuditSink>();
    const app = createApp({
      configResult: {
        ok: false,
        statusCode: 503,
        error: 'UID_PROXY_DISABLED',
        message: 'UID_AUTH_MODE is not gateway',
      },
      fetchImpl,
      auditSink,
    });

    const res = await app.request('/api/bff/uid/api/me');

    expect(res.status).toBe(503);
    const body = (await res.json()) as { code: number; error: string };
    expect(body.code).toBe(503);
    expect(body.error).toBe('UID_PROXY_DISABLED');
    expect(calls).toHaveLength(0);
    expect(auditSink).not.toHaveBeenCalled();
  });

  it('未映射租户 → 403 + auth.reject(tenant_not_allowed),不转发', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const auditEvents: UidAuthRejectEvent[] = [];
    const app = createApp({
      configResult: {
        ok: true,
        config: { ...config, tenantOrgMap: { t1: 'org1' } },
      },
      fetchImpl,
      auditSink: (event) => auditEvents.push(event),
      requestIdFactory: () => 'req-tenant',
    });

    const res = await app.request('/uid/api/me', {
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token`,
        'X-Backend-Id': 't2',
      },
    });

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toMatchObject({
      reason: 'tenant_not_allowed',
    });
    expect(calls).toHaveLength(0);
    expect(auditEvents[0]?.reason).toBe('tenant_not_allowed');
  });

  it('已映射租户 → 断言 org 使用映射组织', async () => {
    const { calls, fetchImpl } = createFetchMock();
    const app = createApp({
      configResult: {
        ok: true,
        config: { ...config, tenantOrgMap: { t1: 'org1' } },
      },
      fetchImpl,
    });

    const res = await app.request('/uid/api/me', {
      headers: {
        Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token`,
        'X-Backend-Id': 't1',
      },
    });

    expect(res.status).toBe(200);
    const headers = new Headers(calls[0].init?.headers);
    const assertion = headers.get('X-UID-Assertion') ?? '';
    const claims = decodePart<UidAssertionClaims>(assertion.split('.')[1]);
    expect(claims.org).toBe('org1');
  });

  it('上游超时 → 504 UID_UPSTREAM_TIMEOUT', async () => {
    const fetchImpl = ((_input: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation timed out', 'TimeoutError'));
        });
      })) as typeof fetch;
    const app = createApp({
      configResult: { ok: true, config: { ...config, timeoutMs: 10 } },
      fetchImpl,
    });

    const res = await app.request('/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(504);
    await expect(res.json()).resolves.toMatchObject({
      error: 'UID_UPSTREAM_TIMEOUT',
    });
  });

  it('上游 3xx → 502 UID_UPSTREAM_REDIRECT,不跟随', async () => {
    const fetchImpl = (async () =>
      new Response(null, {
        status: 302,
        headers: { Location: 'https://example.invalid/redirect' },
      })) as typeof fetch;
    const app = createApp({ fetchImpl });

    const res = await app.request('/uid/api/me', {
      headers: { Cookie: `${AUTH_COOKIE_NAME}=imt_valid_token` },
    });

    expect(res.status).toBe(502);
    await expect(res.json()).resolves.toMatchObject({
      error: 'UID_UPSTREAM_REDIRECT',
    });
  });

  it('请求体流超过上限 → 中断(UidBodyTooLargeError)', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(3));
        controller.enqueue(new Uint8Array(3));
        controller.close();
      },
    });
    const reader = limitBodyStream(stream, 4).getReader();

    await expect(reader.read()).resolves.toMatchObject({ done: false });
    const error = await reader.read().then(
      () => null,
      (err: unknown) => err,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('UidBodyTooLargeError');
  });
});
