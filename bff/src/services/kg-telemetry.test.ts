import { describe, expect, it } from 'vitest';

import { kgPrefixBucket, logKgStartup, redactBaseUrl } from './kg-telemetry';

describe('kgPrefixBucket', () => {
  it('aggregates by the first two path segments', () => {
    expect(kgPrefixBucket('/api/taskcenter/tasks/42')).toBe('/api/taskcenter');
    expect(kgPrefixBucket('/api/kgmcp/status')).toBe('/api/kgmcp');
    expect(kgPrefixBucket('/api/spaces')).toBe('/api/spaces');
    expect(kgPrefixBucket('/')).toBe('/');
  });
});

describe('redactBaseUrl', () => {
  it('keeps only the origin', () => {
    expect(redactBaseUrl('https://kg.example.com:8443/base?token=1')).toBe(
      'https://kg.example.com:8443',
    );
    expect(redactBaseUrl('  http://127.0.0.1:8089  ')).toBe(
      'http://127.0.0.1:8089',
    );
  });

  it('returns undefined for empty and a placeholder for invalid input', () => {
    expect(redactBaseUrl(undefined)).toBeUndefined();
    expect(redactBaseUrl('   ')).toBeUndefined();
    expect(redactBaseUrl('not a url')).toBe('invalid');
  });
});

describe('logKgStartup', () => {
  it('logs enabled state with a redacted origin', () => {
    const lines: string[] = [];
    logKgStartup(
      {
        ONTOWEB_KG_ENABLED: 'true',
        // 路径前缀合法（允许），但日志只应保留 origin
        ONTOWEB_KG_BASE_URL: 'https://kg.example.com:8443/api',
      },
      { info: (line) => lines.push(line) },
    );
    const payload = JSON.parse(lines[0].replace(/^\[kg\] /, ''));
    expect(payload).toEqual({
      event: 'kg.feature.resolved',
      enabled: true,
      origin: 'https://kg.example.com:8443',
    });
  });

  it('logs the failure reason when disabled', () => {
    const lines: string[] = [];
    logKgStartup(
      { ONTOWEB_KG_ENABLED: 'false' },
      { info: (line) => lines.push(line) },
    );
    const payload = JSON.parse(lines[0].replace(/^\[kg\] /, ''));
    expect(payload).toMatchObject({
      event: 'kg.feature.resolved',
      enabled: false,
      reason: 'flag_disabled',
    });
  });

  it('reports config_invalid when the flag is on but baseUrl is missing', () => {
    const lines: string[] = [];
    logKgStartup(
      { ONTOWEB_KG_ENABLED: 'true' },
      { info: (line) => lines.push(line) },
    );
    const payload = JSON.parse(lines[0].replace(/^\[kg\] /, ''));
    expect(payload).toMatchObject({
      enabled: false,
      reason: 'config_invalid',
    });
  });
});
