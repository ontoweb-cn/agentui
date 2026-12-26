/**
 * D2-3：IdP access/refresh token 的服务端会话存储。
 *
 * 数据只存在 BFF 进程可读的本地文件（0600），浏览器仅持 HttpOnly 会话 cookie。
 * 配置 `BFF_IDP_TOKEN_STORE_KEY`（32 字节 base64）后，落盘内容用 AES-256-GCM
 * 加密；未配置时保持明文（历史行为，便于本地联调）。
 * 单节点实现；多副本部署时替换为 Redis（与 AgentUI 其它会话映射同一升级路径）。
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '../../data');
const DEFAULT_STORE_FILE = resolve(DATA_DIR, 'idp-token-map.json');

export interface IdpTokenSet {
  accessToken: string;
  refreshToken?: string;
  /** Epoch ms. */
  expiresAt: number;
  issuer: string;
  /** OP session id（back-channel 撤销关联，可选）。 */
  sid?: string;
  subject: string;
  /** IdP 登录名（OIDC preferred_username，可选）：供 uid 首次登录自动绑定成员键。 */
  loginName?: string;
  updatedAt: string;
}

interface IdpTokenStoreFile {
  sessions: Record<string, IdpTokenSet>;
}

interface EncryptedStoreFile {
  v: 1;
  alg: 'aes-256-gcm';
  iv: string;
  tag: string;
  data: string;
}

const storeFile = () =>
  process.env.BFF_IDP_TOKEN_STORE_FILE || DEFAULT_STORE_FILE;

/**
 * 会话闲置保留期：与 IdP 会话 cookie 的 maxAge(8h) 对齐，避免随机键
 * 会话与旧格式条目无限累积；刷新令牌时 putIdpTokens 会刷新 updatedAt。
 */
const SESSION_MAX_IDLE_MS = 8 * 60 * 60 * 1000;

/** 读取落盘加密密钥；未配置返回 null，格式非法直接抛错（fail fast）。 */
function storeKey(): Buffer | null {
  const raw = (process.env.BFF_IDP_TOKEN_STORE_KEY ?? '').trim();
  if (!raw) return null;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('BFF_IDP_TOKEN_STORE_KEY must be 32 bytes, base64-encoded');
  }
  return key;
}

function isEncryptedStoreFile(value: unknown): value is EncryptedStoreFile {
  if (!value || typeof value !== 'object') return false;
  const v = value as Record<string, unknown>;
  return v.v === 1 && v.alg === 'aes-256-gcm' && typeof v.data === 'string';
}

function encryptStore(
  store: IdpTokenStoreFile,
  key: Buffer,
): EncryptedStoreFile {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([
    cipher.update(JSON.stringify(store), 'utf8'),
    cipher.final(),
  ]);
  return {
    v: 1,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    data: data.toString('base64'),
  };
}

function decryptStore(
  envelope: EncryptedStoreFile,
  key: Buffer,
): IdpTokenStoreFile | null {
  try {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(envelope.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(envelope.data, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(plain) as IdpTokenStoreFile;
    if (
      parsed &&
      typeof parsed.sessions === 'object' &&
      parsed.sessions !== null
    ) {
      return parsed;
    }
  } catch (err) {
    console.error(
      '[idp-token-store] decrypt failed (wrong BFF_IDP_TOKEN_STORE_KEY?):',
      (err as Error).message,
    );
  }
  return null;
}

function loadStore(): IdpTokenStoreFile {
  const file = storeFile();
  if (!existsSync(file)) {
    return { sessions: {} };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf-8')) as unknown;
    if (isEncryptedStoreFile(parsed)) {
      const key = storeKey();
      if (!key) {
        console.error(
          '[idp-token-store] store is encrypted but BFF_IDP_TOKEN_STORE_KEY is missing',
        );
        return { sessions: {} };
      }
      return decryptStore(parsed, key) ?? { sessions: {} };
    }
    if (parsed && typeof (parsed as IdpTokenStoreFile).sessions === 'object') {
      return parsed as IdpTokenStoreFile;
    }
  } catch (err) {
    console.error(
      '[idp-token-store] store unreadable, starting fresh:',
      (err as Error).message,
    );
  }
  return { sessions: {} };
}

function saveStore(store: IdpTokenStoreFile): void {
  const file = storeFile();
  mkdirSync(dirname(file), { recursive: true });
  const key = storeKey();
  const payload = key
    ? JSON.stringify(encryptStore(store, key))
    : JSON.stringify(store, null, 2);
  writeFileSync(file, payload, { mode: 0o600 });
}

/**
 * 会话键约定：随机不透明键 `<tenantId>:<random 256-bit>`。
 *
 * 安全说明：历史上使用确定的 `<tenantId>:<subject>`，因 subject 常为用户名，
 * 客户端可伪造 `bff_idp_session` cookie 命中他人的服务端令牌；改为随机键后，
 * 旧确定格式在存取时被拒绝（部署后旧 IdP 会话失效，用户重新登录即可）。
 */
const IDP_SESSION_KEY_RE = /^[A-Za-z0-9._-]+:s2\.[A-Za-z0-9_-]{43}$/;

export function idpSessionKey(tenantId: string, _subject?: string): string {
  const prefix =
    String(tenantId || '0').replace(/[^A-Za-z0-9._-]/g, '_') || '0';
  return `${prefix}:s2.${randomBytes(32).toString('base64url')}`;
}

export function isValidIdpSessionKey(key: string | undefined | null): boolean {
  return typeof key === 'string' && IDP_SESSION_KEY_RE.test(key);
}

function pruneStore(
  store: IdpTokenStoreFile,
  nowMs: number = Date.now(),
): boolean {
  let changed = false;
  for (const [key, tokens] of Object.entries(store.sessions)) {
    const updatedAt = Date.parse(tokens?.updatedAt ?? '');
    const stale =
      !isValidIdpSessionKey(key) ||
      !Number.isFinite(updatedAt) ||
      nowMs - updatedAt > SESSION_MAX_IDLE_MS;
    if (!stale) continue;
    delete store.sessions[key];
    changed = true;
  }
  return changed;
}

export function putIdpTokens(key: string, tokens: IdpTokenSet): void {
  if (!isValidIdpSessionKey(key) || !tokens.accessToken) return;
  const store = loadStore();
  pruneStore(store);
  store.sessions[key] = { ...tokens, updatedAt: new Date().toISOString() };
  saveStore(store);
}

export function getIdpTokens(key: string): IdpTokenSet | null {
  const store = loadStore();
  if (pruneStore(store)) {
    saveStore(store);
  }
  if (!isValidIdpSessionKey(key)) return null;
  return store.sessions[key] ?? null;
}

export function deleteIdpTokens(key: string): void {
  const store = loadStore();
  let changed = pruneStore(store);
  if (key && isValidIdpSessionKey(key) && store.sessions[key]) {
    delete store.sessions[key];
    changed = true;
  }
  if (changed) {
    saveStore(store);
  }
}

/** 单测用：清空存储。 */
export function __resetIdpTokenStoreForTest(): void {
  saveStore({ sessions: {} });
}
