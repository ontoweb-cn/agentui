// unified-app-access §2.6:AgentUI「系统服务」配置存储。
// bff/data/system-services.json 只存非敏感参数(含 secretEnv 环境变量名),
// 密钥本体仍留在部署侧环境变量,GET 只回 secretConfigured 布尔。
// 写文件走「临时文件 + rename」,避免进程中断留下半截 JSON。

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '../../data');
const SERVICES_FILE = resolve(DATA_DIR, 'system-services.json');

/** 可配置的系统服务 ID(顺序即前端展示顺序)。 */
export const SYSTEM_SERVICE_IDS = [
  'team',
  'kb-app',
  'rag',
  'dsl',
  'mem',
  'aistack',
  'aidevops',
] as const;

export type SystemServiceId = (typeof SYSTEM_SERVICE_IDS)[number];

/** 服务间调用认证方式。 */
export const SYSTEM_SERVICE_AUTH_MODES = [
  'uid_assertion',
  'casdoor_oidc',
  'service_token',
] as const;

export type SystemServiceAuthMode = (typeof SYSTEM_SERVICE_AUTH_MODES)[number];

export const MIN_TIMEOUT_MS = 1000;
export const MAX_TIMEOUT_MS = 120000;
export const DEFAULT_TIMEOUT_MS = 30000;

export function isSystemServiceId(value: string): value is SystemServiceId {
  return (SYSTEM_SERVICE_IDS as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SystemServiceConfig {
  enabled: boolean;
  /** 服务基址;未配置时为空串。 */
  baseUrl: string;
  authMode: SystemServiceAuthMode;
  /** 调用该服务时使用的 audience(uid 断言 aud / OIDC audience / 服务标识)。 */
  audience: string;
  timeoutMs: number;
  /** 只存环境变量名,不存密钥值。 */
  secretEnv: string;
  /** 空串 = 从未更新(默认值)。 */
  updatedAt: string;
}

export interface SystemServiceRecord extends SystemServiceConfig {
  id: SystemServiceId;
}

/** 对外的只读视图:不含密钥,只给出是否已配置。 */
export interface SystemServiceView extends SystemServiceRecord {
  secretConfigured: boolean;
}

export interface SystemServicePatch {
  enabled?: boolean;
  baseUrl?: string;
  authMode?: SystemServiceAuthMode;
  audience?: string;
  timeoutMs?: number;
  secretEnv?: string;
}

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const serviceConfigSchema = z.object({
  enabled: z.boolean(),
  baseUrl: z.string(),
  authMode: z.enum(SYSTEM_SERVICE_AUTH_MODES),
  audience: z.string(),
  timeoutMs: z.number().int().min(MIN_TIMEOUT_MS).max(MAX_TIMEOUT_MS),
  secretEnv: z.string(),
  updatedAt: z.string(),
});

const servicesFileSchema = z.object({
  version: z.number().int().optional(),
  services: z.record(z.string(), serviceConfigSchema).optional(),
});

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

export function defaultSystemServiceConfig(): SystemServiceConfig {
  return {
    enabled: false,
    baseUrl: '',
    authMode: 'uid_assertion',
    audience: '',
    timeoutMs: DEFAULT_TIMEOUT_MS,
    secretEnv: '',
    updatedAt: '',
  };
}

function createDefaultServices(): Record<SystemServiceId, SystemServiceConfig> {
  return SYSTEM_SERVICE_IDS.reduce(
    (acc, id) => {
      acc[id] = defaultSystemServiceConfig();
      return acc;
    },
    {} as Record<SystemServiceId, SystemServiceConfig>,
  );
}

// ---------------------------------------------------------------------------
// JSONFileSystemServicesStore
// ---------------------------------------------------------------------------

export class JSONFileSystemServicesStore {
  private services: Record<SystemServiceId, SystemServiceConfig>;

  constructor(private readonly filePath: string = SERVICES_FILE) {
    this.services = createDefaultServices();
  }

  /**
   * 从 JSON 载入配置。
   * 文件缺失 / 解析失败 / schema 不符时回落到默认值(全部 disabled),不阻塞 BFF 启动;
   * 未声明的服务 ID 用默认值补齐,未知 ID 忽略。
   */
  load(): void {
    this.services = createDefaultServices();
    if (!existsSync(this.filePath)) {
      console.warn(
        `[system-services-store] Config file not found: ${this.filePath}, using defaults`,
      );
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(this.filePath, 'utf-8'));
    } catch (err) {
      console.error(
        `[system-services-store] Failed to parse JSON: ${(err as Error).message}, using defaults`,
      );
      return;
    }

    const result = servicesFileSchema.safeParse(parsed);
    if (!result.success) {
      console.error(
        `[system-services-store] Invalid schema: ${result.error.message}, using defaults`,
      );
      return;
    }

    for (const [id, config] of Object.entries(result.data.services ?? {})) {
      if (!isSystemServiceId(id)) {
        console.warn(`[system-services-store] Unknown service id "${id}", ignored`);
        continue;
      }
      this.services[id] = { ...config };
    }
  }

  list(): SystemServiceRecord[] {
    return SYSTEM_SERVICE_IDS.map((id) => ({ id, ...this.services[id] }));
  }

  get(id: SystemServiceId): SystemServiceRecord {
    return { id, ...this.services[id] };
  }

  async update(
    id: SystemServiceId,
    patch: SystemServicePatch,
  ): Promise<SystemServiceRecord> {
    const next: SystemServiceConfig = {
      ...this.services[id],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    serviceConfigSchema.parse(next);
    this.services[id] = next;
    await this.persist();
    return this.get(id);
  }

  async setEnabled(
    id: SystemServiceId,
    enabled: boolean,
  ): Promise<SystemServiceRecord> {
    return this.update(id, { enabled });
  }

  /** secretEnv 只存环境变量名;是否配置看部署侧环境变量是否非空。 */
  isSecretConfigured(
    secretEnv: string,
    env: NodeJS.ProcessEnv = process.env,
  ): boolean {
    if (!secretEnv) return false;
    return (env[secretEnv] ?? '').trim() !== '';
  }

  toView(record: SystemServiceRecord): SystemServiceView {
    return {
      ...record,
      secretConfigured: this.isSecretConfigured(record.secretEnv),
    };
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private async persist(): Promise<void> {
    if (!existsSync(DATA_DIR)) {
      mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${this.filePath}.${process.pid}.${randomUUID()}.tmp`;
    try {
      // 异步写入:配置写入不能阻塞 BFF 事件循环。
      await writeFile(tempFile, JSON.stringify(this.toFileData(), null, 2), 'utf-8');
      await rename(tempFile, this.filePath);
    } finally {
      await rm(tempFile, { force: true }).catch(() => {
        // 清理失败不改变写入结果,也不掩盖原始写入异常。
      });
    }
  }

  private toFileData(): { version: number; services: Record<string, SystemServiceConfig> } {
    return { version: 1, services: this.services };
  }
}

/** BFF 单例(启动时 load,路由读写同一份内存状态)。 */
export const systemServicesStore = new JSONFileSystemServicesStore();
