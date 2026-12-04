/**
 * §9 S1:providers 出站须经 safeFetch(非裸 fetch)。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const safeFetch = vi.fn();

vi.mock('./ssrf-guard', () => ({
  safeFetch: (...args: unknown[]) => safeFetch(...args),
}));

import { clearProviderCache, getLoginProviders } from './sso-providers';
import type { SsoConfig } from './sso-config';

const baseConfig: SsoConfig = {
  enabled: true,
  stateSecret: 'x'.repeat(32),
  publicOrigin: 'https://app.example',
  providers: null,
  silentRelogin: true,
  autoRedirect: false,
  defaultProvider: 'wust-sso',
  exchangeTimeoutMs: 5000,
  providerCacheMs: 0,
  allowInsecure: false,
};

describe('sso-providers (§9 S1 safeFetch)', () => {
  beforeEach(() => {
    clearProviderCache();
    safeFetch.mockReset();
  });

  afterEach(() => {
    clearProviderCache();
  });

  it('经 safeFetch 拉取公开 providers', async () => {
    safeFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          id: 'intellect-auth',
          enabled: true,
          usage: 'login',
          client_id: 'ia-agentui',
          authorize_url: 'https://idp.example/authorize',
          scopes: 'openid',
          pkce: 'S256',
          name: '统一认证',
        },
      ],
    });

    const sel = await getLoginProviders('http://gateway.example:9091', 't0', baseConfig);
    expect(safeFetch).toHaveBeenCalledTimes(1);
    const [url, opts] = safeFetch.mock.calls[0]!;
    expect(url).toBe('http://gateway.example:9091/api/members/oauth/providers');
    expect(opts).toMatchObject({ method: 'GET', timeoutMs: 5000 });
    expect(sel.providers).toHaveLength(1);
    expect(sel.providers[0]?.clientId).toBe('ia-agentui');
  });

  it('safeFetch 抛 SSRF → 向上抛出', async () => {
    safeFetch.mockRejectedValue(new Error('SSRF blocked: 127.0.0.1 is a private IP'));
    await expect(
      getLoginProviders('http://127.0.0.1:9091', 't0', baseConfig),
    ).rejects.toThrow(/SSRF blocked/);
  });

  // 2026-12-03 gap-audit P0-1：网关两种 flavor 都不返回 enabled/usage，
  // 旧镜像还不返回 client_id。端点语义已是「enabled + usage=login」，缺失须视为通过，
  // 否则 SSO 渠道恒为空（登录页永远没有 SSO 按钮）。
  it('网关真实形态（无 enabled/usage/client_id）也能产出渠道', async () => {
    safeFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        {
          id: 'wust-sso',
          name: 'WUST SSO (intellect-auth)',
          auth_flow: 'oidc_discovery',
          authorize_url: 'https://ai.wust.edu.cn/auth/login/oauth/authorize',
          token_url: 'https://ai.wust.edu.cn/auth/api/login/oauth/access_token',
          userinfo_url: 'https://ai.wust.edu.cn/auth/api/userinfo',
          scopes: ['["openid","profile","email"]'],
          pkce: true,
          has_token: false,
          credential_fields: [],
        },
      ],
    });

    const sel = await getLoginProviders('http://gateway.example:9091', '0', baseConfig);
    expect(sel.providers).toHaveLength(1);
    expect(sel.providers[0]).toMatchObject({
      id: 'wust-sso',
      displayName: 'WUST SSO (intellect-auth)',
      clientId: '',
      authorizeUrl: 'https://ai.wust.edu.cn/auth/login/oauth/authorize',
    });
    // scopes 为数组时不应抛 TypeError，且归一化为空白分隔串
    expect(sel.providers[0]?.scopes).toBe('["openid","profile","email"]');
    expect(sel.misconfigured).toEqual([]);
  });

  it('显式 enabled=false 或显式非 login 用途仍被跳过', async () => {
    safeFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        { id: 'off', enabled: false, authorize_url: 'https://x/a', client_id: 'c' },
        { id: 'model-only', usage: 'model', authorize_url: 'https://x/a', client_id: 'c' },
        { id: 'ok', usage: 'login', authorize_url: 'https://x/a', client_id: 'c' },
      ],
    });

    const sel = await getLoginProviders('http://gateway.example:9091', '0', baseConfig);
    expect(sel.providers.map((p) => p.id)).toEqual(['ok']);
  });

  it('缺 authorize_url 的渠道进 misconfigured 而非静默展示', async () => {
    safeFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [{ id: 'broken', name: 'Broken' }],
    });

    const sel = await getLoginProviders('http://gateway.example:9091', '0', baseConfig);
    expect(sel.providers).toEqual([]);
    expect(sel.misconfigured).toEqual(['broken']);
  });
});
