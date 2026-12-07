/**
 * unified-app-access §2.6:AgentUI「系统服务」配置路由。
 *
 * 路径映射(Vite rewrite 去掉 /api/bff):
 *   前端 /api/bff/system-services            → BFF /system-services
 *   前端 /api/bff/system-services/:id        → BFF /system-services/:id
 *
 * | 方法 | 路径 | 说明 |
 * |---|---|---|
 * | GET  | /system-services          | 列表 + 健康状态 + secretConfigured + canWrite |
 * | PUT  | /system-services/:id      | 更新参数(URL/认证方式/audience/超时/密钥环境变量名) |
 * | POST | /system-services/:id/enable  | 启用 |
 * | POST | /system-services/:id/disable | 停用 |
 * | POST | /system-services/:id/check   | 主动健康检查 |
 *
 * 鉴权:挂载点已由 index.ts 叠加 authMiddleware + authSessionMiddleware(要求已登录)。
 * 写操作额外要求 admin / owner;无法解析成员身份时:
 * - 企业版(authMode=intellect-enterprise)按 fail-closed 处理,写操作 403;
 * - 社区版没有 member 可解析,写操作要求部署级管理凭据
 *   (BFF_SYSTEM_SERVICES_ADMIN_TOKEN,调用方回显 X-System-Services-Admin-Token),
 *   默认只读 —— 服务地址是 SSRF 探测面,不能只凭「带了 cookie」放行。
 *
 * 安全:secretEnv 只存环境变量名;响应只回 secretConfigured,永不回显密钥值。
 * baseUrl 保存/启用前经 ssrf-guard 校验,并拒绝云元数据/链路本地地址。
 */

import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { getAuthSession } from '../middleware/auth-session';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import {
  consoleSystemServiceAuditSink,
  type SystemServiceAuditSink,
} from '../services/system-services-audit';
import { isUrlSafe, safeFetch } from '../services/ssrf-guard';
import {
  MAX_TIMEOUT_MS,
  MIN_TIMEOUT_MS,
  SYSTEM_SERVICE_AUTH_MODES,
  isSystemServiceId,
  systemServicesStore,
  type JSONFileSystemServicesStore,
  type SystemServiceId,
  type SystemServiceRecord,
} from '../services/system-services-store';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SystemServiceHealthStatus =
  | 'healthy'
  | 'reachable'
  | 'unhealthy'
  | 'unknown';

export interface SystemServiceHealth {
  status: SystemServiceHealthStatus;
  checkedAt: string | null;
  latencyMs: number | null;
  message: string | null;
}

export interface SystemServicesRouteOptions {
  store?: JSONFileSystemServicesStore;
  /** 注入探测器(单测用);缺省走 safeFetch。 */
  probe?: (service: SystemServiceRecord) => Promise<SystemServiceHealth>;
  now?: () => number;
  healthCacheTtlMs?: number;
  /** 配置变更审计出口；缺省写结构化单行日志。 */
  auditSink?: SystemServiceAuditSink;
}

interface Actor {
  canWrite: boolean;
  role: string | null;
  memberId: string | null;
}

const FORBIDDEN_MESSAGE = '系统服务配置仅允许管理员或所有者操作';
const DEFAULT_HEALTH_CACHE_TTL_MS = 30_000;
/** 健康探测超时上限:探测不得拖慢列表。 */
const PROBE_TIMEOUT_CAP_MS = 3_000;

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

const updateBodySchema = z.object({
  baseUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => v === '' || isHttpUrl(v), {
      message: 'baseUrl 必须是 http/https URL',
    })
    .optional(),
  authMode: z.enum(SYSTEM_SERVICE_AUTH_MODES).optional(),
  audience: z
    .string()
    .trim()
    .max(255)
    .refine((v) => v.length > 0, { message: 'audience 不能为空' })
    .optional(),
  timeoutMs: z
    .number()
    .int()
    .min(MIN_TIMEOUT_MS, { message: `timeoutMs 不能小于 ${MIN_TIMEOUT_MS}` })
    .max(MAX_TIMEOUT_MS, { message: `timeoutMs 不能大于 ${MAX_TIMEOUT_MS}` })
    .optional(),
  secretEnv: z
    .string()
    .trim()
    .max(128)
    .refine((v) => v === '' || /^[A-Z][A-Z0-9_]*$/.test(v), {
      message: 'secretEnv 必须是大写环境变量名(如 TEAM_SERVICE_TOKEN)',
    })
    .optional(),
});

function describeZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`)
    .join('; ');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function ok<T>(data: T, message = 'success') {
  return { code: 0, message, data };
}

function fail(code: number, message: string) {
  return { code, message, data: null };
}

function readServiceId(c: Context): SystemServiceId | null {
  const raw = c.req.param('id') ?? '';
  return isSystemServiceId(raw) ? raw : null;
}

function unknownServiceResponse(c: Context) {
  return c.json(
    fail(404, `Unknown system service: ${c.req.param('id')}`),
    404,
  );
}

/**
 * 社区版没有 member 概念,也没有可校验的会话端点:写操作必须由部署显式开启
 * (BFF_SYSTEM_SERVICES_ADMIN_TOKEN)且调用方回显该凭据,否则一律只读。
 * 只凭「带了一个 cookie」不能放行:本路由直接决定服务端去访问哪个地址。
 */
function communityAdminTokenOK(c: Context): boolean {
  const expected = process.env.BFF_SYSTEM_SERVICES_ADMIN_TOKEN?.trim() ?? '';
  if (!expected) return false;
  const provided = c.req.header('X-System-Services-Admin-Token') ?? '';
  if (provided.length !== expected.length) return false;
  // 粗粒度常量时间比较,避免本地计时侧信道
  let diff = 0;
  for (let i = 0; i < expected.length; i += 1) {
    diff |= provided.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * 元数据/链路本地地址:内网服务(private 网段)是正常部署形态,但云元数据端点
 * 属于凭据泄露面,任何部署都不允许把它配成「系统服务」。
 */
const BLOCKED_SERVICE_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.azure.internal',
  '100.100.100.200',
]);

function isBlockedServiceHost(baseUrl: string): boolean {
  try {
    return BLOCKED_SERVICE_HOSTS.has(new URL(baseUrl).hostname.toLowerCase());
  } catch {
    return true;
  }
}

/**
 * uid-signer 允许换取的 audience 白名单。
 *
 * 缺省值与现网 signer ConfigMap 的 `UID_SIGNER_ALLOWED_AUDIENCES` 一致;
 * 部署侧调整白名单时用同名环境变量覆盖,避免 BFF 与 signer 漂移。
 */
const DEFAULT_ALLOWED_UID_AUDIENCES = [
  'uid',
  'rag',
  'team',
  'kb-app',
  'dsl',
  'mem',
  'aistack',
  'aidevops',
] as const;

function allowedUidAudiences(): Set<string> {
  const raw = process.env.UID_SIGNER_ALLOWED_AUDIENCES?.trim();
  const values = raw
    ? raw
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    : [...DEFAULT_ALLOWED_UID_AUDIENCES];
  return new Set(values);
}

/**
 * `uid_assertion` 的 audience 必须是 signer 允许换取的 aud,否则调用期必然失败。
 * 非 uid 断言模式(service_token/casdoor_oidc)不受此约束。
 */
function uidAudienceSupported(authMode: string, audience: string): boolean {
  if (authMode !== 'uid_assertion' || !audience) return true;
  return allowedUidAudiences().has(audience);
}

/**
 * 本地开发解锁:现网 gateway 尚未提供团队级角色时,允许本机直接获得写权限。
 *
 * 仅当显式设置 `BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1`,且满足以下任一本地信号时生效:
 * - `NODE_ENV === 'development'`;
 * - `BFF_PUBLIC_ORIGIN` 的 host 为 localhost / 127.0.0.1 / ::1。
 *
 * 生产镜像未设置 NODE_ENV,因此不能只靠 `NODE_ENV !== 'production'` 判断,
 * 否则集群误配该变量会让任意登录成员获得管理员写权限。
 */
let localAdminWarned = false;
function isLocalOrigin(): boolean {
  const raw = process.env.BFF_PUBLIC_ORIGIN?.trim();
  if (!raw) return false;
  try {
    const hostname = new URL(raw).hostname.toLowerCase();
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '[::1]' ||
      hostname === '::1'
    );
  } catch {
    return false;
  }
}

function localAdminOverrideEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  if (process.env.BFF_SYSTEM_SERVICES_LOCAL_ADMIN !== '1') return false;
  if (process.env.NODE_ENV !== 'development' && !isLocalOrigin()) return false;
  if (!localAdminWarned) {
    localAdminWarned = true;
    console.warn(
      '[system-services] LOCAL ADMIN OVERRIDE enabled (BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1, local development only)',
    );
  }
  return true;
}

/**
 * 解析当前请求的写权限。
 * 企业版按 member 角色判定并 fail-closed;社区版要求部署级管理凭据。
 */
async function resolveActor(c: Context): Promise<Actor> {
  if (localAdminOverrideEnabled()) {
    return { canWrite: true, role: 'admin', memberId: 'local-admin' };
  }
  const session = getAuthSession(c);
  if (session?.authMode === 'intellect-enterprise') {
    // 企业版必须向 intellect-team 解析 member 角色;解析不到即不可写。
    const member = await resolveMemberInfoFromContext(c);
    if (!member) return { canWrite: false, role: null, memberId: null };
    return {
      // 全局 admin/owner,或任一所属 Team 的 owner/admin 均可写。
      canWrite:
        member.role === 'admin' ||
        member.role === 'owner' ||
        member.teamAdmin === true,
      role: member.role,
      memberId: member.memberId,
    };
  }
  // 社区版没有 member 概念,避免无意义的上游调用。
  return {
    canWrite: communityAdminTokenOK(c),
    role: null,
    memberId: 'community-admin',
  };
}

async function defaultProbe(
  service: SystemServiceRecord,
): Promise<SystemServiceHealth> {
  const checkedAt = new Date().toISOString();
  const startedAt = Date.now();
  try {
    const response = await safeFetch(service.baseUrl, {
      method: 'GET',
      timeoutMs: Math.min(service.timeoutMs, PROBE_TIMEOUT_CAP_MS),
    });
    const latencyMs = Date.now() - startedAt;
    // 只有 2xx 视为能力已验证;3xx/4xx 说明地址可达但登录/路径/能力未知
    // (401/403/404 常见于反向代理与服务差异),5xx 视为不健康。
    const status: SystemServiceHealthStatus =
      response.status < 300
        ? 'healthy'
        : response.status < 500
          ? 'reachable'
          : 'unhealthy';
    return {
      status,
      checkedAt,
      latencyMs,
      message:
        status === 'reachable'
          ? `HTTP ${response.status}（可达，能力未验证）`
          : `HTTP ${response.status}`,
    };
  } catch (err) {
    return {
      status: 'unhealthy',
      checkedAt,
      latencyMs: null,
      message: (err as Error).message,
    };
  }
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

export function createSystemServicesRoutes(
  options: SystemServicesRouteOptions = {},
) {
  const routes = new Hono();
  const store = options.store ?? systemServicesStore;
  const probe = options.probe ?? defaultProbe;
  const now = options.now ?? Date.now;
  const healthCacheTtlMs =
    options.healthCacheTtlMs ?? DEFAULT_HEALTH_CACHE_TTL_MS;
  const healthCache = new Map<
    SystemServiceId,
    { at: number; health: SystemServiceHealth }
  >();
  const audit = options.auditSink ?? consoleSystemServiceAuditSink;

  /** 健康检查失败不阻塞列表:异常一律折算为 unhealthy 状态。 */
  async function getHealth(
    service: SystemServiceRecord,
    force = false,
  ): Promise<SystemServiceHealth> {
    if (!service.enabled) {
      return {
        status: 'unknown',
        checkedAt: null,
        latencyMs: null,
        message: '服务未启用',
      };
    }
    if (!service.baseUrl) {
      return {
        status: 'unknown',
        checkedAt: null,
        latencyMs: null,
        message: 'baseUrl 未配置',
      };
    }
    const cached = healthCache.get(service.id);
    if (!force && cached && now() - cached.at < healthCacheTtlMs) {
      return cached.health;
    }
    let health: SystemServiceHealth;
    try {
      health = await probe(service);
    } catch (err) {
      health = {
        status: 'unhealthy',
        checkedAt: new Date().toISOString(),
        latencyMs: null,
        message: (err as Error).message,
      };
    }
    healthCache.set(service.id, { at: now(), health });
    return health;
  }

  routes.get('/system-services', async (c) => {
    const actor = await resolveActor(c);
    const services = await Promise.all(
      store.list().map(async (record) => ({
        ...store.toView(record),
        health: await getHealth(record),
      })),
    );
    c.header('Cache-Control', 'no-store');
    return c.json(
      ok({ services, canWrite: actor.canWrite, role: actor.role }),
    );
  });

  routes.put('/system-services/:id', async (c) => {
    const id = readServiceId(c);
    if (!id) return unknownServiceResponse(c);

    const actor = await resolveActor(c);
    if (!actor.canWrite) return c.json(fail(403, FORBIDDEN_MESSAGE), 403);

    const body = await c.req.json().catch(() => undefined);
    const parsed = updateBodySchema.safeParse(body);
    if (!parsed.success) {
      return c.json(fail(400, describeZodIssues(parsed.error)), 400);
    }
    const patch = parsed.data;

    if (patch.baseUrl) {
      if (isBlockedServiceHost(patch.baseUrl)) {
        return c.json(fail(400, 'baseUrl 指向被禁止的元数据/链路本地地址'), 400);
      }
      if (!(await isUrlSafe(patch.baseUrl))) {
        return c.json(fail(400, 'baseUrl 未通过 SSRF 校验'), 400);
      }
      patch.baseUrl = patch.baseUrl.replace(/\/+$/, '');
    }

    // enabled 是关键不变式:已启用的服务不允许被改成「没有地址 / 没有 audience」,
    // 否则健康检查永远 unknown,配置缺失要到调用期才暴露。
    const current = store.get(id);
    if (current.enabled) {
      if (!(patch.baseUrl ?? current.baseUrl)) {
        return c.json(fail(400, '服务已启用:请先停用再清空 baseUrl'), 400);
      }
      if (!(patch.audience ?? current.audience)) {
        return c.json(fail(400, '服务已启用:请先停用再清空 audience'), 400);
      }
    }

    // 能力校验:uid_assertion 的 audience 必须被 signer 白名单接受,
    // 否则保存成功但调用期必然 400/401。
    const effectiveAuthMode = patch.authMode ?? current.authMode;
    const effectiveAudience = patch.audience ?? current.audience;
    if (!uidAudienceSupported(effectiveAuthMode, effectiveAudience)) {
      return c.json(
        fail(
          400,
          `audience "${effectiveAudience}" 不在 uid-signer 允许列表内(${[...allowedUidAudiences()].join(',')})`,
        ),
        400,
      );
    }

    const record = await store.update(id, patch);
    healthCache.delete(id);
    audit({
      action: 'update',
      serviceId: id,
      actorRole: actor.role,
      actorMemberId: actor.memberId,
      fields: Object.keys(patch),
      at: new Date().toISOString(),
    });
    return c.json(ok({ service: store.toView(record) }, '系统服务配置已保存'));
  });

  routes.post('/system-services/:id/enable', async (c) => {
    const id = readServiceId(c);
    if (!id) return unknownServiceResponse(c);

    const actor = await resolveActor(c);
    if (!actor.canWrite) return c.json(fail(403, FORBIDDEN_MESSAGE), 403);

    const current = store.get(id);
    if (!current.baseUrl) {
      return c.json(fail(400, '请先配置 baseUrl 后再启用'), 400);
    }
    if (!isHttpUrl(current.baseUrl)) {
      return c.json(fail(400, 'baseUrl 必须是 http/https URL'), 400);
    }
    if (!current.audience) {
      return c.json(fail(400, '请先配置 audience 后再启用'), 400);
    }
    if (!uidAudienceSupported(current.authMode, current.audience)) {
      return c.json(
        fail(
          400,
          `audience "${current.audience}" 不在 uid-signer 允许列表内(${[...allowedUidAudiences()].join(',')})`,
        ),
        400,
      );
    }
    if (isBlockedServiceHost(current.baseUrl)) {
      return c.json(fail(400, 'baseUrl 指向被禁止的元数据/链路本地地址'), 400);
    }
    if (!(await isUrlSafe(current.baseUrl))) {
      return c.json(fail(400, 'baseUrl 未通过 SSRF 校验'), 400);
    }

    const record = await store.setEnabled(id, true);
    healthCache.delete(id);
    audit({
      action: 'enable',
      serviceId: id,
      actorRole: actor.role,
      actorMemberId: actor.memberId,
      at: new Date().toISOString(),
    });
    return c.json(ok({ service: store.toView(record) }, '系统服务已启用'));
  });

  routes.post('/system-services/:id/disable', async (c) => {
    const id = readServiceId(c);
    if (!id) return unknownServiceResponse(c);

    const actor = await resolveActor(c);
    if (!actor.canWrite) return c.json(fail(403, FORBIDDEN_MESSAGE), 403);

    const record = await store.setEnabled(id, false);
    healthCache.delete(id);
    audit({
      action: 'disable',
      serviceId: id,
      actorRole: actor.role,
      actorMemberId: actor.memberId,
      at: new Date().toISOString(),
    });
    return c.json(ok({ service: store.toView(record) }, '系统服务已停用'));
  });

  routes.post('/system-services/:id/check', async (c) => {
    const id = readServiceId(c);
    if (!id) return unknownServiceResponse(c);

    const actor = await resolveActor(c);
    if (!actor.canWrite) return c.json(fail(403, FORBIDDEN_MESSAGE), 403);

    const health = await getHealth(store.get(id), true);
    c.header('Cache-Control', 'no-store');
    return c.json(ok({ health }));
  });

  return routes;
}

export const systemServicesRoutes = createSystemServicesRoutes();
