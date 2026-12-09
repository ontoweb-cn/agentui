import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Hono } from 'hono';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveMemberInfoFromContext } = vi.hoisted(() => ({
  resolveMemberInfoFromContext: vi.fn(),
}));

vi.mock('../services/member-id-resolver', () => ({
  resolveMemberInfoFromContext,
}));

import {
  createSystemServicesRoutes,
  type SystemServiceHealth,
} from './system-services';
import {
  JSONFileSystemServicesStore,
  SYSTEM_SERVICE_IDS,
} from '../services/system-services-store';
import { __resetUiSecretsForTest } from '../services/system-services-resolve';
import type { AuthSession } from '../types/auth';
import type { AuthMode } from '../types/tenant';
import type {
  SystemServiceAuditEvent,
  SystemServiceAuditSink,
} from '../services/system-services-audit';
import type { ITokenVault } from '../services/token-vault';
import type { GateProbeResult } from './system-services';

interface BuildOptions {
  store: JSONFileSystemServicesStore;
  role?: { memberId: string; role: string; teamAdmin?: boolean } | undefined;
  authMode?: AuthMode;
  probe?: () => Promise<SystemServiceHealth>;
  auditSink?: SystemServiceAuditSink;
  gateProbe?: (serviceId: string, apiKey: string) => Promise<GateProbeResult>;
  tokenVault?: ITokenVault;
  rateLimit?: { max: number; windowMs: number };
}

function buildApp({
  store,
  role,
  authMode,
  probe,
  auditSink,
  gateProbe,
  tokenVault,
  rateLimit,
}: BuildOptions) {
  resolveMemberInfoFromContext.mockResolvedValue(role);
  const app = new Hono<{
    Variables: { authSession: AuthSession; tokenVault: ITokenVault };
  }>();
  app.use('*', async (c, next) => {
    c.set('authSession', {
      token: 'imt-test',
      backendId: 'tenant-1',
      authMode: authMode ?? 'intellect-enterprise',
    });
    if (tokenVault) {
      c.set('tokenVault', tokenVault);
    }
    await next();
  });
  app.route(
    '/',
    createSystemServicesRoutes({
      store,
      probe,
      auditSink,
      ...(gateProbe ? { gateProbe: (s, key) => gateProbe(s.id, key) } : {}),
      ...(tokenVault ? { tokenVault } : {}),
      ...(rateLimit ? { rateLimit } : {}),
      now: () => Date.now(),
      healthCacheTtlMs: 0,
    }),
  );
  return app;
}

