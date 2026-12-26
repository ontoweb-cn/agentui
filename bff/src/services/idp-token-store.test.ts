import { randomBytes } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  __resetIdpTokenStoreForTest,
  deleteIdpTokens,
  getIdpTokens,
  idpSessionKey,
  putIdpTokens,
} from './idp-token-store';

let dir = '';
let storePath = '';

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'idp-token-store-'));
  storePath = join(dir, 'map.json');
  process.env.BFF_IDP_TOKEN_STORE_FILE = storePath;
  delete process.env.BFF_IDP_TOKEN_STORE_DIR;
  __resetIdpTokenStoreForTest();
});

afterEach(() => {
  delete process.env.BFF_IDP_TOKEN_STORE_FILE;
  delete process.env.BFF_IDP_TOKEN_STORE_DIR;
  delete process.env.BFF_IDP_TOKEN_STORE_KEY;
  rmSync(dir, { recursive: true, force: true });
});

function sampleTokens() {
  return {
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
    expiresAt: Date.now() + 900_000,
    issuer: 'https://ai.example/auth',
    sid: 'sid-1',
    subject: 'e2epwd001',
    updatedAt: new Date().toISOString(),
  };
}

describe('D2 IdP token 服务端存储', () => {
  it('put/get/delete 按随机会话键存取', () => {
    const key = idpSessionKey('0', 'e2epwd001');
    putIdpTokens(key, {
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: Date.now() + 900_000,
      issuer: 'https://ai.example/auth',
      sid: 'sid-1',
      subject: 'e2epwd001',
      updatedAt: new Date().toISOString(),
    });
    expect(getIdpTokens(key)?.accessToken).toBe('access-1');
    expect(getIdpTokens(key)?.sid).toBe('sid-1');
    deleteIdpTokens(key);
    expect(getIdpTokens(key)).toBeNull();
  });

  it('拒绝可由用户名推导的旧确定会话键（防 cookie 伪造）', () => {
    putIdpTokens('0:alice', sampleTokens());
    expect(getIdpTokens('0:alice')).toBeNull();
    const longLegacy = `0:${'b'.repeat(43)}`;
    putIdpTokens(longLegacy, sampleTokens());
    expect(getIdpTokens(longLegacy)).toBeNull();
    const key = idpSessionKey('0', 'alice');
    expect(key).not.toBe('0:alice');
    expect(key).toMatch(/^0:s2\.[A-Za-z0-9_-]{43}$/);
  });

  it('读取时清理旧格式会话并回写', () => {
    const had = idpSessionKey('0', 'alice');
    const legacyKey = '0:alice';
    writeFileSync(
      storePath,
      JSON.stringify({
        sessions: {
          [legacyKey]: sampleTokens(),
          [had]: sampleTokens(),
        },
      }),
    );

    expect(getIdpTokens(had)?.accessToken).toBe('access-1');
    const persisted = JSON.parse(readFileSync(storePath, 'utf-8')) as {
      sessions: Record<string, unknown>;
    };
    expect(persisted.sessions[legacyKey]).toBeUndefined();
    expect(persisted.sessions[had]).toBeDefined();
  });

  it('清理超过闲置保留期的会话', () => {
    const staleKey = idpSessionKey('0', 'stale');
    const freshKey = idpSessionKey('0', 'fresh');
    const staleUpdatedAt = new Date(
      Date.now() - 9 * 60 * 60 * 1000,
    ).toISOString();
    writeFileSync(
      storePath,
      JSON.stringify({
        sessions: {
          [staleKey]: { ...sampleTokens(), updatedAt: staleUpdatedAt },
          [freshKey]: sampleTokens(),
        },
      }),
    );

    expect(getIdpTokens(staleKey)).toBeNull();
    expect(getIdpTokens(freshKey)?.accessToken).toBe('access-1');
    const persisted = JSON.parse(readFileSync(storePath, 'utf-8')) as {
      sessions: Record<string, unknown>;
    };
    expect(persisted.sessions[staleKey]).toBeUndefined();
    expect(persisted.sessions[freshKey]).toBeDefined();
  });

  it('空 accessToken 不写入', () => {
    const key = idpSessionKey('0', 'x');
    putIdpTokens(key, {
      accessToken: '',
      expiresAt: Date.now(),
      issuer: 'i',
      subject: 'x',
      updatedAt: '',
    });
    expect(getIdpTokens(key)).toBeNull();
  });

  it('配置密钥后落盘为 AES-256-GCM 密文且可回读', () => {
    process.env.BFF_IDP_TOKEN_STORE_KEY = randomBytes(32).toString('base64');
    const key = idpSessionKey('0', 'e2epwd001');
    putIdpTokens(key, sampleTokens());

    const raw = readFileSync(storePath, 'utf-8');
    expect(raw).not.toContain('access-1');
    expect(raw).not.toContain('sessions');
    expect(JSON.parse(raw)).toMatchObject({ v: 1, alg: 'aes-256-gcm' });
    expect(getIdpTokens(key)?.accessToken).toBe('access-1');
    expect(getIdpTokens(key)?.subject).toBe('e2epwd001');
  });

  it('密钥错误时读取为空且不崩溃', () => {
    process.env.BFF_IDP_TOKEN_STORE_KEY = randomBytes(32).toString('base64');
    const key = idpSessionKey('0', 'e2epwd001');
    putIdpTokens(key, sampleTokens());

    process.env.BFF_IDP_TOKEN_STORE_KEY = randomBytes(32).toString('base64');
    expect(getIdpTokens(key)).toBeNull();
  });

  it('加密文件缺少密钥时按空存储处理', () => {
    process.env.BFF_IDP_TOKEN_STORE_KEY = randomBytes(32).toString('base64');
    const key = idpSessionKey('0', 'e2epwd001');
    putIdpTokens(key, sampleTokens());

    delete process.env.BFF_IDP_TOKEN_STORE_KEY;
    expect(getIdpTokens(key)).toBeNull();
  });

  it('密钥长度非法时立即报错', () => {
    process.env.BFF_IDP_TOKEN_STORE_KEY =
      Buffer.from('short').toString('base64');
    expect(() => putIdpTokens(idpSessionKey('0', 'x'), sampleTokens())).toThrow(
      /32 bytes/,
    );
  });

  it('未配置密钥时保持明文（向后兼容）', () => {
    const key = idpSessionKey('0', 'e2epwd001');
    putIdpTokens(key, sampleTokens());
    expect(
      JSON.parse(readFileSync(storePath, 'utf-8')).sessions[key].accessToken,
    ).toBe('access-1');
  });
});

