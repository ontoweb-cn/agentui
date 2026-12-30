/**
 * 4.4.27 会话撤销一致性：登出后 BFF 立即清理 imt 会话校验/成员缓存，
 * 同 token 再访问受保护路由立即 401（不等 60s 正向缓存过期）。
 */
import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authSessionMiddleware } from '../middleware/auth-session';
import {
  clearImtSessionCache,
  requireValidImtSession,
} from '../middleware/imt-session-guard';
import {
  memberIdCache,
  resetMemberIdCacheForTesting,
} from '../services/member-id-cache';
import { resolveMemberInfo } from '../services/member-id-resolver';
import { AUTH_COOKIE_NAME } from '../types/auth';
import { authRoutes } from './auth';

function buildApp() {
  const tenant = {
    id: '0',
    name: 'Default',
    intellectBackendId: 'ent-1',
    createdAt: '',
    updatedAt: '',
  };
  const ent = {
    id: 'ent-1',
    name: 'Ent',
    type: 'intellect-enterprise',
    endpoint: 'https://gw.example',
    capabilities: {},
    adminToken: 'k',
  };
  const backendStore = {
    getBackend: vi.fn((id: string) => (id === '0' ? tenant : undefined)),
    listBackends: vi.fn(() => [tenant]),
    getIntellectTeamId: vi.fn(),
    getIntellectProjectId: vi.fn(),
  };
  const harnessStore = {
    get: vi.fn((id: string) => (id === 'ent-1' ? ent : undefined)),
    list: vi.fn(() => [ent]),
    listConfigs: vi.fn(() => [ent]),
  };
  const app = new Hono<{ Variables: Record<string, unknown> }>();
  app.use('*', async (c, next) => {
    c.set('backendStore', backendStore as never);
    c.set('harnessStore', harnessStore as never);
    await next();
  });
  app.use('/capabilities/*', requireValidImtSession);
  app.use('/auth/logout', authSessionMiddleware);
  app.route('/', authRoutes);
  app.get('/capabilities/test', (c) => c.json({ ok: true }));
  return app;
}

describe('4.4.27 登出后 proxy 会话立即失效', () => {
  let loggedOut: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
    loggedOut = false;
    vi.stubEnv('BFF_ENABLE_IMT_CANVAS_AGENTS', 'true');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const u = String(url);
        if (u.includes('/api/members/logout')) {
          loggedOut = true;
          return new Response(null, { status: 204 });
        }
        if (u.includes('/api/members/me')) {
          if (loggedOut) return new Response('{}', { status: 401 });
          return new Response(JSON.stringify({ id: 'mem_1', role: 'admin' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response('{}', { status: 200 });
      }),
    );
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearImtSessionCache();
    resetMemberIdCacheForTesting();
  });

  it('登出前 proxy 200（缓存有效）；登出后同 token 立即 401', async () => {
    const app = buildApp();
    const cookie = { Cookie: `${AUTH_COOKIE_NAME}=imt_revoked_test` };

    // 1. 登出前：受保护路由 200（写入 60s 正向缓存）
    const before = await app.request('/capabilities/test', { headers: cookie });
    expect(before.status).toBe(200);

    // 2. 模拟 proxy 路径的成员解析缓存写入（memberIdCache）
    const info = await resolveMemberInfo(
      '0',
      'imt_revoked_test',
      'https://gw.example',
    );
    expect(info?.memberId).toBe('mem_1');
    expect(memberIdCache.get('0', 'imt_revoked_test')).toBeDefined();

    // 3. 登出（企业模式）
    const logout = await app.request('/auth/logout', {
      method: 'POST',
      headers: cookie,
    });
    expect(logout.status).toBe(200);
    expect(loggedOut).toBe(true);
    // 登出路由已清两类缓存
    expect(memberIdCache.get('0', 'imt_revoked_test')).toBeUndefined();

    // 4. 立即用同一 token 访问受保护路由 → 401（不命中旧的正向缓存）
    const after = await app.request('/capabilities/test', { headers: cookie });
    expect(after.status).toBe(401);
  });
});
