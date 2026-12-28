/**
 * D2-3：IdP access/refresh token 的服务端会话存储。
 *
 * 数据只存在 BFF 进程可读的本地文件（0600），浏览器仅持 HttpOnly 会话 cookie。
 * 配置 `BFF_IDP_TOKEN_STORE_KEY`（32 字节 base64）后，落盘内容用 AES-256-GCM
 * 加密；未配置时保持明文（历史行为，便于本地联调）。
 *
 * 多副本共享存储（2026-12-26）：配置 `BFF_IDP_TOKEN_STORE_DIR` 后切换为
 * 「按会话一文件 + 临时文件原子 rename」的目录模式，可挂载 Kubernetes
 * RWX PVC（如 nfs-csi ReadWriteMany）供多副本共享；原单文件整表读写存在
 * 跨副本互相覆盖风险，仅保留为单副本/本地兼容模式。
 */
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
  /** IdP sub（intellect-auth JWT 中为登录名）：用作会话键与 back-channel 映射。 */
  subject: string;
  /**
   * IdP 用户唯一标识（intellect-auth JWT 的 `id` 声明，即用户 UUID）。
   * uid 自动绑定按 person.idp_user_uuid 精确匹配，只认这个值而非登录名。
   */
  idpUserId?: string;
  /** IdP 登录名（OIDC preferred_username / name，可选）：供 uid 首次登录审计/兜底。 */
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

/** 目录模式（多副本共享 RWX 卷）；未配置时保持单文件兼容模式。 */
const storeDir = () => (process.env.BFF_IDP_TOKEN_STORE_DIR ?? '').trim();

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

function sessionFilePath(dir: string, key: string): string {
  // base64url 文件名无路径分隔/冒号，跨平台与 NFS 均安全且无碰撞
  return join(dir, `${Buffer.from(key, 'utf8').toString('base64url')}.json`);
}

function loadSessionFile(dir: string, key: string): IdpTokenSet | null {
  const file = sessionFilePath(dir, key);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf-8')) as unknown;
    let store: IdpTokenStoreFile | null = null;
    if (isEncryptedStoreFile(parsed)) {
      const k = storeKey();
      if (!k) {
        console.error(
          '[idp-token-store] session file encrypted but BFF_IDP_TOKEN_STORE_KEY is missing',
        );
        return null;
      }
      store = decryptStore(parsed, k);
    } else if (
      parsed &&
      typeof (parsed as IdpTokenStoreFile).sessions === 'object'
    ) {
      store = parsed as IdpTokenStoreFile;
    }
    const tokens = store?.sessions?.[key] ?? null;
    if (!tokens) return null;
    const updatedAt = Date.parse(tokens.updatedAt ?? '');
    if (
      !Number.isFinite(updatedAt) ||
      Date.now() - updatedAt > SESSION_MAX_IDLE_MS
    ) {
      try {
        unlinkSync(file);
      } catch {
        // 另一副本已清理
      }
      return null;
    }
    return tokens;
  } catch (err) {
    console.error(
      '[idp-token-store] session file unreadable:',
      (err as Error).message,
    );
    return null;
  }
}

function saveSessionFile(dir: string, key: string, tokens: IdpTokenSet): void {
  mkdirSync(dir, { recursive: true });
  const payloadObj: IdpTokenStoreFile = { sessions: { [key]: tokens } };
  const k = storeKey();
  const payload = k
    ? JSON.stringify(encryptStore(payloadObj, k))
    : JSON.stringify(payloadObj);
  const target = sessionFilePath(dir, key);
  // 同目录临时文件 + rename 原子替换：并发读方永不看到半写内容
  const tmp = `${target}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  writeFileSync(tmp, payload, { mode: 0o600 });
  renameSync(tmp, target);
}

function pruneStoreDir(dir: string): void {
  if (!existsSync(dir)) return;
  const nowMs = Date.now();
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch (err) {
    console.error('[idp-token-store] readdir failed:', (err as Error).message);
    return;
  }
  for (const name of names) {
    if (!name.endsWith('.json')) continue;
    const file = join(dir, name);
    try {
      if (nowMs - statSync(file).mtimeMs > SESSION_MAX_IDLE_MS) {
        unlinkSync(file);
      }
    } catch {
      // 另一个副本可能同时清理/写入；忽略
    }
  }
}

export function putIdpTokens(key: string, tokens: IdpTokenSet): void {
  if (!isValidIdpSessionKey(key) || !tokens.accessToken) return;
  const dir = storeDir();
  if (dir) {
    const record = { ...tokens, updatedAt: new Date().toISOString() };
    saveSessionFile(dir, key, record);
    pruneStoreDir(dir);
    return;
  }
  const store = loadStore();
  pruneStore(store);
  store.sessions[key] = { ...tokens, updatedAt: new Date().toISOString() };
  saveStore(store);
}

export function getIdpTokens(key: string): IdpTokenSet | null {
  const dir = storeDir();
  if (dir) {
    if (!isValidIdpSessionKey(key)) return null;
    return loadSessionFile(dir, key);
  }
  const store = loadStore();
  if (pruneStore(store)) {
    saveStore(store);
  }
  if (!isValidIdpSessionKey(key)) return null;
  return store.sessions[key] ?? null;
}

export function deleteIdpTokens(key: string): void {
  const dir = storeDir();
  if (dir) {
    if (!isValidIdpSessionKey(key)) return;
    try {
      unlinkSync(sessionFilePath(dir, key));
    } catch {
      // 不存在或已删除
    }
    return;
  }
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
  const dir = storeDir();
  if (dir) {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.json')) continue;
      try {
        unlinkSync(join(dir, name));
      } catch {
        // ignore
      }
    }
    return;
  }
  saveStore({ sessions: {} });
}
