// intellect-uid Ed25519 JWS 断言签发单元测试。
// 覆盖:header/claims 结构、exp ≤ 60、jti 唯一、kid 选择、env 解析(含 `\n` 转义)。

import { describe, it, expect } from 'vitest';
import {
  createPrivateKey,
  generateKeyPairSync,
  verify,
} from 'node:crypto';

import {
  DEFAULT_UID_ASSERT_AUD,
  DEFAULT_UID_ASSERT_ISS,
  DEFAULT_UID_ORG_CODE,
  DEFAULT_UID_TIMEOUT_MS,
  loadUidConfig,
  selectUidSigningKey,
  signUidAssertion,
  type UidAssertionConfig,
  type UidAssertionClaims,
} from './uid-assertion';

interface Ed25519Pair {
  publicKey: string;
  privateKey: string;
}

function generateEd25519Pair(): Ed25519Pair {
  return generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
}

function decodePart<T>(part: string): T {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T;
}

function makeConfig(
  pair: Ed25519Pair,
  overrides: Partial<UidAssertionConfig> = {},
): UidAssertionConfig {
  return {
    baseUrl: 'http://uid.test',
    iss: DEFAULT_UID_ASSERT_ISS,
    aud: DEFAULT_UID_ASSERT_AUD,
    org: DEFAULT_UID_ORG_CODE,
    keys: [
      {
        kid: 'primary-kid',
        privateKey: createPrivateKey(pair.privateKey),
      },
    ],
    ...overrides,
  };
}

function verifyAssertion(
  assertion: string,
  publicKeyPem: string,
): boolean {
  const [header, payload, signature] = assertion.split('.');
  return verify(
    null,
    Buffer.from(`${header}.${payload}`, 'utf8'),
    publicKeyPem,
    Buffer.from(signature, 'base64url'),
  );
}

describe('signUidAssertion', () => {
  const pair = generateEd25519Pair();
  const config = makeConfig(pair);
  const nowMs = 1_700_000_000_000;

  it('header 为 {alg:"EdDSA", kid},claims 含完整身份字段', () => {
    const signed = signUidAssertion({
      config,
      memberId: 'member-1',
      nowMs,
      jti: 'fixed-jti',
    });
    const [encodedHeader, encodedPayload] = signed.assertion.split('.');

    expect(decodePart(encodedHeader)).toEqual({ alg: 'EdDSA', kid: 'primary-kid' });
    const claims = decodePart<UidAssertionClaims>(encodedPayload);
    expect(claims).toEqual({
      iss: DEFAULT_UID_ASSERT_ISS,
      aud: DEFAULT_UID_ASSERT_AUD,
      sub: 'intellect:member-1',
      org: DEFAULT_UID_ORG_CODE,
      iat: Math.floor(nowMs / 1000),
      exp: Math.floor(nowMs / 1000) + 30,
      jti: 'fixed-jti',
    });
    // 返回值中的 claims 与 payload 一致
    expect(signed.claims).toEqual(claims);
  });

  it('exp 不超过 60 秒,超长 ttl 被 clamp', () => {
    const signed = signUidAssertion({
      config,
      memberId: 'member-1',
      nowMs,
      ttlSeconds: 600,
    });
    expect(signed.claims.exp - signed.claims.iat).toBeLessThanOrEqual(60);
    expect(signed.claims.exp - signed.claims.iat).toBe(60);
  });

  it('签名可用 Ed25519 公钥验签', () => {
    const signed = signUidAssertion({
      config,
      memberId: 'member-1',
      nowMs,
    });
    expect(verifyAssertion(signed.assertion, pair.publicKey)).toBe(true);
  });

  it('jti 每请求唯一(randomUUID)', () => {
    const first = signUidAssertion({ config, memberId: 'member-1', nowMs });
    const second = signUidAssertion({ config, memberId: 'member-1', nowMs });
    expect(first.claims.jti).not.toBe(second.claims.jti);
    expect(first.claims.jti).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });
});

describe('kid 选择(双密钥轮换)', () => {
  const primaryPair = generateEd25519Pair();
  const nextPair = generateEd25519Pair();
  const config: UidAssertionConfig = {
    baseUrl: 'http://uid.test',
    iss: DEFAULT_UID_ASSERT_ISS,
    aud: DEFAULT_UID_ASSERT_AUD,
    org: DEFAULT_UID_ORG_CODE,
    keys: [
      { kid: 'primary-kid', privateKey: createPrivateKey(primaryPair.privateKey) },
      { kid: 'next-kid', privateKey: createPrivateKey(nextPair.privateKey) },
    ],
  };

  it('未指定 kid → 主密钥', () => {
    const signed = signUidAssertion({ config, memberId: 'member-1' });
    expect(signed.kid).toBe('primary-kid');
    expect(verifyAssertion(signed.assertion, primaryPair.publicKey)).toBe(true);
  });

  it('指定次密钥 kid → 用次密钥签名', () => {
    const signed = signUidAssertion({ config, memberId: 'member-1', kid: 'next-kid' });
    expect(signed.kid).toBe('next-kid');
    expect(verifyAssertion(signed.assertion, nextPair.publicKey)).toBe(true);
    // 主密钥无法验签次密钥签名
    expect(verifyAssertion(signed.assertion, primaryPair.publicKey)).toBe(false);
  });

  it('未知 kid → 抛错(不静默降级)', () => {
    expect(() => selectUidSigningKey(config, 'missing-kid')).toThrow(
      /unknown uid signing kid/,
    );
    expect(() =>
      signUidAssertion({ config, memberId: 'member-1', kid: 'missing-kid' }),
    ).toThrow(/unknown uid signing kid/);
  });
});