describe('system services routes', () => {
  let dir: string;
  let store: JSONFileSystemServicesStore;

  beforeEach(() => {
    resolveMemberInfoFromContext.mockReset();
    dir = mkdtempSync(join(tmpdir(), 'system-services-'));
    store = new JSONFileSystemServicesStore(join(dir, 'system-services.json'));
    store.load();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it('lists all services with defaults and read/write capability', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const response = await app.request('/system-services');
    const body = (await response.json()) as {
      data: {
        canWrite: boolean;
        services: Array<{
          id: string;
          enabled: boolean;
          authMode: string;
          timeoutMs: number;
          baseUrl: string;
          secretConfigured: boolean;
          health: { status: string };
        }>;
      };
    };

    expect(response.status).toBe(200);
    expect(body.data.canWrite).toBe(true);
    expect(body.data.services.map((s) => s.id)).toEqual([
      ...SYSTEM_SERVICE_IDS,
    ]);
    for (const service of body.data.services) {
      expect(service.enabled).toBe(false);
      expect(service.baseUrl).toBe('');
      expect(service.authMode).toBe('uid_assertion');
      expect(service.timeoutMs).toBe(30000);
      expect(service.secretConfigured).toBe(false);
      expect(service.health.status).toBe('unknown');
    }
  });

  it('marks ordinary members as read-only and rejects their writes', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'viewer-1', role: 'viewer' },
    });

    const list = await app.request('/system-services');
    const listBody = (await list.json()) as { data: { canWrite: boolean } };
    expect(listBody.data.canWrite).toBe(false);

    const update = await app.request('/system-services/team', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  baseUrl: 'https://team.example'  }),
    });
    expect(update.status).toBe(403);
  });

  it('allows team-level owner/admin to write when global role is member', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'team-admin-1', role: 'member', teamAdmin: true },
    });

    const list = await app.request('/system-services');
    const listBody = (await list.json()) as { data: { canWrite: boolean } };
    expect(listBody.data.canWrite).toBe(true);
  });

  it('unlocks writes locally when BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1 (non-production)', async () => {
    vi.stubEnv('BFF_SYSTEM_SERVICES_LOCAL_ADMIN', '1');
    vi.stubEnv('BFF_PUBLIC_ORIGIN', 'http://localhost:9391');
    const app = buildApp({
      store,
      role: { memberId: 'member-1', role: 'member' },
    });

    const list = await app.request('/system-services');
    const listBody = (await list.json()) as { data: { canWrite: boolean } };
    expect(listBody.data.canWrite).toBe(true);
  });

  it('ignores local admin override in production even with local origin', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('BFF_SYSTEM_SERVICES_LOCAL_ADMIN', '1');
    vi.stubEnv('BFF_PUBLIC_ORIGIN', 'http://localhost:9391');
    const app = buildApp({
      store,
      role: { memberId: 'member-1', role: 'member' },
    });

    const list = await app.request('/system-services');
    const listBody = (await list.json()) as { data: { canWrite: boolean } };
    expect(listBody.data.canWrite).toBe(false);
  });

  it('ignores local admin override for non-local origin', async () => {
    vi.stubEnv('BFF_SYSTEM_SERVICES_LOCAL_ADMIN', '1');
    vi.stubEnv('BFF_PUBLIC_ORIGIN', 'https://ai.wust.edu.cn');
    const app = buildApp({
      store,
      role: { memberId: 'member-1', role: 'member' },
    });

    const list = await app.request('/system-services');
    const listBody = (await list.json()) as { data: { canWrite: boolean } };
    expect(listBody.data.canWrite).toBe(false);
  });

  it('rejects uid_assertion audiences outside the signer allowlist', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const response = await app.request('/system-services/aidevops', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  authMode: 'uid_assertion', audience: 'rogue-aud'  }),
    });

    expect(response.status).toBe(400);
  });

  it('emits an audit event on successful config update', async () => {
    const events: SystemServiceAuditEvent[] = [];
    const app = buildApp({
      store,
      role: { memberId: 'admin-9', role: 'admin' },
      auditSink: (event) => events.push(event),
    });

    const response = await app.request('/system-services/kb-app', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  audience: 'kb-app'  }),
    });

    expect(response.status).toBe(200);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      action: 'update',
      serviceId: 'kb-app',
      actorRole: 'admin',
      actorMemberId: 'admin-9',
      fields: ['audience'],
    });
  });

  it('accepts aidevops audience that signer whitelists by default', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const response = await app.request('/system-services/aidevops', {
      method: 'PUT',
      body: JSON.stringify({
        revision: 0,
        baseUrl: 'https://aidevops.example',
        authMode: 'uid_assertion',
        audience: 'aidevops',
      }),
    });

    expect(response.status).toBe(200);
  });

  it('refuses to enable a uid_assertion service with unsupported audience', async () => {
    await store.update('mem', {
      baseUrl: 'https://mem.example',
      authMode: 'uid_assertion',
      audience: 'unsupported-aud',
    });
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const enable = await app.request('/system-services/mem/enable', {
      method: 'POST',
    });

    expect(enable.status).toBe(400);
  });

  it('fails closed for enterprise sessions without resolved member identity', async () => {
    const app = buildApp({ store, role: undefined });
    const update = await app.request('/system-services/rag', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  baseUrl: 'https://rag.example'  }),
    });
    expect(update.status).toBe(403);
  });

  it('rejects invalid url, empty audience, out-of-range timeout and unknown id', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const badUrl = await app.request('/system-services/team', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  baseUrl: 'ftp://team.example'  }),
    });
    expect(badUrl.status).toBe(400);

    const emptyAudience = await app.request('/system-services/team', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  audience: '   '  }),
    });
    expect(emptyAudience.status).toBe(400);

    const badTimeout = await app.request('/system-services/team', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  timeoutMs: 999  }),
    });
    expect(badTimeout.status).toBe(400);

    const unknown = await app.request('/system-services/nope', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  audience: 'team'  }),
    });
    expect(unknown.status).toBe(404);
  });

  it('persists parameters without exposing secrets', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });
    process.env.TEAM_SERVICE_TOKEN = 'super-secret';

    const response = await app.request('/system-services/team', {
      method: 'PUT',
      body: JSON.stringify({
        revision: 0,
        baseUrl: 'https://team.example/',
        authMode: 'service_token',
        audience: 'team',
        timeoutMs: 5000,
        secretEnv: 'TEAM_SERVICE_TOKEN',
      }),
    });
    const body = (await response.json()) as {
      data: {
        service: {
          baseUrl: string;
          authMode: string;
          audience: string;
          timeoutMs: number;
          secretEnv: string;
          secretConfigured: boolean;
          updatedAt: string;
        };
      };
    };

    expect(response.status).toBe(200);
    expect(body.data.service.baseUrl).toBe('https://team.example');
    expect(body.data.service.authMode).toBe('service_token');
    expect(body.data.service.audience).toBe('team');
    expect(body.data.service.timeoutMs).toBe(5000);
    expect(body.data.service.secretEnv).toBe('TEAM_SERVICE_TOKEN');
    expect(body.data.service.secretConfigured).toBe(true);
    expect(body.data.service.updatedAt).not.toBe('');
    expect(JSON.stringify(body)).not.toContain('super-secret');

    delete process.env.TEAM_SERVICE_TOKEN;
  });

  it('enables only after baseUrl and audience are configured', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const rejected = await app.request('/system-services/team/enable', {
      method: 'POST',
    });
    expect(rejected.status).toBe(400);

    await store.update('team', {
      baseUrl: 'https://team.example',
      audience: 'team',
    });

    const enabled = await app.request('/system-services/team/enable', {
      method: 'POST',
    });
    const enabledBody = (await enabled.json()) as {
      data: { service: { enabled: boolean } };
    };
    expect(enabled.status).toBe(200);
    expect(enabledBody.data.service.enabled).toBe(true);

    const disabled = await app.request('/system-services/team/disable', {
      method: 'POST',
    });
    const disabledBody = (await disabled.json()) as {
      data: { service: { enabled: boolean } };
    };
    expect(disabled.status).toBe(200);
    expect(disabledBody.data.service.enabled).toBe(false);
  });

  it('reports probe failures without blocking the list', async () => {
    await store.update('rag', {
      baseUrl: 'https://rag.example',
      audience: 'rag',
    });
    await store.setEnabled('rag', true);

    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      probe: async () => {
        throw new Error('connect ECONNREFUSED');
      },
    });

    const response = await app.request('/system-services');
    const body = (await response.json()) as {
      data: { services: Array<{ id: string; health: SystemServiceHealth }> };
    };
    const rag = body.data.services.find((s) => s.id === 'rag');

    expect(response.status).toBe(200);
    expect(rag?.health.status).toBe('unhealthy');
    expect(rag?.health.message).toContain('ECONNREFUSED');
  });

  it('forces a health check for a single service', async () => {
    await store.update('aistack', {
      baseUrl: 'https://aistack.example',
      audience: 'aistack',
    });
    await store.setEnabled('aistack', true);

    const probe = vi.fn(async () => ({
      status: 'healthy' as const,
      checkedAt: '2026-12-06T00:00:00Z',
      latencyMs: 12,
      message: 'HTTP 200',
    }));
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      probe,
    });

    const response = await app.request('/system-services/aistack/check', {
      method: 'POST',
    });
    const body = (await response.json()) as {
      data: { health: SystemServiceHealth };
    };

    expect(response.status).toBe(200);
    expect(body.data.health.status).toBe('healthy');
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('keeps community sessions read-only unless the deployment admin token is provided', async () => {
    const app = buildApp({ store, authMode: 'intellect-community' });

    const list = await app.request('/system-services');
    const listBody = (await list.json()) as { data: { canWrite: boolean } };
    expect(listBody.data.canWrite).toBe(false);

    const rejected = await app.request('/system-services/team', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  baseUrl: 'https://team.example'  }),
    });
    expect(rejected.status).toBe(403);

    process.env.BFF_SYSTEM_SERVICES_ADMIN_TOKEN = 'community-admin';
    try {
      const allowed = await app.request('/system-services/team', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'X-System-Services-Admin-Token': 'community-admin',
        },
        body: JSON.stringify({ revision: 0, baseUrl: 'https://team.example' }),
      });
      expect(allowed.status).toBe(200);
    } finally {
      delete process.env.BFF_SYSTEM_SERVICES_ADMIN_TOKEN;
    }
  });

  it('refuses to blank a required field while the service is enabled', async () => {
    await store.update('mem', {
      baseUrl: 'https://mem.example',
      audience: 'mem',
    });
    await store.setEnabled('mem', true);
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    for (const patch of [{ baseUrl: '' }, { audience: '' }]) {
      const response = await app.request('/system-services/mem', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      expect(response.status).toBe(400);
    }
    expect(store.get('mem').baseUrl).toBe('https://mem.example');
  });

  it('rejects metadata endpoints even when private addresses are allowed', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });

    const response = await app.request('/system-services/aidevops', {
      method: 'PUT',
      body: JSON.stringify({ revision: 0,  baseUrl: 'http://169.254.169.254/latest/meta-data'  }),
    });

    expect(response.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// 配置中心 P1(评审 R1/R2/R3/R5/R6):探测门/乐观锁/vault/来源徽章/依赖明细
// ---------------------------------------------------------------------------

describe('system services config center (P1)', () => {
  let dir: string;
  let store: JSONFileSystemServicesStore;

  beforeEach(() => {
    resolveMemberInfoFromContext.mockReset();
    __resetUiSecretsForTest();
    dir = mkdtempSync(join(tmpdir(), 'system-services-p1-'));
    store = new JSONFileSystemServicesStore(join(dir, 'system-services.json'));
    store.load();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    __resetUiSecretsForTest();
    vi.unstubAllEnvs();
  });

  function mockVault() {
    const calls: Array<{ op: string; ref: string; token?: string }> = [];
    const vault: ITokenVault = {
      getCredentials: async (ref) =>
        calls.some((c) => c.op === 'set' && c.ref === ref)
          ? {
              kind: 'bearer-token',
              token: calls.filter((c) => c.ref === ref).at(-1)?.token ?? '',
            }
          : null,
      setCredentials: async (ref, credential) => {
        if (credential.kind === 'bearer-token') {
          calls.push({ op: 'set', ref, token: credential.token });
        }
      },
      deleteCredentials: async (ref) => {
        calls.push({ op: 'delete', ref });
      },
      listBackendIds: async () => [],
    };
    return { vault, calls };
  }

  it('returns valueSource to everyone and runtimeDeps to admins only (R3)', async () => {
    const adminApp = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });
    const adminBody = (await (
      await adminApp.request('/system-services')
    ).json()) as {
      data: {
        services: Array<{
          id: string;
          valueSource: Record<string, string>;
          runtimeDeps?: Array<{ key: string; configured: boolean }>;
        }>;
      };
    };
    const aistack = adminBody.data.services.find((s) => s.id === 'aistack');
    expect(aistack?.valueSource.AISTACK_BASE_URL).toBe('default');
    expect(aistack?.runtimeDeps?.length).toBeGreaterThan(0);
    expect(
      adminBody.data.services.find((s) => s.id === 'team')?.runtimeDeps,
    ).toEqual([]);

    const memberApp = buildApp({
      store,
      role: { memberId: 'viewer-1', role: 'viewer' },
    });
    const memberBody = (await (
      await memberApp.request('/system-services')
    ).json()) as {
      data: {
        services: Array<{
          id: string;
          runtimeDeps?: unknown;
          valueSource?: Record<string, string>;
        }>;
      };
    };
    const memberAistack = memberBody.data.services.find(
      (s) => s.id === 'aistack',
    );
    expect(memberAistack?.runtimeDeps).toBeUndefined();
    // 来源徽章全员可见
    expect(memberAistack?.valueSource?.AISTACK_BASE_URL).toBe('default');
  });

  it('rejects stale revision with 409 and bumps revision on success (R5)', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });
    const conflict = await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 5, baseUrl: 'https://team.example' }),
    });
    expect(conflict.status).toBe(409);

    const allowed = await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 0, baseUrl: 'https://team.example' }),
    });
    expect(allowed.status).toBe(200);
    const body = (await allowed.json()) as {
      data: { service: { revision: number } };
    };
    expect(body.data.service.revision).toBe(1);

    const replay = await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 0, baseUrl: 'https://team2.example' }),
    });
    expect(replay.status).toBe(409);
  });

  it('saves aistack secret after a passing gate probe; audit has no value (R1/D1)', async () => {
    const { vault, calls } = mockVault();
    const audits: SystemServiceAuditEvent[] = [];
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      gateProbe: async () => ({ ok: true, stage: null, message: 'HTTP 200' }),
      tokenVault: vault,
      auditSink: (e) => audits.push(e),
    });
    const response = await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        secretValue: 'e2e-test-key-1',
        runtimeParams: { enabled: 'true' },
      }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { service: { secretConfigured: boolean; secretRef?: string } };
    };
    expect(body.data.service.secretConfigured).toBe(true);
    expect(body.data.service.secretRef).toBe('system-service:aistack');
    expect(calls.some((c) => c.op === 'set' && c.ref === 'system-service:aistack')).toBe(true);
    const audit = audits.find((e) => e.action === 'update');
    expect(audit?.fields).toContain('secretRef');
    expect(JSON.stringify(audit)).not.toContain('e2e-test-key-1');
  });

  it('blocks unreachable upstream with 422 and persists only with force (R1/D9)', async () => {
    const { vault, calls } = mockVault();
    const audits: SystemServiceAuditEvent[] = [];
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      gateProbe: async () => ({
        ok: false,
        stage: 'reachability',
        message: '地址不可达:connection refused',
      }),
      tokenVault: vault,
      auditSink: (e) => audits.push(e),
    });
    const rejected = await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 0, secretValue: 'e2e-test-key-2' }),
    });
    expect(rejected.status).toBe(422);
    // 未保存:revision 未变,vault 已回滚
    expect(store.get('aistack').revision ?? 0).toBe(0);
    expect(
      calls.some((c) => c.op === 'delete' && c.ref === 'system-service:aistack'),
    ).toBe(true);

    const forced = await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        secretValue: 'e2e-test-key-2',
        force: true,
      }),
    });
    expect(forced.status).toBe(200);
    const audit = audits.find((e) => e.action === 'update' && e.unverified);
    expect(audit).toBeDefined();
  });

  it('rejects non-whitelisted runtimeParams keys with 400 (R2)', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });
    const response = await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        runtimeParams: { apiKey: 'sk-evil' },
      }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { message: string };
    expect(body.message).toContain('不允许的键');
  });

  it('clears the secret via empty secretValue', async () => {
    const { vault, calls } = mockVault();
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      gateProbe: async () => ({ ok: true, stage: null, message: 'HTTP 200' }),
      tokenVault: vault,
    });
    await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 0, secretValue: 'e2e-test-key-3' }),
    });
    // 清空 secretValue:探测会失败(baseUrl 未配置),需 force
    const cleared = await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 1, secretValue: '', force: true }),
    });
    expect(cleared.status).toBe(200);
    const body = (await cleared.json()) as {
      data: { service: { secretConfigured: boolean; secretRef?: string } };
    };
    expect(body.data.service.secretConfigured).toBe(false);
    expect(
      calls.some((c) => c.op === 'delete' && c.ref === 'system-service:aistack'),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// 代码评审 CR-1/CR-2 修复的锁定用例
// ---------------------------------------------------------------------------

describe('system services config center (review fixes)', () => {
  let dir: string;
  let store: JSONFileSystemServicesStore;

  beforeEach(() => {
    resolveMemberInfoFromContext.mockReset();
    __resetUiSecretsForTest();
    dir = mkdtempSync(join(tmpdir(), 'system-services-cr-'));
    store = new JSONFileSystemServicesStore(join(dir, 'system-services.json'));
    store.load();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    __resetUiSecretsForTest();
    vi.unstubAllEnvs();
  });

  it('CR-2: rejects secretValue for services without UI-secret support', async () => {
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
    });
    const response = await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 0, secretValue: 'sk-evil' }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { message: string };
    expect(body.message).toContain('仅 aistack');
  });

  it('CR-1: enable gate blocks failing aistack probe with 422; force enables with unverified audit', async () => {
    const audits: SystemServiceAuditEvent[] = [];
    await store.update('aistack', {
      baseUrl: 'https://aistack.example',
      audience: 'aistack',
    });
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      gateProbe: async () => ({
        ok: false,
        stage: 'authentication',
        message: '密钥被上游拒绝(HTTP 401)',
      }),
      auditSink: (e) => audits.push(e),
    });

    const blocked = await app.request('/system-services/aistack/enable', {
      method: 'POST',
    });
    expect(blocked.status).toBe(422);
    expect(store.get('aistack').enabled).toBe(false);

    const forced = await app.request('/system-services/aistack/enable', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force: true }),
    });
    expect(forced.status).toBe(200);
    expect(store.get('aistack').enabled).toBe(true);
    const audit = audits.find(
      (e) => e.action === 'enable' && !e.rejected,
    );
    expect(audit?.unverified).toBe(true);
    // 422 拒绝路径也应有审计(代码评审 CR-4)
    expect(
      audits.find((e) => e.action === 'enable' && e.rejected === 'probe_failed'),
    ).toBeDefined();
  });

  it('CR-1: enable gate passes for non-aistack services without probing', async () => {
    let probeCalls = 0;
    await store.update('team', {
      baseUrl: 'https://team.example',
      audience: 'team',
    });
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      gateProbe: async () => {
        probeCalls += 1;
        return { ok: false, stage: 'reachability', message: 'should not be called' };
      },
    });
    const response = await app.request('/system-services/team/enable', {
      method: 'POST',
    });
    expect(response.status).toBe(200);
    expect(probeCalls).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// 代码评审 CR-4/CR-8 修复的锁定用例(失败审计 + 写端点限流)