describe('多副本共享存储（BFF_IDP_TOKEN_STORE_DIR 目录模式）', () => {
  let sharedDir = '';

  beforeEach(() => {
    sharedDir = join(dir, 'shared-store');
    mkdirSync(sharedDir, { recursive: true });
    process.env.BFF_IDP_TOKEN_STORE_DIR = sharedDir;
    delete process.env.BFF_IDP_TOKEN_STORE_FILE;
    __resetIdpTokenStoreForTest();
  });

  it('按会话一文件存取/删除，不触碰旧单文件', () => {
    writeFileSync(storePath, JSON.stringify({ sessions: {} }));
    const a = idpSessionKey('0', 'alice');
    const b = idpSessionKey('0', 'bob');
    putIdpTokens(a, sampleTokens());
    putIdpTokens(b, { ...sampleTokens(), accessToken: 'access-b' });

    expect(getIdpTokens(a)?.accessToken).toBe('access-1');
    expect(getIdpTokens(b)?.accessToken).toBe('access-b');
    expect(
      readdirSync(sharedDir).filter((n) => n.endsWith('.json')),
    ).toHaveLength(2);
    expect(JSON.parse(readFileSync(storePath, 'utf-8')).sessions).toEqual({});

    deleteIdpTokens(a);
    expect(getIdpTokens(a)).toBeNull();
    expect(getIdpTokens(b)?.accessToken).toBe('access-b');
  });

  it('目录模式支持 AES-256-GCM 加密且缺少密钥返回空', () => {
    process.env.BFF_IDP_TOKEN_STORE_KEY = randomBytes(32).toString('base64');
    const key = idpSessionKey('0', 'alice');
    putIdpTokens(key, sampleTokens());
    const files = readdirSync(sharedDir).filter((n) => n.endsWith('.json'));
    expect(files).toHaveLength(1);
    const raw = readFileSync(join(sharedDir, files[0]), 'utf-8');
    expect(raw).not.toContain('access-1');
    expect(JSON.parse(raw)).toMatchObject({ v: 1, alg: 'aes-256-gcm' });
    expect(getIdpTokens(key)?.accessToken).toBe('access-1');

    delete process.env.BFF_IDP_TOKEN_STORE_KEY;
    expect(getIdpTokens(key)).toBeNull();
  });

  it('拒绝旧确定键且不落盘；过期文件读取时清理', () => {
    putIdpTokens('0:alice', sampleTokens());
    expect(getIdpTokens('0:alice')).toBeNull();
    expect(
      readdirSync(sharedDir).filter((n) => n.endsWith('.json')),
    ).toHaveLength(0);

    const key = idpSessionKey('0', 'stale');
    putIdpTokens(key, sampleTokens());
    const file = join(
      sharedDir,
      readdirSync(sharedDir).find((n) => n.endsWith('.json'))!,
    );
    const stale = new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString();
    writeFileSync(
      file,
      JSON.stringify({
        sessions: { [key]: { ...sampleTokens(), updatedAt: stale } },
      }),
    );
    expect(getIdpTokens(key)).toBeNull();
    expect(
      readdirSync(sharedDir).filter((n) => n.endsWith('.json')),
    ).toHaveLength(0);
  });
});
