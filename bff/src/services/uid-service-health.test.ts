import { describe, expect, it, vi } from 'vitest';

import { createUidServiceHealthClient } from './uid-service-health';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const healthyBody = {
  code: 0,
  data: {
    schema_version: 1,
    generated_at: '2026-12-05T12:00:00Z',
    services: {
      aistack: {
        status: 'healthy',
        checked_at: '2026-12-05T12:00:00Z',
        latency_ms: 12,
      },
      uid: {
        status: 'unhealthy',
        reason: 'timeout',
      },
    },
  },
};

describe('uid service health client', () => {
  it('unwraps the uid envelope, sends the service token, and classifies degraded reasons', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(healthyBody));
    const client = createUidServiceHealthClient(
      {
        UID_BASE_URL: 'http://uid.test',
        UID_SERVICE_TOKEN: 'service-token',
      } as NodeJS.ProcessEnv,
      fetchImpl,
    );

    const snapshot = await client.get();

    expect(fetchImpl).toHaveBeenCalledWith(
      'http://uid.test/api/system/services',
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-UID-Service-Token': 'service-token',
        }),
      }),
    );
    expect(snapshot.source_available).toBe(true);
    expect(snapshot.services.aistack).toMatchObject({
      status: 'healthy',
      latency_ms: 12,
    });
    expect(snapshot.services.uid).toMatchObject({
      status: 'unhealthy',
      reason: 'timeout',
      degraded: true,
    });
  });

  it('caches by requested service set instead of leaking a subset from an all-services cache', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(healthyBody))
      .mockResolvedValueOnce(
        jsonResponse({
          data: {
            services: {
              aistack: { status: 'healthy' },
            },
          },
        }),
      );
    const client = createUidServiceHealthClient(
      { UID_BASE_URL: 'http://uid.test' } as NodeJS.ProcessEnv,
      fetchImpl,
    );

    await client.get();
    const subset = await client.get(['aistack']);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(String(fetchImpl.mock.calls[1][0])).toContain('names=aistack');
    expect(Object.keys(subset.services)).toEqual(['aistack']);
  });

  it('fails closed as unknown when the uid source is not configured', async () => {
    const client = createUidServiceHealthClient(
      {} as NodeJS.ProcessEnv,
      vi.fn(),
    );

    const snapshot = await client.get(['aistack']);

    expect(snapshot.source_available).toBe(false);
    expect(snapshot.services.aistack).toMatchObject({
      status: 'unknown',
      reason: 'health_source_not_configured',
      stale: false,
    });
  });
});
