/**
 * uid-identity-gap Phase 2 §4.1 单测：SSO→IdP 串接决策与 return_to 安全（TC-UAP-2-x）。
 */
import { expect, it } from 'vitest';
import { idpSessionKey } from './idp-token-store';
import {
  buildIdpChainLoginUrl,
  hasUsableIdpSession,
  isSsoIdpChainEnabled,
  sanitizeReturnTo,
  shouldChainIdpAfterSso,
} from './sso-idp-chain';

it('TC-UAP-2-1: shouldChainIdpAfterSso 真值表', () => {
  expect(shouldChainIdpAfterSso(false, true)).toBe(true); // 无会话+可用 → 串接
  expect(shouldChainIdpAfterSso(true, true)).toBe(false); // 已有会话 → 幂等跳过
  expect(shouldChainIdpAfterSso(false, false)).toBe(false); // passthrough 关 → 不串
  expect(
    shouldChainIdpAfterSso(false, true, {
      BFF_SSO_IDP_CHAIN: 'false',
    } as NodeJS.ProcessEnv),
  ).toBe(false); // kill-switch
  expect(
    shouldChainIdpAfterSso(false, true, {
      BFF_SSO_IDP_CHAIN: '0',
    } as NodeJS.ProcessEnv),
  ).toBe(false);
});

it('TC-UAP-2-2: sanitizeReturnTo 只放行站内相对路径', () => {
  expect(sanitizeReturnTo('/kb/list?x=1')).toBe('/kb/list?x=1');
  expect(sanitizeReturnTo('//evil.example/x')).toBeNull(); // 协议相对
  expect(sanitizeReturnTo('https://evil.example/x')).toBeNull(); // 绝对 URL
  expect(sanitizeReturnTo('javascript:alert(1)')).toBeNull(); // scheme
  expect(sanitizeReturnTo('/a\\b')).toBeNull(); // 反斜杠
  expect(sanitizeReturnTo('')).toBeNull();
  expect(sanitizeReturnTo(null)).toBeNull();
});

it('TC-UAP-2-3: buildIdpChainLoginUrl 编码 return_to；非法值回退裸 login', () => {
  const url = buildIdpChainLoginUrl('https://ai.example.com', '/kb/list?x=1');
  expect(url).toBe(
    'https://ai.example.com/api/bff/auth/idp/login?return_to=%2Fkb%2Flist%3Fx%3D1',
  );
  expect(buildIdpChainLoginUrl('https://ai.example.com/', null)).toBe(
    'https://ai.example.com/api/bff/auth/idp/login',
  );
  expect(
    buildIdpChainLoginUrl('https://ai.example.com', 'https://evil.example'),
  ).toBe('https://ai.example.com/api/bff/auth/idp/login');
});

it('kill-switch 缺省开启', () => {
  expect(isSsoIdpChainEnabled({} as NodeJS.ProcessEnv)).toBe(true);
  expect(
    isSsoIdpChainEnabled({ BFF_SSO_IDP_CHAIN: 'false' } as NodeJS.ProcessEnv),
  ).toBe(false);
});

it('TC-UAP-2-4: 仅新版随机键且服务端有令牌才视为有效 IdP 会话', () => {
  const valid = idpSessionKey('0', 'alice');
  expect(hasUsableIdpSession(undefined, () => ({}))).toBe(false);
  expect(hasUsableIdpSession('0:alice', () => ({}))).toBe(false);
  expect(hasUsableIdpSession(valid, () => null)).toBe(false);
  expect(hasUsableIdpSession(valid, () => ({ accessToken: 'x' }))).toBe(true);
});