describe('loadUidConfig', () => {
  const pair = generateEd25519Pair();
  const nextPair = generateEd25519Pair();

  function baseEnv(): NodeJS.ProcessEnv {
    return {
      UID_AUTH_MODE: 'gateway',
      UID_BASE_URL: 'http://uid.test/',
      UID_BFF_ASSERT_KID: 'primary-kid',
      UID_BFF_ASSERT_PRIVATE_KEY_PEM: pair.privateKey,
    };
  }

  it('UID_AUTH_MODE 未设置 → disabled(503)', () => {
    const result = loadUidConfig({});
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.statusCode).toBe(503);
      expect(result.error).toBe('UID_PROXY_DISABLED');
    }
  });

  it('gateway 模式缺 UID_BASE_URL → misconfigured(503)', () => {
    const env = baseEnv();
    delete env.UID_BASE_URL;
    const result = loadUidConfig(env);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('UID_PROXY_MISCONFIGURED');
      expect(result.message).toContain('UID_BASE_URL');
    }
  });

  it('gateway 模式缺私钥 → misconfigured(503)', () => {
    const env = baseEnv();
    delete env.UID_BFF_ASSERT_PRIVATE_KEY_PEM;
    const result = loadUidConfig(env);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('UID_PROXY_MISCONFIGURED');
    }
  });

  it('支持 PEM 中 `\\n` 转义,并应用默认 iss/aud/org', () => {
    const escapedPem = pair.privateKey.replace(/\n/g, '\\n');
    const result = loadUidConfig({
      ...baseEnv(),
      UID_BFF_ASSERT_PRIVATE_KEY_PEM: escapedPem,
      UID_BASE_URL: 'http://uid.test/',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.baseUrl).toBe('http://uid.test');
      expect(result.config.iss).toBe(DEFAULT_UID_ASSERT_ISS);
      expect(result.config.aud).toBe(DEFAULT_UID_ASSERT_AUD);
      expect(result.config.org).toBe(DEFAULT_UID_ORG_CODE);
      expect(result.config.keys).toHaveLength(1);
      expect(result.config.keys[0].kid).toBe('primary-kid');
    }
  });

  it('可选次密钥成对配置 → keys 含两个', () => {
    const result = loadUidConfig({
      ...baseEnv(),
      UID_BFF_ASSERT_KID_NEXT: 'next-kid',
      UID_BFF_ASSERT_PRIVATE_KEY_PEM_NEXT: nextPair.privateKey,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.keys.map((k) => k.kid)).toEqual(['primary-kid', 'next-kid']);
    }
  });

  it('非 Ed25519 私钥(RSA)→ misconfigured(503)', () => {
    const rsa = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    const result = loadUidConfig({
      ...baseEnv(),
      UID_BFF_ASSERT_PRIVATE_KEY_PEM: rsa.privateKey,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('UID_PROXY_MISCONFIGURED');
      expect(result.message).toContain('Ed25519');
    }
  });

  it('次密钥只配置一项 → misconfigured(503)', () => {
    const result = loadUidConfig({
      ...baseEnv(),
      UID_BFF_ASSERT_KID_NEXT: 'next-kid',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('UID_PROXY_MISCONFIGURED');
      expect(result.message).toContain('UID_BFF_ASSERT_PRIVATE_KEY_PEM_NEXT');
    }
  });

  it('自定义 iss/aud/org 覆盖默认值', () => {
    const result = loadUidConfig({
      ...baseEnv(),
      UID_BFF_ASSERT_ISS: 'custom-iss',
      UID_BFF_ASSERT_AUD: 'custom-aud',
      UID_ASSERT_ORG_CODE: 'custom-org',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.iss).toBe('custom-iss');
      expect(result.config.aud).toBe('custom-aud');
      expect(result.config.org).toBe('custom-org');
    }
  });

  it('UID_TIMEOUT_MS 缺省 15000,合法值生效,非法值拒绝', () => {
    const defaultResult = loadUidConfig(baseEnv());
    expect(defaultResult.ok).toBe(true);
    if (defaultResult.ok) {
      expect(defaultResult.config.timeoutMs).toBe(DEFAULT_UID_TIMEOUT_MS);
    }

    const custom = loadUidConfig({ ...baseEnv(), UID_TIMEOUT_MS: '5000' });
    expect(custom.ok).toBe(true);
    if (custom.ok) {
      expect(custom.config.timeoutMs).toBe(5000);
    }

    for (const invalid of ['abc', '0', '999', '120001']) {
      const result = loadUidConfig({ ...baseEnv(), UID_TIMEOUT_MS: invalid });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.message).toContain('UID_TIMEOUT_MS');
      }
    }
  });

  it('UID_TENANT_ORG_MAP 解析与非法格式', () => {
    const result = loadUidConfig({
      ...baseEnv(),
      UID_TENANT_ORG_MAP: 't1=org1, t2=org2',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.tenantOrgMap).toEqual({ t1: 'org1', t2: 'org2' });
    }

    const invalid = loadUidConfig({
      ...baseEnv(),
      UID_TENANT_ORG_MAP: 't1-org1',
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.message).toContain('UID_TENANT_ORG_MAP');
    }
  });
});
