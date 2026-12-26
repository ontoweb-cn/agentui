import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { idpSessionKey, putIdpTokens } from './idp-token-store';
import {
  __getUidAssertionCacheSizesForTest,
  __resetUidAssertionCacheForTest,
  invalidateUidAssertions,
  resolveUidAssertion,
} from './uid-assertion-exchange';

const SESSION_KEY = idpSessionKey('0', 'alice');
const NOW = 1_700_000_000_000;

let dir: string;

function tokenResponse(): Response {
  // refresh 结果需要能解出 sub（真实 IdP 的 id_token/access_token 都带）。
  const idToken = [
    'e30',
    Buffer.from(JSON.stringify({ sub: 'alice' })).toString('base64url'),
    'sig',
  ].join('.');
  return new Response(
    JSON.stringify({
      access_token: 'fresh-token',
      id_token: idToken,
      refresh_token: 'refresh-2',
      expires_in: 900,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function exchangeResponse(): Response {
  return new Response(
    JSON.stringify({
      assertion: 'assert-1',
      token_type: 'uid_assertion',
      expires_in: 600,
      auth_version: 1,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('resolveUidAssertion (B1)', () => {
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'uid-assertion-'));
    process.env.BFF_IDP_TOKEN_STORE_FILE = join(dir, 'tokens.json');
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'true';
    process.env.BFF_IDP_ISSUER = 'https://idp.test';
    process.env.BFF_IDP_CLIENT_ID = 'agentui';
    process.env.BFF_IDP_TOKEN_URL = 'https://idp.test/token';
    process.env.UID_SIGNER_EXCHANGE_URL =
      'https://signer.test/api/token/exchange';
    process.env.UID_SIGNER_EXCHANGE_SECRET = 'secret';
    __resetUidAssertionCacheForTest();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    delete process.env.BFF_IDP_TOKEN_STORE_FILE;
    delete process.env.BFF_IDP_PASSTHROUGH_ENABLED;
    delete process.env.BFF_IDP_ISSUER;
    delete process.env.BFF_IDP_CLIENT_ID;
    delete process.env.BFF_IDP_TOKEN_URL;
    delete process.env.UID_SIGNER_EXCHANGE_URL;
    delete process.env.UID_SIGNER_EXCHANGE_SECRET;
  });

  function storeTokens(expiresAt: number) {
    putIdpTokens(SESSION_KEY, {
      accessToken: 'subject-token',
      refreshToken: 'refresh-1',
      expiresAt,
      issuer: 'https://idp.test',
      subject: 'alice',
      updatedAt: new Date(NOW).toISOString(),
    });
  }

  it('returns null when the passthrough switch is off', async () => {
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'false';
    storeTokens(NOW + 600_000);
    const fetchImpl = vi.fn();
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl),
    ).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('exchanges a valid access token and caches the assertion', async () => {
    storeTokens(NOW + 600_000);
    const fetchImpl = vi.fn(async () => exchangeResponse());

    expect(await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl)).toBe(
      'assert-1',
    );
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW + 1000, fetchImpl),
    ).toBe('assert-1');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('refreshes an expired access token before exchanging', async () => {
    storeTokens(NOW - 1000);
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      if (target === 'https://idp.test/token') return tokenResponse();
      if (target === 'https://signer.test/api/token/exchange')
        return exchangeResponse();
      return new Response('not found', { status: 404 });
    });

    expect(await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl)).toBe(
      'assert-1',
    );
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('returns null when the exchange is rejected (falls back to the old channel)', async () => {
    storeTokens(NOW + 600_000);
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'invalid_audience' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl),
    ).toBeNull();
  });

  it('returns null when the session has no stored tokens', async () => {
    const fetchImpl = vi.fn();
    expect(
      await resolveUidAssertion('0:nobody', 'rag', NOW, fetchImpl),
    ).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('invalidates cached assertions on logout', async () => {
    storeTokens(NOW + 600_000);
    const fetchImpl = vi.fn(async () => exchangeResponse());

    expect(await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl)).toBe(
      'assert-1',
    );
    invalidateUidAssertions(SESSION_KEY);
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW + 1000, fetchImpl),
    ).toBe('assert-1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('conditional invalidation only clears the rejected assertion', async () => {
    storeTokens(NOW + 600_000);
    const fetchImpl = vi.fn(async () => exchangeResponse());

    expect(await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl)).toBe(
      'assert-1',
    );
    invalidateUidAssertions(SESSION_KEY, 'rag', 'assert-from-another-request');
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW + 1000, fetchImpl),
    ).toBe('assert-1');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    invalidateUidAssertions(SESSION_KEY, 'rag', 'assert-1');
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW + 2000, fetchImpl),
    ).toBe('assert-1');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('invalidation for one audience keeps longer audiences with the same prefix', async () => {
    storeTokens(NOW + 10_000_000);
    const fetchImpl = vi.fn(
      async (_url: string | URL | Request, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { aud?: string };
        return new Response(
          JSON.stringify({
            assertion: `assert-${body.aud}`,
            token_type: 'uid_assertion',
            expires_in: 600,
            auth_version: 1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      },
    );

    expect(await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl)).toBe(
      'assert-rag',
    );
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag-admin', NOW, fetchImpl),
    ).toBe('assert-rag-admin');
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    invalidateUidAssertions(SESSION_KEY, 'rag');
    expect(
      await resolveUidAssertion(
        SESSION_KEY,
        'rag-admin',
        NOW + 1000,
        fetchImpl,
      ),
    ).toBe('assert-rag-admin');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW + 2000, fetchImpl),
    ).toBe('assert-rag');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('prunes expired assertion cache entries for inactive sessions', async () => {
    storeTokens(NOW + 10_000_000);
    const other = idpSessionKey('0', 'bob');
    putIdpTokens(other, {
      accessToken: 'bob-token',
      refreshToken: 'bob-refresh',
      expiresAt: NOW + 10_000_000,
      issuer: 'https://idp.test',
      subject: 'bob',
      updatedAt: new Date(NOW).toISOString(),
    });
    const fetchImpl = vi.fn(async () => exchangeResponse());

    await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl);
    await resolveUidAssertion(other, 'rag', NOW, fetchImpl);
    expect(__getUidAssertionCacheSizesForTest().assertions).toBe(2);

    await resolveUidAssertion(other, 'rag', NOW + 700_000, fetchImpl);
    expect(__getUidAssertionCacheSizesForTest().assertions).toBe(1);
  });

  it('backs off after a failed exchange instead of retrying every request', async () => {
    storeTokens(NOW + 600_000);
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'invalid_audience' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW, fetchImpl),
    ).toBeNull();
    expect(
      await resolveUidAssertion(SESSION_KEY, 'rag', NOW + 1000, fetchImpl),
    ).toBeNull();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
