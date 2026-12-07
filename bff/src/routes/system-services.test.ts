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
import type { AuthSession } from '../types/auth';
import type { AuthMode } from '../types/tenant';
import type {
  SystemServiceAuditEvent,
  SystemServiceAuditSink,
} from '../services/system-services-audit';

interface BuildOptions {
  store: JSONFileSystemServicesStore;
  role?: { memberId: string; role: string; teamAdmin?: boolean } | undefined;
  authMode?: AuthMode;
  probe?: () => Promise<SystemServiceHealth>;
  auditSink?: SystemServiceAuditSink;
}

function buildApp({ store, role, authMode, probe, auditSink }: BuildOptions) {
  resolveMemberInfoFromContext.mockResolvedValue(role);
  const app = new Hono<{ Variables: { authSession: AuthSession } }>();
  app.use('*', async (c, next) => {
    c.set('authSession', {
      token: 'imt-test',
      backendId: 'tenant-1',
      authMode: authMode ?? 'intellect-enterprise',
    });
    await next();
  });
  app.route(
    '/',
    createSystemServicesRoutes({
      store,
      probe,
      auditSink,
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: 'https://team.example' }),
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authMode: 'uid_assertion', audience: 'rogue-aud' }),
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audience: 'kb-app' }),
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: 'https://rag.example' }),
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: 'ftp://team.example' }),
    });
    expect(badUrl.status).toBe(400);

    const emptyAudience = await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audience: '   ' }),
    });
    expect(emptyAudience.status).toBe(400);

    const badTimeout = await app.request('/system-services/team', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeoutMs: 999 }),
    });
    expect(badTimeout.status).toBe(400);

    const unknown = await app.request('/system-services/nope', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audience: 'team' }),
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: 'https://team.example' }),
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
        body: JSON.stringify({ baseUrl: 'https://team.example' }),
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ baseUrl: 'http://169.254.169.254/latest/meta-data' }),
    });

    expect(response.status).toBe(400);
  });
});
