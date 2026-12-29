// Multi-Harness P0 Phase 5 (US3):BackendStore 实现。
// Constitution Principle V (Tenant Isolation) + Principle III (Canvas Hard-Bound)。
// 维护 BffTenant 实体与后端绑定关系,只存绑定 refs,不存 Team/Project/Member。
// setCanvasBinding 强制校验 canvasBackendId 对应的 HarnessBackend.type 必须是 'intellect-rag'。
// 认证模式不在此存储:由主后端类型推导(services/auth-mode.ts),旧文件里的 authMode 字段被剥离。

import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { BffTenant, BackendStore, HarnessBackendConfig, HarnessStore } from '../types';
import { authModeForBackendType } from './auth-mode';
import {
  TenantNotFoundError,
  BackendNotConfiguredError,
  InvalidCanvasBackendError,
} from './adapter-registry-errors';

// ---------------------------------------------------------------------------
// File paths
// ---------------------------------------------------------------------------

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = resolve(__dirname, '../../data');
const TENANTS_FILE = resolve(DATA_DIR, 'bff-tenants.json');

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

// authMode 已从 schema 移除:旧文件里的该字段在 zod 解析时被剥离,认证模式一律由主后端类型推导。
const tenantSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  intellectTenantId: z.string().optional(),
  intellectProjectId: z.string().optional(),
  intellectBackendId: z.string().min(1),
  canvasBackendId: z.string().optional(),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});

const tenantsFileSchema = z.object({
  tenants: z.array(tenantSchema),
});

// ---------------------------------------------------------------------------
// JSONFileBackendStore
// ---------------------------------------------------------------------------

export class JSONFileBackendStore implements BackendStore {
  private tenants: BffTenant[] = [];
  // 因 token 未就绪而被跳过的 tenant(token 补齐后需重启 BFF 重新 load 恢复)。
  // 供运维查询降级状态,避免"静默租户丢失"。
  private skippedTenants: BffTenant[] = [];

  constructor(private readonly harnessStore: HarnessStore) {}

  async load(): Promise<void> {
    this.skippedTenants = [];
    // JSON 不存在:返回空数组
    if (!existsSync(TENANTS_FILE)) {
      console.warn(
        `[backend-store] Tenants file not found: ${TENANTS_FILE}, loading empty tenant list`,
      );
      this.tenants = [];
      return;
    }

    const raw = readFileSync(TENANTS_FILE, 'utf-8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      console.error(
        `[backend-store] Failed to parse JSON: ${(err as Error).message}, loading empty list`,
      );
      this.tenants = [];
      return;
    }

    const validationResult = tenantsFileSchema.safeParse(parsed);
    if (!validationResult.success) {
      console.error(
        `[backend-store] Invalid tenants schema: ${validationResult.error.message}, loading empty list`,
      );
      this.tenants = [];
      return;
    }

