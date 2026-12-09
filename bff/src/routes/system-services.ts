/**
 * unified-app-access §2.6:AgentUI「系统服务」配置路由。
 *
 * 路径映射(Vite rewrite 去掉 /api/bff):
 *   前端 /api/bff/system-services            → BFF /system-services
 *   前端 /api/bff/system-services/:id        → BFF /system-services/:id
 *
 * | 方法 | 路径 | 说明 |
 * |---|---|---|
 * | GET  | /system-services          | 列表 + 健康状态 + secretConfigured + canWrite + valueSource(+runtimeDeps 仅管理员) |
 * | PUT  | /system-services/:id      | 更新参数(URL/认证方式/audience/超时/密钥环境变量名/密钥值/运行时参数;revision 乐观锁) |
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
 * 配置中心 P1(方案 §15.1,评审 R1/R2/R5/R6 落地):
 * - PUT 支持 secretValue(写入 token-vault,只写不回显)/runtimeParams(白名单)/
 *   revision(乐观锁,冲突 409);
 * - 已接通调用面的参数变更先过**探测门**(活体探测,失败 422;force 可旁路并审计
 *   标注 unverified);
 * - 保存成功后同步失效 features 缓存与 aistack 代理配置缓存(评审 R6);
 * - GET 的 runtimeDeps(依赖明细)仅 canWrite 返回(评审 R3,不向普通成员暴露
 *   部署姿态细节);valueSource 全员可见(来源徽章)。
 *
 * 安全:secretEnv 只存环境变量名;密钥值只进 token-vault(加密落盘);响应只回
 * secretConfigured,永不回显密钥值。baseUrl 保存/启用前经 ssrf-guard 校验,
 * 并拒绝云元数据/链路本地地址。
 */

import { Hono, type Context } from 'hono';
import { z } from 'zod';

import { getAuthSession } from '../middleware/auth-session';
import { resolveMemberInfoFromContext } from '../services/member-id-resolver';
import { isUidEnabled, resetFeaturesCache } from '../services/features';
import { invalidateAistackRouteConfigCache } from './aistack';
import {
  consoleSystemServiceAuditSink,
  type SystemServiceAuditAction,
  type SystemServiceAuditEvent,
  type SystemServiceAuditSink,
} from '../services/system-services-audit';
import {
  clearUiSecret,
  getUiSecret,
  isRuntimeParamAllowed,
  resolveAistackSettings,
  setUiSecret,
  systemServiceSecretRef,
} from '../services/system-services-resolve';
import { isUrlSafe, safeFetch } from '../services/ssrf-guard';
import {
  MAX_TIMEOUT_MS,
  MIN_TIMEOUT_MS,
  SYSTEM_SERVICE_AUTH_MODES,
  RevisionConflictError,
  isSystemServiceId,
  systemServicesStore,
  type JSONFileSystemServicesStore,
  type SystemServiceId,
  type SystemServiceRecord,
} from '../services/system-services-store';
import type { ITokenVault } from '../services/token-vault';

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
  /** 注入探测器(单测用);缺省走 defaultProbe。 */
  gateProbe?: (service: SystemServiceRecord, apiKey: string) => Promise<GateProbeResult>;
  /** token-vault(P1 密钥落盘);缺省取 context 注入(index.ts 全局 middleware)。 */
  tokenVault?: ITokenVault;
  /** 写端点限流(CR-8);缺省 30 次/分钟/操作者,可用 BFF_SYSTEM_SERVICES_WRITE_RATE_LIMIT 覆盖上限。 */
  rateLimit?: { max: number; windowMs: number };
}

/** 探测门结果(R1/D9):通过才允许保存已接通调用面的参数变更。 */
export interface GateProbeResult {
  ok: boolean;
  /** 探测阶段标识,失败时随 422 返回,便于定位。 */
  stage: 'reachability' | 'authentication' | null;
  message: string;
}

