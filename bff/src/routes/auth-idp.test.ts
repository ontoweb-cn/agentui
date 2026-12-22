import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';

import { authRoutes } from './auth';

function app() {
  const instance = new Hono();
  instance.route('/', authRoutes);
  return instance;
}

describe('BFF IdP login routes (B1)', () => {
  afterEach(() => {
    delete process.env.BFF_IDP_PASSTHROUGH_ENABLED;
    delete process.env.BFF_IDP_ISSUER;
    delete process.env.BFF_IDP_CLIENT_ID;
    delete process.env.BFF_IDP_AUTHORIZE_URL;
  });

  it('returns 404 while the passthrough switch is off', async () => {
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'false';
    const res = await app().request('/auth/idp/login');
    expect(res.status).toBe(404);
  });

  it('redirects to the IdP with PKCE and state when enabled', async () => {
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'true';
    process.env.BFF_IDP_ISSUER = 'https://idp.test';
    process.env.BFF_IDP_CLIENT_ID = 'agentui';
    process.env.BFF_IDP_AUTHORIZE_URL = 'https://idp.test/authorize';

    const res = await app().request('/auth/idp/login');

    expect(res.status).toBe(302);
    const location = res.headers.get('location') ?? '';
    expect(location.startsWith('https://idp.test/authorize?')).toBe(true);
    expect(location).toContain('code_challenge_method=S256');
    expect(location).toContain('response_type=code');
    expect(location).toContain('state=');
    // 直接进入（无 return_to）不带 prompt：保持展示登录页。
    expect(location).not.toContain('prompt=');
  });

  it('adds prompt=none for the SSO chain hop (return_to present)', async () => {
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'true';
    process.env.BFF_IDP_ISSUER = 'https://idp.test';
    process.env.BFF_IDP_CLIENT_ID = 'agentui';
    process.env.BFF_IDP_AUTHORIZE_URL = 'https://idp.test/authorize';

    const res = await app().request('/auth/idp/login?return_to=%2F');
    expect(res.status).toBe(302);
    const location = res.headers.get('location') ?? '';
    // F-UAS-03：串接跳静默续用刚建立的 IdP 会话（无会话由 callback 降级回原深链）。
    expect(location).toContain('prompt=none');
  });

  it('rejects a return_to pointing off-site', async () => {
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'true';
    process.env.BFF_IDP_ISSUER = 'https://idp.test';
    process.env.BFF_IDP_CLIENT_ID = 'agentui';
    process.env.BFF_IDP_AUTHORIZE_URL = 'https://idp.test/authorize';

    const res = await app().request(
      '/auth/idp/login?return_to=https%3A%2F%2Fevil.example%2F',
    );
    expect(res.status).toBe(302);
    const location = res.headers.get('location') ?? '';
    // sanitizeReturnTo 拒绝外站回跳：按直接进入处理（无 prompt=none）。
    expect(location).not.toContain('prompt=none');
  });

  it('rejects a callback whose state cookie is missing', async () => {
    process.env.BFF_IDP_PASSTHROUGH_ENABLED = 'true';
    process.env.BFF_IDP_ISSUER = 'https://idp.test';
    process.env.BFF_IDP_CLIENT_ID = 'agentui';

    const res = await app().request('/auth/idp/callback?code=c&state=s');

    expect(res.status).toBe(400);
  });
});
