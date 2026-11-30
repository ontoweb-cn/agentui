import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  describeKgFeature,
  isKgProbeFailed,
  resetFeaturesCacheForTests,
  setKgProbeFailed,
} from './features';
import { probeKgUpstream, startKgHealthMonitor } from './kg-health';

afterEach(() => {
  resetFeaturesCacheForTests();
});

const enabledEnv = {
  ONTOWEB_KG_ENABLED: 'true',
  ONTOWEB_KG_BASE_URL: 'http://kg.test:8089',
} as NodeJS.ProcessEnv;

describe('probeKgUpstream', () => {
  it('treats any HTTP response as reachable (401 included)', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 }));
    await expect(
      probeKgUpstream({ baseUrl: 'http://kg.test', fetchImpl }),
    ).resolves.toBe(true);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://kg.test/api/kgmcp/status',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('normalizes trailing slashes in the base url', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 404 }));
    await probeKgUpstream({ baseUrl: 'http://kg.test///', fetchImpl });
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(
      'http://kg.test/api/kgmcp/status',
    );
  });

  it('reports unreachable when the connection fails', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    await expect(
      probeKgUpstream({ baseUrl: 'http://kg.test', fetchImpl }),
    ).resolves.toBe(false);
  });

  it('reports unreachable when the probe times out', async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );
    await expect(
      probeKgUpstream({
        baseUrl: 'http://kg.test',
        fetchImpl: fetchImpl as never,
        timeoutMs: 10,
      }),
    ).resolves.toBe(false);
  });
});

describe('kg probe gating', () => {
  it('closes the kg feature when the probe fails', () => {
    setKgProbeFailed(true);
    expect(isKgProbeFailed()).toBe(true);
    expect(describeKgFeature(enabledEnv)).toEqual({
      enabled: false,
      reason: 'probe_failed',
    });
  });

  it('reports flag/config reasons before probe state', () => {
    setKgProbeFailed(true);
    expect(describeKgFeature({} as NodeJS.ProcessEnv)).toEqual({
      enabled: false,
      reason: 'flag_disabled',
    });
    expect(
      describeKgFeature({ ONTOWEB_KG_ENABLED: 'true' } as NodeJS.ProcessEnv),
    ).toEqual({ enabled: false, reason: 'config_invalid' });
  });

  it('does not start a monitor when kg is disabled', () => {
    expect(
      startKgHealthMonitor({
        env: {} as NodeJS.ProcessEnv,
        fetchImpl: vi.fn(),
      }),
    ).toBeUndefined();
  });

  it('probes immediately and flips the gate on failure', async () => {
    const lines: string[] = [];
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    });
    const monitor = startKgHealthMonitor({
      env: enabledEnv,
      fetchImpl,
      intervalMs: 60_000,
      sink: { info: (line) => lines.push(line) },
    });
    expect(monitor).toBeDefined();
    await vi.waitFor(() => {
      expect(isKgProbeFailed()).toBe(true);
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('"event":"kg.health.probe"');
    expect(lines[0]).toContain('"ok":false');
    expect(lines[0]).toContain('http://kg.test:8089');
    monitor?.stop();
  });
});