interface Actor {
  canWrite: boolean;
  role: string | null;
  memberId: string | null;
}

const FORBIDDEN_MESSAGE = '系统服务配置仅允许管理员或所有者操作';
const DEFAULT_HEALTH_CACHE_TTL_MS = 30_000;

/** 限流上限的 env 覆盖(CR-8):非法值回落到默认 30,容错不阻塞启动。 */
function readRateLimitEnv(raw: string | undefined): number | undefined {
  const parsed = Number((raw ?? '').trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}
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
  // 配置中心 P1(评审 R2/R5):运行时参数(白名单键)、密钥值(只写不读)、乐观锁。
  runtimeParams: z.record(z.string(), z.string()).optional(),
  secretValue: z.string().max(512).optional(), // CR-8:收紧上限(API key 实际长度远低于此)
  revision: z
    .number()
    .int()
    .min(0, { message: 'revision 必须是非负整数' }),
  force: z.boolean().optional(),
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

// ---------------------------------------------------------------------------
// 配置中心 P1:来源徽章 / 依赖明细 / 探测门
// ---------------------------------------------------------------------------

type ValueSource = 'env' | 'ui' | 'default';

interface RuntimeDep {
  key: string;
  configured: boolean;
  source?: ValueSource;
  /**
   * 缺失影响提示的**稳定词条 key**(代码评审 CR-7:后端不发自然语言,
   * 前端按 applications.services.impact.<key> 词条化,支持双语)。
   */
  impactKey?: string;
}

/**
 * 逐参数生效来源(P1 仅 aistack;其余服务 P2 接通后补)。
 * 全员可见(评审 R3 只限制 runtimeDeps),支撑前端来源徽章。
 * store 由调用方显式传入(代码评审 CR-3:与路由注入 store 保持一致,避免
 * 测试/多实例场景下单例与注入实例漂移)。
 */
function computeValueSource(
  id: SystemServiceId,
  store: JSONFileSystemServicesStore,
): Record<string, ValueSource> {
  if (id !== 'aistack') return {};
  const resolved = resolveAistackSettings(process.env, store);
  return {
    AISTACK_BASE_URL: resolved.baseUrl.source,
    AISTACK_API_KEY: resolved.apiKey.source,
    AISTACK_ENABLED: resolved.enabled.source,
  };
}

/**
 * 依赖明细(评审 R3):**仅 canWrite 返回**,普通成员省略字段。
 * 缺失项带变量名级细节 + 影响提示,是「静默不可见」排障的解药(P0 目标)。
 */
function computeRuntimeDeps(
  id: SystemServiceId,
  store: JSONFileSystemServicesStore,
): RuntimeDep[] {
  if (id === 'aistack') {
    const resolved = resolveAistackSettings(process.env, store);
    const enabled = resolved.enabled.value.trim().toLowerCase() === 'true';
    return [
      {
        key: 'AISTACK_ENABLED',
        configured: enabled,
        source: resolved.enabled.source,
        impactKey: enabled ? undefined : 'aistackEnabledOff',
      },
      {
        key: 'AISTACK_BASE_URL',
        configured: resolved.baseUrl.value !== '',
        source: resolved.baseUrl.source,
        impactKey: resolved.baseUrl.value ? undefined : 'baseUrlMissing',
      },
      {
        key: 'AISTACK_API_KEY',
        configured: resolved.apiKey.value !== '',
        source: resolved.apiKey.source,
        impactKey:
          resolved.apiKey.value !== '' ? undefined : 'aistackApiKeyMissing',
      },
      {
        key: 'intellect-uid',
        configured: isUidEnabled(),
        impactKey: isUidEnabled() ? undefined : 'uidMissing',
      },
    ];
  }
  return [];
}

/**
 * 探测门(R1/D9):对 aistack 做活体探测——
 * GET `${baseUrl}/v1/models`(OpenAI 兼容端点)带 Bearer Key:
 * 2xx/3xx=通过;401/403=密钥被拒;404=端点未知(按通过处理,能力未验证);
 * 网络错误/5xx=不可达。仅用于保存闸门,不改变健康展示语义(defaultProbe)。
 */
async function defaultGateProbe(
  service: SystemServiceRecord,
  apiKey: string,
): Promise<GateProbeResult> {
  const baseUrl = service.baseUrl;
  if (!baseUrl) {
    return { ok: false, stage: 'reachability', message: 'baseUrl 未配置' };
  }
  try {
    const response = await safeFetch(`${baseUrl}/v1/models`, {
      method: 'GET',
      timeoutMs: Math.min(service.timeoutMs, PROBE_TIMEOUT_CAP_MS),
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
    });
    if (response.status < 300) {
      return { ok: true, stage: null, message: `HTTP ${response.status}` };
    }
    if (response.status < 500) {
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          stage: 'authentication',
          message: `密钥被上游拒绝(HTTP ${response.status})`,
        };
      }
      // 404 等:地址可达但端点形态未知——按通过处理,能力未验证。
      return {
        ok: true,
        stage: null,
        message: `HTTP ${response.status}(可达,端点能力未验证)`,
      };
    }
    return {
      ok: false,
      stage: 'reachability',
      message: `上游异常(HTTP ${response.status})`,
    };
  } catch (err) {
    return {
      ok: false,
      stage: 'reachability',
      message: `地址不可达:${(err as Error).message}`,
    };
  }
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
  const gateProbe = options.gateProbe ?? defaultGateProbe;
  // vault:index.ts 全局 middleware 已注入 context;测试可经 options 注入。
  const getVault = (c: Context): ITokenVault | undefined =>
    options.tokenVault ?? c.get('tokenVault' as never);

  // --- 写端点限流(CR-8):固定窗口按操作者计数,覆盖 PUT/enable/disable/check。
  // admin/owner-only 面上的滥用与爆破减速带;超限审计 rejected=rate_limited。
  const rateMax =
    options.rateLimit?.max ??
    readRateLimitEnv(process.env.BFF_SYSTEM_SERVICES_WRITE_RATE_LIMIT) ??
    30;
  const rateWindowMs = options.rateLimit?.windowMs ?? 60_000;
  const rateBuckets = new Map<
    string,
    { windowStart: number; count: number }
  >();
  function tryConsumeRateLimit(actorKey: string, nowMs: number): boolean {
    const bucket = rateBuckets.get(actorKey);
    if (!bucket || nowMs - bucket.windowStart >= rateWindowMs) {
      rateBuckets.set(actorKey, { windowStart: nowMs, count: 1 });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= rateMax;
  }

  /** 被拒绝尝试的审计出口(CR-4):与成功事件同一 sink,便于安全侧检索。 */
  function auditRejected(
    actor: Actor,
    id: SystemServiceId,
    action: SystemServiceAuditAction,
    rejected: SystemServiceAuditEvent['rejected'],
  ): void {
    audit({
      action,
      serviceId: id,
      actorRole: actor.role,
      actorMemberId: actor.memberId,
      rejected,
      at: new Date().toISOString(),
    });
  }

  /** 写端点公共守卫:403 审计 + 限流(429 审计)。返回 null=放行。 */
  async function guardWrite(
    c: Context,
    id: SystemServiceId,
    action: SystemServiceAuditAction,
  ): Promise<{ actor: Actor } | { response: Response }> {
    const actor = await resolveActor(c);
    if (!actor.canWrite) {
      auditRejected(actor, id, action, 'forbidden');
      return { response: c.json(fail(403, FORBIDDEN_MESSAGE), 403) };
    }
    const actorKey = actor.memberId ?? 'anonymous';
    if (!tryConsumeRateLimit(`${actorKey}:${action}`, now())) {
      auditRejected(actor, id, action, 'rate_limited');
      return {
        response: c.json(fail(429, '操作过于频繁,请稍后再试'), 429),
      };
    }
    return { actor };
  }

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
        valueSource: computeValueSource(record.id, store),
        // 评审 R3:依赖明细(含缺失变量名)仅管理员可见,普通成员省略字段。
        ...(actor.canWrite ? { runtimeDeps: computeRuntimeDeps(record.id, store) } : {}),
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

    const guard = await guardWrite(c, id, 'update');
    if ('response' in guard) return guard.response;
    const actor = guard.actor;

    const body = await c.req.json().catch(() => undefined);
    const parsed = updateBodySchema.safeParse(body);
    if (!parsed.success) {
      return c.json(fail(400, describeZodIssues(parsed.error)), 400);
    }
    const patch = parsed.data;
    const { revision: expectedRevision, force, secretValue, runtimeParams, ...legacyPatch } = patch;

    // 密钥 UI 化的范围约束(代码评审 CR-2):P1 仅 aistack 支持页面密钥,
    // 其他服务拒绝 secretValue,防止向未定义 ref 的服务写 vault(空 backendId 脏数据)。
    if (secretValue !== undefined && id !== 'aistack') {
      return c.json(
        fail(400, '该服务暂不支持页面密钥(当前仅 aistack 支持)'),
        400,
      );
    }

    // runtimeParams 白名单校验(评审 R2):键必须在白名单内,值按键类型校验。
    if (runtimeParams) {
      const illegal = Object.keys(runtimeParams).filter(
        (key) => !isRuntimeParamAllowed(id, key),
      );
      if (illegal.length > 0) {
        return c.json(
          fail(400, `runtimeParams 含不允许的键:${illegal.join(', ')}`),
          400,
        );
      }
      for (const [key, value] of Object.entries(runtimeParams)) {
        if (key === 'enabled' && !['true', 'false'].includes(value)) {
          return c.json(
            fail(400, `runtimeParams.${key} 只接受 'true' / 'false'`),
            400,
          );
        }
      }
    }

    if (legacyPatch.baseUrl) {
      if (isBlockedServiceHost(legacyPatch.baseUrl)) {
        return c.json(fail(400, 'baseUrl 指向被禁止的元数据/链路本地地址'), 400);
      }
      if (!(await isUrlSafe(legacyPatch.baseUrl))) {
        return c.json(fail(400, 'baseUrl 未通过 SSRF 校验'), 400);
      }
      legacyPatch.baseUrl = legacyPatch.baseUrl.replace(/\/+$/, '');
    }

    // enabled 是关键不变式:已启用的服务不允许被改成「没有地址 / 没有 audience」,
    // 否则健康检查永远 unknown,配置缺失要到调用期才暴露。
    const current = store.get(id);
    if (current.enabled) {
      if (!(legacyPatch.baseUrl ?? current.baseUrl)) {
        return c.json(fail(400, '服务已启用:请先停用再清空 baseUrl'), 400);
      }
      if (!(legacyPatch.audience ?? current.audience)) {
        return c.json(fail(400, '服务已启用:请先停用再清空 audience'), 400);
      }
    }

    // 能力校验:uid_assertion 的 audience 必须被 signer 白名单接受,
    // 否则保存成功但调用期必然 400/401。
    const effectiveAuthMode = legacyPatch.authMode ?? current.authMode;
    const effectiveAudience = legacyPatch.audience ?? current.audience;
    if (!uidAudienceSupported(effectiveAuthMode, effectiveAudience)) {
      return c.json(
        fail(
          400,
          `audience "${effectiveAudience}" 不在 uid-signer 允许列表内(${[...allowedUidAudiences()].join(',')})`,
        ),
        400,
      );
    }

    // --- 探测门前置:在 vault 写入**之前**抓取生效值投影 ---
    // (vault 写入会同步更新解析层内存镜像,之后再取 before 就是被污染的值,
    //  会导致 before/after 恒等、探测门永远不触发——评审 R1 的关键时序。)
    const beforeProjection =
      id === 'aistack' ? resolveAistackSettings(process.env, store) : null;

    // --- 密钥值写入 vault(P1,评审 D1):先写 vault 再落盘,失败回滚。 ---
    const vault = getVault(c);
    const secretChanging = secretValue !== undefined;
    const previousSecretValue = secretChanging
      ? getUiSecret(id as SystemServiceId)
      : undefined;
    const effectiveSecretRef =
      id === 'aistack' ? systemServiceSecretRef(id) : (current.secretRef ?? '');
    if (secretChanging && !vault) {
      return c.json(fail(503, 'Token Vault 未配置,无法保存服务密钥'), 503);
    }
    if (secretChanging && vault) {
      try {
        if (secretValue === '') {
          await vault.deleteCredentials(effectiveSecretRef);
          clearUiSecret(id as SystemServiceId);
        } else {
          await vault.setCredentials(effectiveSecretRef, {
            kind: 'bearer-token',
            token: secretValue ?? '',
          });
          setUiSecret(id as SystemServiceId, secretValue ?? '');
        }
      } catch (err) {
        return c.json(
          fail(503, `密钥写入失败:${(err as Error).message}`),
          503,
        );
      }
    }

    // --- 探测门(评审 R1/D9):已接通调用面的变更先活体探测,失败 422。 ---
    // 触发条件是「生效值真正变化」(base/key/enabled 投影前后对比),而非"提交里
    // 出现了某字段"——否则 timeout 等无关修改也会被探测阻塞。
    let unverified = false;
    let consumesCallPlane = false;
    if (id === 'aistack' && beforeProjection) {
      const before = beforeProjection;
      const afterBase =
        legacyPatch.baseUrl !== undefined
          ? legacyPatch.baseUrl
          : before.baseUrl.value;
      const afterKey =
        secretValue !== undefined ? secretValue : before.apiKey.value;
      const afterEnabledRaw =
        runtimeParams?.enabled ??
        (current.runtimeParams?.enabled ?? '');
      const afterEnabled = afterEnabledRaw === 'true';
      const beforeEnabled =
        before.enabled.value.trim().toLowerCase() === 'true';
      consumesCallPlane =
        afterBase !== before.baseUrl.value ||
        (afterKey !== before.apiKey.value && afterKey !== '') || // 清除密钥=能力递减,免探测
        afterEnabled !== beforeEnabled;
    }
    if (consumesCallPlane && beforeProjection) {
      const probeRecord: SystemServiceRecord = {
        ...current,
        ...legacyPatch,
        ...(runtimeParams ? { runtimeParams } : {}),
        baseUrl:
          legacyPatch.baseUrl !== undefined
            ? legacyPatch.baseUrl
            : beforeProjection.baseUrl.value || current.baseUrl,
      };
      const effectiveKey =
        secretValue !== undefined
          ? secretValue
          : beforeProjection.apiKey.value;
      const gate = await gateProbe(probeRecord, effectiveKey);
      if (!gate.ok && !force) {
        // 回滚 vault 写入,保持「未保存」语义。
        if (secretChanging && vault) {
          try {
            if (secretValue === '') {
              if (previousSecretValue !== undefined && previousSecretValue !== '') {
                await vault.setCredentials(effectiveSecretRef, {
                  kind: 'bearer-token',
                  token: previousSecretValue,
                });
                setUiSecret(id as SystemServiceId, previousSecretValue);
              }
            } else if (previousSecretValue !== undefined) {
              if (previousSecretValue !== '') {
                await vault.setCredentials(effectiveSecretRef, {
                  kind: 'bearer-token',
                  token: previousSecretValue,
                });
                setUiSecret(id as SystemServiceId, previousSecretValue);
              } else {
                await vault.deleteCredentials(effectiveSecretRef);
                clearUiSecret(id as SystemServiceId);
              }
            }
          } catch {
            // 回滚失败仅记录,不掩盖原始 422。
          }
        }
        auditRejected(actor, id, 'update', 'probe_failed');
        return c.json(
          fail(
            422,
            `连通性探测未通过(${gate.message})。确认要强行保存时请使用「仍要保存」。`,
          ),
          422,
        );
      }
      unverified = !gate.ok && force === true;
    }

    const storePatch = {
      ...legacyPatch,
      ...(runtimeParams !== undefined ? { runtimeParams } : {}),
      ...(secretChanging && id === 'aistack'
        ? { secretRef: secretValue === '' ? '' : effectiveSecretRef }
        : {}),
    };

    let record: SystemServiceRecord;
    try {
      record = await store.update(id, storePatch, expectedRevision);
    } catch (err) {
      if (err instanceof RevisionConflictError) {
        auditRejected(actor, id, 'update', 'revision_conflict');
        return c.json(fail(409, err.message), 409);
      }
      throw err;
    }
    healthCache.delete(id);
    // 失效三件套(评审 R6/D8):features 缓存 + kgProbeFailed + aistack 代理缓存。
    // uid 断言缓存:P1 注册表无 uid 字段,无需失效(P2 接通时在此补 invalidateUidAssertions)。
    resetFeaturesCache();
    invalidateAistackRouteConfigCache();
    audit({
      action: 'update',
      serviceId: id,
      actorRole: actor.role,
      actorMemberId: actor.memberId,
      fields: Object.keys(storePatch),
      ...(unverified ? { unverified } : {}),
      at: new Date().toISOString(),
    });
    return c.json(ok({ service: store.toView(record) }, '系统服务配置已保存'));
  });

  routes.post('/system-services/:id/enable', async (c) => {
    const id = readServiceId(c);
    if (!id) return unknownServiceResponse(c);

    const guard = await guardWrite(c, id, 'enable');
    if ('response' in guard) return guard.response;
    const actor = guard.actor;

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

    // 启用探测门(代码评审 CR-1,方案 §6/D9):已接通调用面的服务启用前对
    // **当前生效配置**做活体探测;失败 422,显式 force(body `{force:true}`)
    // 旁路并审计标注 unverified。
    const enableForce =
      ((await c.req.json().catch(() => undefined)) as
        | { force?: boolean }
        | undefined)?.force === true;
    let enableUnverified = false;
    if (id === 'aistack') {
      const effective = resolveAistackSettings(process.env, store);
      const gate = await gateProbe(
        { ...current, baseUrl: effective.baseUrl.value || current.baseUrl },
        effective.apiKey.value,
      );
      if (!gate.ok && !enableForce) {
        auditRejected(actor, id, 'enable', 'probe_failed');
        return c.json(
          fail(
            422,
            `连通性探测未通过(${gate.message})。确认要强行启用时请再次切换开关。`,
          ),
          422,
        );
      }
      enableUnverified = !gate.ok;
    }

    const record = await store.setEnabled(id, true);
    healthCache.delete(id);
    audit({
      action: 'enable',
      serviceId: id,
      actorRole: actor.role,
      actorMemberId: actor.memberId,
      ...(enableUnverified ? { unverified: true } : {}),
      at: new Date().toISOString(),
    });
    return c.json(ok({ service: store.toView(record) }, '系统服务已启用'));
  });

  routes.post('/system-services/:id/disable', async (c) => {
    const id = readServiceId(c);
    if (!id) return unknownServiceResponse(c);

    const guard = await guardWrite(c, id, 'disable');
    if ('response' in guard) return guard.response;
    const actor = guard.actor;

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

    const guard = await guardWrite(c, id, 'check');
    if ('response' in guard) return guard.response;
    const actor = guard.actor;

    const health = await getHealth(store.get(id), true);
    c.header('Cache-Control', 'no-store');
    return c.json(ok({ health }));
  });

  return routes;
}

export const systemServicesRoutes = createSystemServicesRoutes();