// ---------------------------------------------------------------------------

describe('system services config center (P3 review fixes)', () => {
  let dir: string;
  let store: JSONFileSystemServicesStore;

  beforeEach(() => {
    resolveMemberInfoFromContext.mockReset();
    __resetUiSecretsForTest();
    dir = mkdtempSync(join(tmpdir(), 'system-services-p3-'));
    store = new JSONFileSystemServicesStore(join(dir, 'system-services.json'));
    store.load();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    __resetUiSecretsForTest();
    vi.unstubAllEnvs();
  });

  it('CR-4: audits revision-conflict and probe-failure rejections', async () => {
    const audits: SystemServiceAuditEvent[] = [];
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      gateProbe: async () => ({
        ok: false,
        stage: 'reachability',
        message: '地址不可达',
      }),
      auditSink: (e) => audits.push(e),
    });
    // 409
    await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 9, baseUrl: 'https://team.example' }),
    });
    // 422(aistack 带 baseUrl 变更触发探测门)
    await app.request('/system-services/aistack', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        revision: 0,
        baseUrl: 'https://aistack.example',
      }),
    });
    const rejected = audits.filter((e) => e.rejected);
    expect(rejected.map((e) => e.rejected)).toEqual([
      'revision_conflict',
      'probe_failed',
    ]);
    // 审计不含任何值
    expect(JSON.stringify(rejected)).not.toContain('https://aistack.example');
  });

  it('CR-4: audits forbidden write attempts', async () => {
    const audits: SystemServiceAuditEvent[] = [];
    const app = buildApp({
      store,
      role: { memberId: 'viewer-1', role: 'viewer' },
      auditSink: (e) => audits.push(e),
    });
    await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ revision: 0, baseUrl: 'https://team.example' }),
    });
    const forbidden = audits.find((e) => e.rejected === 'forbidden');
    expect(forbidden).toBeDefined();
    expect(forbidden?.actorMemberId).toBe('viewer-1');
  });

  it('CR-8: rate-limits write endpoints with 429 and audited rejection', async () => {
    const audits: SystemServiceAuditEvent[] = [];
    const app = buildApp({
      store,
      role: { memberId: 'admin-1', role: 'admin' },
      auditSink: (e) => audits.push(e),
      rateLimit: { max: 2, windowMs: 60_000 },
    });
    const put = () =>
      app.request('/system-services/team', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: 0, baseUrl: 'https://t.example' }),
      });
    expect((await put()).status).toBe(200);
    // 第二次 revision 已耗尽 → 409,但仍计入限流窗口
    expect((await put()).status).toBe(409);
    const limited = await put();
    expect(limited.status).toBe(429);
    expect(audits.find((e) => e.rejected === 'rate_limited')).toBeDefined();
    // 限流按 (操作者,动作) 计数:另一动作不受影响
    const check = await app.request('/system-services/team/check', {
      method: 'POST',
    });
    expect(check.status).toBe(200);
  });
});