    // 校验每个 tenant 的绑定关系
    // 遗留 authMode 字段已随 schema 移除被剥离;这里从原始 JSON 取回它的值,
    // 仅用于在它与主后端类型推导结果不一致时告警一次(认证模式由后者决定)。
    const rawTenants = Array.isArray((parsed as { tenants?: unknown }).tenants)
      ? (parsed as { tenants: Array<Record<string, unknown>> }).tenants
      : [];
    const loaded: BffTenant[] = [];
    for (const [index, tenant] of validationResult.data.tenants.entries()) {
      // 校验 intellectBackendId 存在
      const mainBackend = this.harnessStore.get(tenant.intellectBackendId);
      if (!mainBackend) {
        // 区分两种失败:
        // (a) 配置完全不存在(引用错误)→ 抛错,数据完整性问题需人工介入
        // (b) 配置存在但 token 未就绪(env var 未设置)→ warn + 跳过该 tenant,不崩溃
        //     这样在 fixture 残留或 token 暂时缺失场景下 BFF 仍能启动,前端可走 wizard 重新配置
        if (this.isBackendConfigured(tenant.intellectBackendId)) {
          console.warn(
            `[backend-store] Tenant "${tenant.id}" skipped: backend "${tenant.intellectBackendId}" config exists but token not ready, will be re-evaluated on next load`,
          );
          this.skippedTenants.push(tenant as BffTenant);
          continue;
        }
        // 校验失败:抛出明确错误(不静默,spec.md Edge Cases)
        throw new BackendNotConfiguredError(tenant.intellectBackendId);
      }

      // 旧文件可能还带着单独存储的 authMode(2026-12-26 生产事故中漂移就靠它残留)。
      // 一律以主后端类型推导为准,不一致时告警提示运维;字段本身已剥离,不会再写回。
      const legacyAuthMode = rawTenants[index]?.authMode;
      if (legacyAuthMode !== undefined) {
        const derived = authModeForBackendType(mainBackend.type);
        if (legacyAuthMode !== derived) {
          console.warn(
            `[backend-store] Tenant "${tenant.id}" 忽略遗留 authMode="${String(legacyAuthMode)}":认证模式由主后端 "${tenant.intellectBackendId}" 的类型推导为 "${derived}",该字段下次写入时自动移除`,
          );
        }
      }

      // 校验 canvasBackendId(若设置)对应 backend.type === 'intellect-rag' (Constitution Principle III)
      if (tenant.canvasBackendId) {
        const canvasBackend = this.harnessStore.get(tenant.canvasBackendId);
        if (!canvasBackend) {
          // canvasBackendId 同样区分配置不存在 vs token 未就绪
          if (this.isBackendConfigured(tenant.canvasBackendId)) {
            console.warn(
              `[backend-store] Tenant "${tenant.id}" skipped: canvas backend "${tenant.canvasBackendId}" config exists but token not ready`,
            );
            this.skippedTenants.push(tenant as BffTenant);
            continue;
          }
          throw new BackendNotConfiguredError(tenant.canvasBackendId);
        }
        if (canvasBackend.type !== 'intellect-rag') {
          throw new InvalidCanvasBackendError(tenant.id, tenant.canvasBackendId, canvasBackend.type);
        }
      }

      loaded.push(tenant as BffTenant);
      console.debug(`[backend-store] Loaded tenant: ${tenant.id} (backend: ${tenant.intellectBackendId})`);
    }

