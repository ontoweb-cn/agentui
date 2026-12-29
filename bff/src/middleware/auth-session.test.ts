import { describe, it, expect, vi, beforeEach } from 'vitest';
import { authSessionMiddleware, AUTH_SESSION_KEY } from './auth-session';
import type { AuthSession } from '../types/auth';
import { AUTH_COOKIE_NAME } from '../types/auth';

interface MockContext {
  req: {
    header: (name: string) => string | undefined;
  };
  set: (key: string, value: unknown) => void;
  get: (key: string) => unknown;
  json: (body: unknown, status?: number) => { body: unknown; status: number };
  storedSession?: AuthSession;
  // Hono getCookie 读取的字段
  _cookie?: string;
}

function createMockContext(
  headers: Record<string, string>,
  cookieValue: string | undefined,
  backendStore?: unknown,
  harnessStore?: unknown,
): MockContext {
  const normalized: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    normalized[k.toLowerCase()] = v;
  }
  const ctx: MockContext = {
    req: {
      header: (name: string) => normalized[name.toLowerCase()],
    },
    set: (key, value) => {
      if (key === AUTH_SESSION_KEY) {
        ctx.storedSession = value as AuthSession;
      }
    },
    get: (key: string) =>
      key === 'backendStore' ? backendStore : key === 'harnessStore' ? harnessStore : undefined,
    json: (body, status) => ({ body, status: status ?? 200 }),
    _cookie: cookieValue,
  };
  // 模拟 Hono getCookie(c, name) 读取 c.req 上的 cookie
  // auth-session.ts 用 getCookie(c, AUTH_COOKIE_NAME)
  // 我们在 mock 中通过覆盖 req.header 的方式不适用,改用注入 __cookieHeader
  if (cookieValue !== undefined) {
    normalized.cookie = `${AUTH_COOKIE_NAME}=${cookieValue}`;
  }
  return ctx;
}

// 覆盖 hono/cookie 的 getCookie mock
vi.mock('hono/cookie', () => ({
  getCookie: (c: MockContext, name: string) => {
    if (name !== AUTH_COOKIE_NAME) return undefined;
    // 从 mock context 的 _cookie 字段读取(模拟 cookie 提取)
    return c._cookie;
  },
}));

describe('authSessionMiddleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('有 cookie imt_token 时提取 token 并注入 AuthSession', async () => {
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-enterprise' },
      'imt_abc123',
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(ctx.storedSession).toBeDefined();
    expect(ctx.storedSession?.token).toBe('imt_abc123');
    expect(ctx.storedSession?.backendId).toBe('tenant-enterprise');
    expect(ctx.storedSession?.authMode).toBe('intellect-community'); // 默认
  });

  it('有 cookie + 租户主后端为企业版时注入 authMode=intellect-enterprise(由后端类型推导)', async () => {
    const enterpriseBackend = { id: 'intellect-enterprise-default', type: 'intellect-enterprise' };
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-enterprise' },
      'imt_xyz789',
      {
        getBackend: (id: string) =>
          id === 'tenant-enterprise' ? { id, intellectBackendId: enterpriseBackend.id } : undefined,
      },
      {
        get: (id: string) => (id === enterpriseBackend.id ? enterpriseBackend : undefined),
        list: () => [enterpriseBackend],
      },
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(ctx.storedSession?.authMode).toBe('intellect-enterprise');
    expect(ctx.storedSession?.token).toBe('imt_xyz789');
  });

  it('认证模式只跟主后端类型走:主后端非企业版时,租户记录残留 authMode=intellect-enterprise 也判为社区版(2026-12-26 回归)', async () => {
    const ragBackend = { id: 'intellect-rag-default', type: 'intellect-rag' };
    // 旧 bff-tenants.json 里可能残留单独存储的 authMode 副本;推导后它不再有话语权
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-rag' },
      'imt_xyz789',
      {
        getBackend: (id: string) =>
          id === 'tenant-rag'
            ? { id, intellectBackendId: ragBackend.id, authMode: 'intellect-enterprise' }
            : undefined,
      },
      {
        get: (id: string) => (id === ragBackend.id ? ragBackend : undefined),
        list: () => [ragBackend],
      },
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(ctx.storedSession?.authMode).toBe('intellect-community');
  });

  it('无 cookie 时不阻塞,不注入 AuthSession', async () => {
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-enterprise' },
      undefined,
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(ctx.storedSession).toBeUndefined();
  });

  it('cookie 值为空字符串时忽略,等同于无 cookie', async () => {
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-enterprise' },
      '',
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(ctx.storedSession).toBeUndefined();
  });

  it('有 cookie 但无 X-Backend-Id 时用缺省 "0" 兜底,仍注入 session(不阻塞)', async () => {
    // 公开端点策略:无 X-Backend-Id 时用 '0' 兜底,只要有 cookie 就注入 session
    const ctx = createMockContext({}, 'imt_abc123');
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(next).toHaveBeenCalledTimes(1);
    // 有 cookie 就注入 session(tenantId='0',authMode 默认 intellect-community)
    expect(ctx.storedSession).toBeDefined();
    expect(ctx.storedSession?.token).toBe('imt_abc123');
    expect(ctx.storedSession?.backendId).toBe('0');
    expect(ctx.storedSession?.authMode).toBe('intellect-community');
  });

  it('无 backendStore 时不报错,authMode 默认 intellect-community', async () => {
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-001' },
      'imt_token1',
      undefined,
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(ctx.storedSession?.authMode).toBe('intellect-community');
    expect(ctx.storedSession?.token).toBe('imt_token1');
  });

  it('backendStore 无对应 tenant 时 authMode 默认 intellect-community(向后兼容)', async () => {
    const ctx = createMockContext(
      { 'X-Backend-Id': 'unknown-tenant' },
      'imt_token2',
      { getBackend: () => undefined },
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(ctx.storedSession?.authMode).toBe('intellect-community');
  });

  it('BffTenant.authMode 未设置时默认 intellect-community(向后兼容旧配置)', async () => {
    const ctx = createMockContext(
      { 'X-Backend-Id': 'tenant-001' },
      'imt_token3',
      {
        getBackend: (id: string) =>
          id === 'tenant-001' ? { id, /* 无 authMode 字段 */ } : undefined,
      },
    );
    const next = vi.fn().mockResolvedValue(undefined);

    await authSessionMiddleware(ctx as never, next);

    expect(ctx.storedSession?.authMode).toBe('intellect-community');
  });
});
