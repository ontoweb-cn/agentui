import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { resolveMemberInfoFromContext } = vi.hoisted(() => ({
  resolveMemberInfoFromContext: vi.fn(),
}));

vi.mock('../services/member-id-resolver', () => ({
  resolveMemberInfoFromContext,
}));

import type { AuthSession } from '../types/auth';
import { createServiceHealthRoutes } from './service-health';

const snapshot = {
  schema_version: 1 as const,
  generated_at: '2026-12-05T12:00:00Z',
  source_available: false,
  services: {
    aistack: {
      status: 'unhealthy' as const,
      reason: 'timeout',
      degraded: true,
    },
  },
};

function buildApp(
  client: {
    get: ReturnType<typeof vi.fn>;
    refresh: ReturnType<typeof vi.fn>;
  },
  now: () => number = () => 1_000,
) {
  const app = new Hono<{ Variables: { authSession: AuthSession } }>();
  app.use('*', async (c, next) => {
    c.set('authSession', {
      token: 'imt-test',
      backendId: 'tenant-1',
      authMode: 'intellect-enterprise',
    });
    await next();
  });
  app.route('/', createServiceHealthRoutes(client, { now }));
  return app;
}

describe('service health routes', () => {
  beforeEach(() => {
    resolveMemberInfoFromContext.mockReset();
  });

  it('hides diagnostic reasons from viewer accounts', async () => {
    resolveMemberInfoFromContext.mockResolvedValue({
      memberId: 'viewer-1',
      role: 'viewer',
    });
    const app = buildApp({
      get: vi.fn(async () => snapshot),
      refresh: vi.fn(async () => snapshot),
    });

    const response = await app.request('/service-health');
    const body = (await response.json()) as {
      data: {
        source_available: boolean;
        services: { aistack: { reason: string | null } };
      };
    };

    expect(response.status).toBe(200);
    expect(body.data.source_available).toBe(false);
    expect(body.data.services.aistack.reason).toBeNull();
  });

  it('shows diagnostic reasons to administrators', async () => {
    resolveMemberInfoFromContext.mockResolvedValue({
      memberId: 'admin-1',
      role: 'admin',
    });
    const app = buildApp({
      get: vi.fn(async () => snapshot),
      refresh: vi.fn(async () => snapshot),
    });

    const response = await app.request('/service-health/aistack');
    const body = (await response.json()) as {
      data: { services: { aistack: { reason: string | null } } };
    };

    expect(response.status).toBe(200);
    expect(body.data.services.aistack.reason).toBe('timeout');
  });

  it('rate limits forced refreshes per tenant and member', async () => {
    resolveMemberInfoFromContext.mockResolvedValue({
      memberId: 'admin-1',
      role: 'admin',
    });
    const refresh = vi.fn(async () => snapshot);
    const app = buildApp(
      {
        get: vi.fn(async () => snapshot),
        refresh,
      },
      () => 11_000,
    );

    const first = await app.request('/service-health/refresh', {
      method: 'POST',
    });
    const second = await app.request('/service-health/refresh', {
      method: 'POST',
    });

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
    expect(second.headers.get('retry-after')).toBe('10');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('rejects malformed service names before calling uid', async () => {
    const get = vi.fn(async () => snapshot);
    const app = buildApp({ get, refresh: vi.fn(async () => snapshot) });

    const response = await app.request('/service-health?names=../aistack');

    expect(response.status).toBe(400);
    expect(get).not.toHaveBeenCalled();
  });
});