    this.tenants = loaded;
  }

  /**
   * 列出因 token 未就绪而被跳过的 tenant(供运维查询降级状态)。
   * token 补齐后需重启 BFF 重新 load 恢复。
   */
  listSkippedTenants(): BffTenant[] {
    return this.skippedTenants;
  }

  /**
   * 判断 backend 配置是否存在于 harnessStore(无论 token 是否就绪)。
   * 用于区分"引用完全不存在"(数据完整性错误,需抛错)与
   * "配置存在但 token 未就绪"(可恢复,跳过即可)两种场景。
   *
   * 优先用 listConfigs()(含 token 未就绪的配置);若 harnessStore 未实现
   * listConfigs 或返回空,则 fallback 到 list()(token 就绪的 backend)。
   */
  private isBackendConfigured(backendId: string): boolean {
    const store = this.harnessStore as HarnessStore & {
      listConfigs?: () => HarnessBackendConfig[];
    };
    if (typeof store.listConfigs === 'function') {
      const configs = store.listConfigs();
      if (configs.length > 0) {
        return configs.some((c) => c.id === backendId);
      }
    }
    // fallback:listConfigs 未实现或为空,用 list() 检查 token 就绪的 backend
    return this.harnessStore.list().some((b) => b.id === backendId);
  }

  async createBackend(
    name: string,
    intellectBackendId: string,
    intellectTenantId?: string,
    tenantId?: string,
  ): Promise<BffTenant> {
    // 校验 backendId 配置存在(不要求 token 就绪,wizard 刚创建的 backend 可能 token 未设置)
    if (!this.isBackendConfigured(intellectBackendId)) {
      throw new BackendNotConfiguredError(intellectBackendId);
    }

    const now = new Date().toISOString();
    const tenant: BffTenant = {
      id: tenantId ?? randomUUID(),
      name,
      intellectTenantId,
      intellectBackendId,
      createdAt: now,
      updatedAt: now,
    };

    this.tenants.push(tenant);
    await this.persist();
    return tenant;
  }

  getBackend(tenantId: string): BffTenant | undefined {
    return this.tenants.find((t) => t.id === tenantId);
  }

  listBackends(): BffTenant[] {
    return this.tenants;
  }

  async setHarnessBinding(tenantId: string, backendId: string): Promise<void> {
    const tenant = this.getBackend(tenantId);
    if (!tenant) {
      throw new TenantNotFoundError(tenantId);
    }
    const backend = this.harnessStore.get(backendId);
    if (!backend) {
      throw new BackendNotConfiguredError(backendId);
    }
    tenant.intellectBackendId = backendId;
    tenant.updatedAt = new Date().toISOString();
    await this.persist();
  }

  getHarnessBinding(tenantId: string): string | undefined {
    return this.getBackend(tenantId)?.intellectBackendId;
  }

  async setIntellectBinding(
    tenantId: string,
    intellectTenantId: string | undefined,
    intellectProjectId?: string,
  ): Promise<void> {
    const tenant = this.getBackend(tenantId);
    if (!tenant) {
      throw new TenantNotFoundError(tenantId);
    }
    // intellectTenantId 为 undefined 时清除绑定(回退缺省),为 "0" 也表示缺省
    tenant.intellectTenantId = intellectTenantId || '0';
    // intellectProjectId 为 undefined/空字符串时清除 project 绑定
    if (intellectProjectId) {
      tenant.intellectProjectId = intellectProjectId;
    } else {
      delete tenant.intellectProjectId;
    }
    tenant.updatedAt = new Date().toISOString();
    await this.persist();
  }

  getIntellectTeamId(tenantId: string): string | undefined {
    const tenant = this.getBackend(tenantId);
    if (!tenant?.intellectTenantId || tenant.intellectTenantId === '0') {
      return undefined;
    }
    return tenant.intellectTenantId;
  }

  getIntellectProjectId(tenantId: string): string | undefined {
    return this.getBackend(tenantId)?.intellectProjectId;
  }

  async setCanvasBinding(tenantId: string, backendId: string): Promise<void> {
    const tenant = this.getBackend(tenantId);
    if (!tenant) {
      throw new TenantNotFoundError(tenantId);
    }
    const backend = this.harnessStore.get(backendId);
    if (!backend) {
      throw new BackendNotConfiguredError(backendId);
    }
    // Constitution Principle III 强制校验:canvasBackendId 必须是 intellect-rag 类型
    if (backend.type !== 'intellect-rag') {
      throw new InvalidCanvasBackendError(tenantId, backendId, backend.type);
    }
    const previousCanvasBackendId = tenant.canvasBackendId;
    const previousUpdatedAt = tenant.updatedAt;
    tenant.canvasBackendId = backendId;
    tenant.updatedAt = new Date().toISOString();
    try {
      await this.persist();
    } catch (err) {
      tenant.canvasBackendId = previousCanvasBackendId;
      tenant.updatedAt = previousUpdatedAt;
      throw err;
    }
  }

  getCanvasBinding(tenantId: string): string | undefined {
    return this.getBackend(tenantId)?.canvasBackendId;
  }

  // -----------------------------------------------------------------------
  // Private helpers
  // -----------------------------------------------------------------------

  private async persist(): Promise<void> {
    const data = { tenants: this.tenants };
    if (!existsSync(DATA_DIR)) {
      mkdirSync(DATA_DIR, { recursive: true });
    }
    const tempFile = `${TENANTS_FILE}.${process.pid}.${randomUUID()}.tmp`;
    try {
      writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf-8');
      renameSync(tempFile, TENANTS_FILE);
    } finally {
      try {
        rmSync(tempFile, { force: true });
      } catch {
        // 清理失败不改变写入结果,也不掩盖原始写入异常。
      }
    }
  }
}
