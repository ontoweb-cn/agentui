import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  UidExchangeError,
  exchangeUidAssertion,
  isUidExchangeConfigured,
} from './uid-exchange';

const CONFIG = {
  url: 'https://uid-signer.example/api/token/exchange',
  secret: 'test-secret',
  timeoutMs: 1000,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('uid exchange client', () => {
  it('returns a parsed assertion', async () => {
    const fetchImpl = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        jsonResponse({
          assertion: 'header.payload.signature',
          token_type: 'Bearer',
          expires_in: 30,
          auth_version: 12,
        }),
    );

    await expect(
      exchangeUidAssertion(
        { subjectToken: 'casdoor-token', aud: 'rag' },
        CONFIG,
        fetchImpl as unknown as typeof fetch,
      ),
    ).resolves.toEqual({
      assertion: 'header.payload.signature',
      tokenType: 'Bearer',
      expiresIn: 30,
      authVersion: 12,
    });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(CONFIG.url);
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        authorization: 'Bearer test-secret',
        'content-type': 'application/json',
      },
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      subject_token: 'casdoor-token',
      subject_token_type: 'oidc',
      aud: 'rag',
    });
  });

  it('maps server errors to UidExchangeError', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(
        { error: 'invalid_audience', error_description: 'aud is not allowed' },
        400,
      ),
    );

    await expect(
      exchangeUidAssertion(
        { subjectToken: 't', aud: 'unknown' },
        CONFIG,
        fetchImpl as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({
      name: 'UidExchangeError',
      status: 400,
      code: 'invalid_audience',
      message: 'aud is not allowed',
    });
  });

  it('rejects malformed success bodies', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ assertion: 'x' }));
    await expect(
      exchangeUidAssertion(
        { subjectToken: 't', aud: 'rag' },
        CONFIG,
        fetchImpl as unknown as typeof fetch,
      ),
    ).rejects.toBeInstanceOf(UidExchangeError);
  });

  it('is not configured without env', async () => {
    vi.stubEnv('UID_SIGNER_EXCHANGE_URL', '');
    vi.stubEnv('UID_SIGNER_EXCHANGE_SECRET', '');
    expect(isUidExchangeConfigured()).toBe(false);
    await expect(
      exchangeUidAssertion({ subjectToken: 't', aud: 'rag' }, null),
    ).rejects.toMatchObject({ code: 'exchange_not_configured' });
  });
});
