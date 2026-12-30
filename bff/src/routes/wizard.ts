// spec-010 v8 B-3: Wizard 路由 — 首次安装向导。
// Constitution Principle I (BFF-Mediated Frontend): 前端经 BFF Wizard 路由完成首次配置。
// Constitution Token Security: 请求可含 token 明文(经 HTTPS 传输),
//   响应不含 token 明文,只含 adminTokenEnvVar 引用 + envSnippet。
//
// 路径映射(Vite rewrite 去掉 /api/bff):
//   前端 /api/bff/admin/wizard/status        → BFF /admin/wizard/status
//   前端 /api/bff/admin/wizard/backend-types  → BFF /admin/wizard/backend-types
//   前端 /api/bff/admin/wizard/probe          → BFF /admin/wizard/probe
//   前端 /api/bff/admin/wizard/setup          → BFF /admin/wizard/setup
//
// 鉴权(B1 修复):
// - /admin/wizard/status        公开(authMiddleware.publicPrefixes)
// - /admin/wizard/backend-types 公开(authMiddleware.publicPrefixes)
// - /admin/wizard/probe         公开(authMiddleware.publicPrefixes,SSRF 防护 + IP 速率限制)
// - /admin/wizard/setup         admin OR bootstrap token(wizardSetupAuth 中间件;
//                               方案 A 下 admin 凭据须为经 checkImtSession 真实校验的 imt cookie)
// 非租户隔离:Wizard 是运维全局操作,无 backendContextMiddleware。

import { Hono, type Context } from 'hono';
import { getCookie } from 'hono/cookie';
import type { IAdapterRegistry } from '../services/adapter-registry-types';
import { resolveAuthMode } from '../services/auth-mode';
import { BootstrapTokenManager } from '../services/bootstrap-token';
import { endpointRejectReason } from '../services/endpoint-guard';
import { isFirstInstallBootstrap } from '../services/first-install';
import { resolveMemberInfo } from '../services/member-id-resolver';
import {
  isUrlSafe,
  safeFetch,
  SSRF_PRIVATE_IP_HINT,
} from '../services/ssrf-guard';
import {
  fetchTenantInfo,
  validateTenantConfigs,
} from '../services/tenant-validator';
import type { ITokenVault } from '../services/token-vault';
import type { BackendStore, HarnessStore } from '../types/stores';
// wizard-sso(P2):渠道拉取与 SSO 配置加载(仅结构校验用;https 强制仍由 sso-config 启动 fail-fast 裁决)
import { loadSsoConfig } from '../services/sso-config';
import { getLoginProviders } from '../services/sso-providers';
// 2026-12-03：SSO 模式下把配置真正落盘到运行时 sso-config.json，
// 否则登录页拿不到渠道（详见下方 setup 里的注释）。
import {
  checkImtSession,
  isImtSessionRevoked,
} from '../middleware/imt-session-guard';
import { writeSsoRuntimeConfig } from '../services/sso-store';
import { isImtCanvasAgentsEnabled } from '../utils/feature-flags';

/** §9 S2:写入 envSnippet / 白名单前仅允许安全 provider id(防换行注入 .env) */
const SSO_PROVIDER_ID_RE = /^[a-zA-Z0-9_-]+$/;
/** SSO 模式自动登记企业后端时使用的默认名称(backendId = intellect-enterprise-default) */
const SSO_DEFAULT_BACKEND_NAME = 'Intellect Enterprise Default';

export function sanitizeSsoProviderIds(ids: string[]): {
  ok: string[];
  rejected: string[];
} {
  const ok: string[] = [];
  const rejected: string[] = [];
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (!id) continue;
    if (SSO_PROVIDER_ID_RE.test(id)) ok.push(id);
    else rejected.push(id);
  }
  return { ok, rejected };
}
// wizard-ent-sso-mode v1.4(§12 R-2):SSO 前置状态检测抽到共享服务,
// 供本路由(deprecated enterprise-sso 验证分支)与 sso-admin(?check=1)复用
import {
  GATEWAY_BASE_HINT,
  TENANT_ID_RE,
  verifyEnterpriseSso,
  verifySsoLoginFlow,
} from '../services/enterprise-sso-check';
import { AUTH_COOKIE_NAME } from '../types/auth';
import type { BackendType, HarnessBackendConfig } from '../types/harness';
import type { HarnessStoreListConfigs } from '../types/harness-admin';
import type {
  WizardBackendTypeOption,
  WizardBackendTypesResponse,
  WizardProbeRequest,
  WizardProbeResponse,
  WizardSetupCheck,
  WizardSetupProfile,
  WizardSetupRequest,
  WizardSetupResponse,
  WizardSsoProvidersResponse,
  WizardStatusResponse,
} from '../types/wizard';

interface WizardVariables {
  harnessStore: HarnessStore;
  backendStore: BackendStore;
  adapterRegistry: IAdapterRegistry;
  tokenVault?: ITokenVault;
  bootstrapTokenManager: BootstrapTokenManager;
}

export const wizardRoutes = new Hono<{ Variables: WizardVariables }>();

// 共享 BootstrapTokenManager 实例(与 index.ts 共用)
// index.ts 通过 c.set 注入;此处保留兜底实例,供单元测试独立运行
const DEFAULT_BOOTSTRAP_MANAGER = new BootstrapTokenManager();

// ---------------------------------------------------------------------------
// Backend type options (shared by /backend-types and /setup)
// ---------------------------------------------------------------------------

const ENTERPRISE_CAPABILITIES = {
  canvas: true,
  knowledgeBase: true,
  memory: true,
  mcp: true,
  multiTenant: true,
  modelManagement: true,
} as const;

const BACKEND_TYPE_OPTIONS: WizardBackendTypeOption[] = [
  // wizard-ent-sso-mode:企业双卡(2026-11-26 命名调整)——
  // enterprise-sso 走统一认证;enterprise-non-sso 覆盖密码/邮箱/服务密钥等方式。
  // enterprise-password 作为 deprecated 别名仍在入口归一化,历史请求不 400。
  // D-02/X-01(P1):kag 已从向导选项下架;类型联合与 Adapter 保留。
  // §14 恢复:enterprise-sso 卡回归,首装即可配置统一认证(写入同一份 sso-config.json)。
  {
    optionId: 'enterprise-sso',
    type: 'intellect-enterprise',
    setupProfile: 'enterprise-sso',
    label: 'Intellect Enterprise (SSO)',
    description:
      'Unified authentication (SSO) sign-in; teams/projects with multi-tenancy',
    defaultEndpoint: 'http://localhost:9091',
    capabilities: { ...ENTERPRISE_CAPABILITIES },
    credentialKind: 'bearer-token',
  },
  {
    optionId: 'enterprise-non-sso',
    type: 'intellect-enterprise',
    setupProfile: 'enterprise-non-sso',
    label: 'Intellect Enterprise (Non-SSO)',
    description:
      'Member password/email sign-in; teams/projects with multi-tenancy',
    defaultEndpoint: 'http://localhost:9091',
    capabilities: { ...ENTERPRISE_CAPABILITIES },
    credentialKind: 'bearer-token',
  },
  // intellect-rag 不作为独立向导类型:它是 intellect-enterprise 的 RAG 插件。
  {
    optionId: 'intellect-community',
    type: 'intellect-community',
    label: 'Intellect Community',
    description: 'Pure Agent runtime (OpenAI-compatible)',
    defaultEndpoint: 'http://localhost:9091',
    capabilities: {
      canvas: false,
      knowledgeBase: false,
      memory: false,
      mcp: false,
      multiTenant: false,
      modelManagement: false,
    },
    credentialKind: 'bearer-token',
  },
  {
    optionId: 'hermes',
    type: 'hermes',
    label: 'HERMES',
    description: 'HERMES protocol backend',
    defaultEndpoint: 'http://localhost:9091',
    capabilities: {
      canvas: false,
      knowledgeBase: false,
      memory: true,
      mcp: true,
      multiTenant: false,
      modelManagement: false,
    },
    credentialKind: 'bearer-token',
  },
  {
    optionId: 'agent-scope',
    type: 'agent-scope',
    label: 'AgentScope',
    description: 'AgentScope multi-agent framework',
    defaultEndpoint: 'http://localhost:5000',
    capabilities: {
      canvas: false,
      knowledgeBase: false,
      memory: true,
      mcp: true,
      multiTenant: false,
      modelManagement: false,
    },
    credentialKind: 'bearer-token',
  },
];

// P3(wizard-sso):RAG 不再以"伴生插件"形态在向导创建。RAG 与登录链路解耦,
// 不阻塞首装;enterprise 首装后由管理端(PUT /admin/harness-backends/:id needsCreate
// 分支)补配,capabilities 端点对未绑定 RAG 的租户自动降级(capabilities.ts L119-129)。
// intellect-rag 仍不是独立向导类型(setup 保留显式拒绝,给出可读文案)。

/**
 * 向导选项查找。企业双卡:`enterprise-sso` / `enterprise-non-sso`;
 * `enterprise-password` 为 deprecated 别名,归一化后再查找。
 */
function getWizardOption(
  type: BackendType,
  setupProfile?: WizardSetupProfile,
): WizardBackendTypeOption | undefined {
  const normalized =
    setupProfile === 'enterprise-password'
      ? 'enterprise-non-sso'
      : setupProfile;
  const profile =
    type === 'intellect-enterprise'
      ? (normalized ?? 'enterprise-non-sso')
      : undefined;
  const exact = BACKEND_TYPE_OPTIONS.find(
    (o) =>
      o.type === type &&
      (o.type !== 'intellect-enterprise' || o.setupProfile === profile),
  );
  if (exact || type !== 'intellect-enterprise') return exact;
  // 未知 profile 一律回退非 SSO 卡,避免把未知/旧值当成 SSO(§14.1)。
  return BACKEND_TYPE_OPTIONS.find(
    (o) =>
      o.type === 'intellect-enterprise' &&
      o.setupProfile === 'enterprise-non-sso',
  );
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getStore(c: Context): HarnessStore & HarnessStoreListConfigs {
  const store = c.get('harnessStore');
  return store as HarnessStore & HarnessStoreListConfigs;
}

// ---------------------------------------------------------------------------
// GET /admin/wizard/status — Wizard 状态
// ---------------------------------------------------------------------------

wizardRoutes.get('/admin/wizard/status', (c) => {
  const store = getStore(c);
  // 修复:以"就绪后端"(token 已加载)为准判断 needsSetup,而非 listConfigs()(含 token 未就绪的纯配置条目)。
  // 这样当 harness-backends.json 残留配置但对应 env var 未设置时,仍能正确触发向导,
  // 避免出现"Backend 实际未配置却进入登录页"的逻辑错误。
  const readyBackends = store.list();
  const needsSetup = readyBackends.length === 0;
  // wizard-ent-sso-mode v1.3 D5:按"全部配置"判断是否已有企业后端(含 token 未就绪的),
  // 供向导在"新增后端"场景隐藏 SSO 模式卡
  const hasEnterpriseBackend = (store.listConfigs?.() ?? []).some(
    (cfg) => cfg.type === 'intellect-enterprise',
  );
  return c.json({
    needsSetup,
    bootstrapEnabled: process.env.BOOTSTRAP_ENABLED !== 'false',
    backendCount: readyBackends.length,
    hasEnterpriseBackend,
  } satisfies WizardStatusResponse);
});

// ---------------------------------------------------------------------------
// GET /admin/wizard/backend-types — 可用后端类型列表
// ---------------------------------------------------------------------------

wizardRoutes.get('/admin/wizard/backend-types', (c) => {
  return c.json({
    options: BACKEND_TYPE_OPTIONS,
  } satisfies WizardBackendTypesResponse);
});

// ---------------------------------------------------------------------------
// GET /admin/wizard/sso/providers — 拉取网关已配置的 SSO 登录渠道(wizard-sso P2)
// 公开端点(与 probe 同级防护):SSRF 预校验 + IP 限流 + 超时控制。
// 评审 R2:响应字段裁剪为 id/displayName/icon —— clientId/authorizeUrl/scopes
// 仅由 BFF 内部构造授权 URL 使用,不向浏览器透出。
// ---------------------------------------------------------------------------
wizardRoutes.get('/admin/wizard/sso/providers', async (c) => {
  const endpoint = (c.req.query('endpoint') ?? '').trim();
  if (!endpoint) {
    return c.json(
      {
        providers: [],
        misconfigured: [],
        error: 'endpoint is required',
      } satisfies WizardSsoProvidersResponse,
      400,
    );
  }

  // 4.4.29：探测目标必须过服务端 endpoint 策略（白名单/私网拒绝），不接受任意 endpoint 出网。
  const rejectReason = await endpointRejectReason(endpoint);
  if (rejectReason) {
    return c.json(
      {
        providers: [],
        misconfigured: [],
        error: rejectReason,
      } satisfies WizardSsoProvidersResponse,
      400,
    );
  }

  const clientIp = getClientIp(c);
  if (!checkProbeRateLimit(clientIp)) {
    return c.json(
      {
        providers: [],
        misconfigured: [],
        error: '请求过于频繁,请稍后再试',
      } satisfies WizardSsoProvidersResponse,
      429,
    );
  }

  const safe = await isUrlSafe(endpoint);
  if (!safe) {
    return c.json(
      {
        providers: [],
        misconfigured: [],
        error: `URL 不安全(可能指向私有 IP)。${SSRF_PRIVATE_IP_HINT}`,
      } satisfies WizardSsoProvidersResponse,
      400,
    );
  }

  try {
    // tenantId 仅作 sso-providers 缓存键;向导探测态与具体租户无关
    const selection = await getLoginProviders(
      endpoint.replace(/\/$/, ''),
      'wizard-probe',
      loadSsoConfig(),
    );
    return c.json({
      providers: selection.providers.map((p) => ({
        id: p.id,
        displayName: p.displayName,
        icon: p.icon,
      })),
      misconfigured: selection.misconfigured,
    } satisfies WizardSsoProvidersResponse);
  } catch (err) {
    console.error(
      '[wizard] sso providers fetch failed:',
      (err as Error).message,
    );
    return c.json(
      {
        providers: [],
        misconfigured: [],
        error: '统一认证服务不可达,请稍后再试',
      } satisfies WizardSsoProvidersResponse,
      502,
    );
  }
});

// ---------------------------------------------------------------------------
// probe 速率限制(公开端点防护)
// 基于 IP 的滑动窗口限流,避免被滥用探测公网目标可达性。
// BFF 单实例部署下使用内存 Map 即可;多实例需替换为 Redis。
// ---------------------------------------------------------------------------
const PROBE_RATE_LIMIT = 10; // 每分钟最多 10 次
const PROBE_RATE_WINDOW_MS = 60 * 1000;
const probeRateMap = new Map<string, { count: number; resetAt: number }>();

function checkProbeRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const entry = probeRateMap.get(clientIp);
  if (!entry || now > entry.resetAt) {
    probeRateMap.set(clientIp, {
      count: 1,
      resetAt: now + PROBE_RATE_WINDOW_MS,
    });
    return true;
  }
  if (entry.count >= PROBE_RATE_LIMIT) {
    return false;
  }
  entry.count++;
  return true;
}

function getClientIp(c: Context): string {
  // X-Forwarded-For / X-Real-IP 可被客户端伪造,直连形态下用作限流键
  // 等于允许轮换头绕过限流;仅在显式声明前置可信反代(nginx)时采用。
  if (process.env.BFF_TRUST_PROXY === 'true') {
    const forwarded = c.req.header('x-forwarded-for');
    if (forwarded) {
      return forwarded.split(',')[0].trim();
    }
    return c.req.header('x-real-ip') || 'unknown';
  }
  // @hono/node-server 注入的原始 socket 地址,客户端不可伪造
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } };
  return env?.incoming?.socket?.remoteAddress ?? 'unknown';
}

// ---------------------------------------------------------------------------
// wizard-ent-sso-mode:SSO 前置状态检测已抽至 services/enterprise-sso-check.ts
// (v1.4 §12 R-2)——本路由仅保留 deprecated enterprise-sso 探测分支的调用点。
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// POST /admin/wizard/probe — 探测后端连接
// 公开端点(首次安装时无 admin token),IP 速率限制 + SSRF 防护
// M3 修复:按 credentialKind 区分鉴权头
// M4 修复:intellect-enterprise 类型额外探测 /api/tenant/info
// ---------------------------------------------------------------------------

wizardRoutes.post('/admin/wizard/probe', async (c) => {
  // 速率限制
  const clientIp = getClientIp(c);
  if (!checkProbeRateLimit(clientIp)) {
    return c.json(
      {
        healthy: false,
        error: '请求过于频繁,请稍后再试',
      } satisfies WizardProbeResponse,
      429,
    );
  }

  const rawBody = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!rawBody || !rawBody.endpoint) {
    return c.json(
      {
        healthy: false,
        error: 'endpoint is required',
      } satisfies WizardProbeResponse,
      400,
    );
  }

  // 兼容前端 request 拦截器的 snake_case 转换(setupProfile → setup_profile;
  // 与 setup 路由的归一化同源,见下方 setup handler 注释)
  const toCamel = (s: string): string =>
    s.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
  const body = Object.fromEntries(
    Object.entries(rawBody).map(([k, v]) => [toCamel(k), v]),
  ) as unknown as WizardProbeRequest;

  // 4.4.19：探测目标必须过服务端 endpoint 策略（白名单/私网拒绝），不接受任意 endpoint 出网。
  const rejectReason = await endpointRejectReason(body.endpoint);
  if (rejectReason) {
    return c.json(
      { healthy: false, error: rejectReason } satisfies WizardProbeResponse,
      400,
    );
  }

  // SSRF 预校验
  const safe = await isUrlSafe(body.endpoint);
  if (!safe) {
    return c.json(
      {
        healthy: false,
        error: `URL 不安全(可能指向私有 IP)。${SSRF_PRIVATE_IP_HINT}`,
      } satisfies WizardProbeResponse,
      400,
    );
  }

  const endpoint = body.endpoint.replace(/\/$/, '');
  // setupProfile 仅企业双卡可用;SSO 模式验证分支依赖它,故先于选项查找校验
  // (请求体来自外部,按 unknown 校验取值)
  const rawSetupProfile: unknown = body.setupProfile;
  if (rawSetupProfile != null && rawSetupProfile !== '') {
    if (body.type !== 'intellect-enterprise') {
      return c.json(
        {
          healthy: false,
          error: 'setupProfile 仅支持 intellect-enterprise 类型',
        } satisfies WizardProbeResponse,
        400,
      );
    }
    if (
      rawSetupProfile !== 'enterprise-sso' &&
      rawSetupProfile !== 'enterprise-non-sso' &&
      // deprecated 别名,继续接受
      rawSetupProfile !== 'enterprise-password'
    ) {
      return c.json(
        {
          healthy: false,
          error: `未知 setupProfile: ${String(rawSetupProfile)}`,
        } satisfies WizardProbeResponse,
        400,
      );
    }
  }
  const option = getWizardOption(body.type, body.setupProfile);
  // D-02 修复(P1):未知/已下架类型(如 kag)显式拒绝,不再误走 /v1/models 探测。
  // 此前 option 仅用于回填 capabilities,未知 type 仍会探测并可"假成功"。
  if (!option) {
    return c.json(
      {
        healthy: false,
        error: `Unsupported backend type: ${body.type}`,
      } satisfies WizardProbeResponse,
      400,
    );
  }

  try {
    // M4 修复:intellect-enterprise 类型优先探测 /api/tenant/info(spec-011 端点)
    // 该端点公开,返回 tenant_id 用于校验配置一致性
    if (body.type === 'intellect-enterprise') {
      const tenantInfo = await fetchTenantInfo(endpoint);
      // wizard-ent-sso-mode v1.3:SSO 模式一次给出网关/租户/密钥/认证服务四项结论
      if (body.setupProfile === 'enterprise-sso') {
        return c.json(
          await verifyEnterpriseSso(endpoint, tenantInfo, body.token),
        );
      }
      if (!tenantInfo) {
        // 防呆提示(生产联调实测坑):WebUI 地址(如 …/intellect)与网关基址
        // (如 …/intellect-gateway)都会通过 URL 安全校验,但前者没有
        // /api/tenant/info——探测失败时显式引导,避免运维在错误基址上排查凭据
        return c.json({
          healthy: false,
          error: GATEWAY_BASE_HINT,
        } satisfies WizardProbeResponse);
      }
      if (!tenantInfo.tenant_id) {
        return c.json({
          healthy: false,
          error: '/api/tenant/info 返回空 tenant_id',
        } satisfies WizardProbeResponse);
      }
      // P3(wizard-sso):RAG 插件探测随向导 RAG 区块一并移除——RAG 由管理端补配,不阻塞首装。
      return c.json({
        healthy: true,
        capabilities: option?.capabilities,
      } satisfies WizardProbeResponse);
    }

    // 其他类型:探测 /v1/models(OpenAI 兼容端点)
    // M3 修复:按 credentialKind 构造鉴权头
    const headers: Record<string, string> = {};
    if (body.token) {
      headers['Authorization'] = `Bearer ${body.token}`;
    }
    // 注:email-password 模式(intellect-rag)在此处不登录获取 JWT,
    // 仅做端口可达性探测。完整鉴权由 setup 后的 RagTokenProvider 接管。

    const resp = await safeFetch(`${endpoint}/v1/models`, {
      headers,
      timeoutMs: 5000,
    });

    if (resp.ok) {
      return c.json({
        healthy: true,
        capabilities: option?.capabilities,
      } satisfies WizardProbeResponse);
    }
    return c.json({
      healthy: false,
      error: `上游返回 ${resp.status}`,
    } satisfies WizardProbeResponse);
  } catch (e) {
    return c.json({
      healthy: false,
      error: (e as Error).message,
    } satisfies WizardProbeResponse);
  }
});

// ---------------------------------------------------------------------------
// wizardSetupAuth:admin OR bootstrap token 鉴权(B1 修复)
// ---------------------------------------------------------------------------

function getBootstrapManager(c: Context): BootstrapTokenManager {
  // 优先从 context 获取(生产路径,index.ts 注入)
  // 兜底使用模块级实例(单元测试场景)
  return (
    (c.get('bootstrapTokenManager') as BootstrapTokenManager) ??
    DEFAULT_BOOTSTRAP_MANAGER
  );
}

type AdminAuthVerdict =
  | { authorized: true }
  | {
      authorized: false;
      // checkImtSession 给出的具体失败(401/502/503),透传给调用方以便区分
      // "未授权"与"认证源不可用/未配置";纯无凭据时缺省,走统一 401 文案
      failure?: { status: 401 | 502 | 503; message: string };
      // 4.4.22：会话有效但角色非 admin/owner → 403（与 401 区分）
      forbidden?: boolean;
    };

/**
 * admin 鉴权(方案 A 修复 2026-10:真实校验,不再信任凭据"存在即 admin")。
 *
 * authMiddleware 将 /admin/wizard/setup 列入 publicPrefixes 跳过校验,
 * 鉴权完全由本函数负责——原先"Authorization 头存在即放行"的假设
 * ("authMiddleware 已校验")在该路径不成立,任意 Bearer 串均可绕过。
 * - 方案 A(默认,flag 开):与 authMiddleware 一致只认 imt_token cookie,
 *   且经 checkImtSession 真实校验(gateway /api/members/me,60s 缓存,fail-closed);
 * - 社区模式(flag='false'):沿用 authMiddleware 社区契约,Authorization 头 /
 *   cookie 存在即放行,JWT 由 RAG 上游验证(setup 无上游调用,维持原契约)。
 */
async function authorizeAdmin(c: Context): Promise<AdminAuthVerdict> {
  if (isImtCanvasAgentsEnabled()) {
    const cookie = getCookie(c, AUTH_COOKIE_NAME);
    if (!cookie) {
      return { authorized: false };
    }
    if (isImtSessionRevoked(cookie)) {
      return {
        authorized: false,
        failure: { status: 401, message: 'Unauthorized: session revoked' },
      };
    }
    // 4.4.27 评审 P1-3：主后端切社区版后，残留 enterprise cookie 不得再放行 setup。
    const backendId = c.req.header('X-Backend-Id') || '0';
    const backendStoreForMode = c.get('backendStore') as
      | { getBackend?: (id: string) => unknown }
      | undefined;
    const harnessStoreForMode = c.get('harnessStore') as
      | Parameters<typeof resolveAuthMode>[1]
      | undefined;
    let tenantForMode: Parameters<typeof resolveAuthMode>[0] | undefined;
    if (backendStoreForMode?.getBackend && harnessStoreForMode) {
      tenantForMode = backendStoreForMode.getBackend(backendId) as
        | Parameters<typeof resolveAuthMode>[0]
        | undefined;
      if (
        tenantForMode &&
        resolveAuthMode(tenantForMode, harnessStoreForMode) !==
          'intellect-enterprise'
      ) {
        return {
          authorized: false,
          failure: {
            status: 401,
            message: 'Unauthorized: session invalid for current auth mode',
          },
        };
      }
    }
    const check = await checkImtSession(c, cookie);
    if (!check.ok) {
      return { authorized: false, failure: check };
    }
    // 4.4.22：admin 角色校验（原实现只验会话有效，任意 member 可调 wizard setup）。
    const store = c.get('harnessStore') as
      | {
          list?: () => Array<{ id?: string; type?: string; endpoint?: string }>;
          listConfigs?: () => Array<{
            id?: string;
            type?: string;
            endpoint?: string;
          }>;
        }
      | undefined;
    const tenantPrimaryId = (
      tenantForMode as { intellectBackendId?: string } | undefined
    )?.intellectBackendId;
    const primaryEndpoint = tenantPrimaryId
      ? store?.listConfigs?.().find((b) => b.id === tenantPrimaryId)
          ?.endpoint ||
        store?.list?.().find((b) => b.id === tenantPrimaryId)?.endpoint
      : undefined;
    const endpoint =
      primaryEndpoint ||
      store?.list?.().find((b) => b.type === 'intellect-enterprise')
        ?.endpoint ||
      store?.listConfigs?.().find((b) => b.type === 'intellect-enterprise')
        ?.endpoint;
    if (!endpoint) {
      return {
        authorized: false,
        failure: {
          status: 503,
          message: 'No intellect-enterprise backend configured',
        },
      };
    }
    const info = await resolveMemberInfo(backendId, cookie, endpoint);
    if (!info) {
      return {
        authorized: false,
        failure: {
          status: 401,
          message: 'Unauthorized: invalid session token',
        },
      };
    }
    if (info.role !== 'admin' && info.role !== 'owner') {
      return { authorized: false, forbidden: true };
    }
    return { authorized: true };
  }
  if (c.req.header('Authorization') || getCookie(c, AUTH_COOKIE_NAME)) {
    return { authorized: true };
  }
  return { authorized: false };
}

/**
 * spec-010 v8 §9.4 (B1 修复):Wizard setup 端点鉴权中间件。
 * 接受 admin 会话(方案 A:已验证的 imt cookie;社区模式:Authorization/cookie)
 * 或 bootstrap token(首次安装专用)。
 */
async function wizardSetupAuth(
  c: Context,
  next: () => Promise<void>,
): Promise<void | Response> {
  // 1. admin 鉴权通过则放行
  const admin = await authorizeAdmin(c);
  if (admin.authorized) {
    await next();
    return;
  }

  // 2. 尝试 bootstrap token 鉴权。
  //    matches() 为非消耗式校验:作废延迟到 handler 成功创建后(step 8 invalidate),
  //    避免 handler 因 400/409 拒绝时把一次性 token 烧掉、首装半途需重启 BFF。
  const auth = c.req.header('Authorization');
  if (
    auth?.startsWith('Bearer ') &&
    getBootstrapManager(c).matches(auth.slice(7))
  ) {
    await next();
    return;
  }

  // 2.5 4.4.22:有效会话但角色非 admin/owner → 403（先于首装放行；已登录的普通
  // 成员说明实例已不是首装态，不得借首装分支绕过角色闸）。
  if (admin.forbidden) {
    return c.json(
      { code: 403, message: 'Forbidden: admin role required' },
      403,
    );
  }

  // 3. 首次安装放行(spec §9.4):当 bootstrap 模式启用且尚无就绪后端时,
  // 允许无凭据完成 setup。这是 wizard 面向终端用户的首次安装场景;
  // bootstrap token 机制本身即为此场景的授权,前端 wizard 无需手动传递 token。
  // 多实例部署(BOOTSTRAP_ENABLED=false)仍强制 admin/bootstrap token 鉴权。
  if (isFirstInstallBootstrap(c)) {
    await next();
    return;
  }

  // 4. 拒绝。认证源不可达(502)/未配置(503)时透传具体状态(fail-closed 可观测),
  // 其余(无凭据/凭据无效)统一 401 文案。
  // 修复(Bug1):必须 return——中间件 void 返回值下裸调 c.json() 会使
  // Hono 报 "Context is not finalized",未授权请求得到 500 而非 401
  if (admin.failure) {
    return c.json(
      { code: admin.failure.status, message: admin.failure.message },
      admin.failure.status,
    );
  }
  return c.json(
    {
      code: 401,
      message: 'Unauthorized: admin token or bootstrap token required',
    },
    401,
  );
}

// ---------------------------------------------------------------------------
// POST /admin/wizard/setup — 创建第一个 backend
// ---------------------------------------------------------------------------

wizardRoutes.post('/admin/wizard/setup', wizardSetupAuth, async (c) => {
  const rawBody = await c.req.json<Record<string, unknown>>().catch(() => null);
  if (!rawBody) {
    return c.json(
      {
        success: false,
        error: 'Request body must be JSON',
      } satisfies WizardSetupResponse,
      400,
    );
  }

  // 兼容前端 request 拦截器的 snake_case 转换(next-request.ts convertTheKeysOfTheObjectToSnake)。
  // 前端向导经共享 axios 实例发送请求,键名会被转为 snake_case(credentialKind → credential_kind 等)。
  // BFF wizard 契约为 camelCase,此处做归一化,同时接受 camelCase 和 snake_case。
  // wizard-sso(P2):嵌套对象(如 sso.public_origin)同样需要归一化,故改为深度转换。
  const toCamel = (s: string): string =>
    s.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
  const toCamelDeep = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(toCamelDeep);
    if (value !== null && typeof value === 'object') {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [
          toCamel(k),
          toCamelDeep(v),
        ]),
      );
    }
    return value;
  };
  const body = toCamelDeep(rawBody) as Record<string, unknown>;
  const req = body as unknown as WizardSetupRequest;

  const ssoWarnings: string[] = [];

  // setupProfile 只属于企业双卡;取值先校验,后续的 profile 解析与选项查找都依赖它
  // (请求体来自外部,按 unknown 校验取值)
  const rawSetupProfile: unknown = req.setupProfile;
  if (rawSetupProfile != null && rawSetupProfile !== '') {
    if (req.type !== 'intellect-enterprise') {
      return c.json(
        {
          success: false,
          error: 'setupProfile 仅支持 intellect-enterprise 类型',
        } satisfies WizardSetupResponse,
        400,
      );
    }
    if (
      rawSetupProfile !== 'enterprise-sso' &&
      rawSetupProfile !== 'enterprise-non-sso' &&
      // deprecated 别名,继续接受
      rawSetupProfile !== 'enterprise-password'
    ) {
      return c.json(
        {
          success: false,
          error: `未知 setupProfile: ${String(rawSetupProfile)}`,
        } satisfies WizardSetupResponse,
        400,
      );
    }
  }

  // 企业 profile 解析(§8 R5:缺省兼容)。SSO 模式免填的后端字段依赖解析结果,
  // 故先于基本校验。
  let resolvedSetupProfile: WizardSetupProfile | undefined;
  if (req.type === 'intellect-enterprise') {
    if (
      req.setupProfile === 'enterprise-sso' ||
      req.setupProfile === 'enterprise-non-sso'
    ) {
      resolvedSetupProfile = req.setupProfile;
    } else if (req.setupProfile === 'enterprise-password') {
      // deprecated 别名:按非 SSO 处理,并提示迁移
      resolvedSetupProfile = 'enterprise-non-sso';
      ssoWarnings.push(
        'setupProfile=enterprise-password 已废弃,已按 enterprise-non-sso 处理;请更新调用方',
      );
    } else if (req.sso?.enabled) {
      resolvedSetupProfile = 'enterprise-sso';
      ssoWarnings.push(
        '未传 setupProfile:已按 sso.enabled 推断为 enterprise-sso;请显式传 setupProfile',
      );
    } else {
      resolvedSetupProfile = 'enterprise-non-sso';
      ssoWarnings.push(
        '未传 setupProfile:已默认 enterprise-non-sso;请显式传 setupProfile',
      );
      // 旧客户端未启用时仍可能带 sso:{enabled:false}:视为未配置,
      // 不按"非 SSO 模式拒绝 sso 配置"处理
      if (req.sso) delete req.sso;
    }
  }

  // wizard-ent-sso-mode v1.3:SSO 模式只采集统一认证信息,企业后端由系统自动登记——
  // 名称与凭据类型取默认值,租户 ID 稍后从网关自动识别
  if (resolvedSetupProfile === 'enterprise-sso') {
    if (typeof req.name !== 'string' || !req.name.trim()) {
      req.name = SSO_DEFAULT_BACKEND_NAME;
    }
    req.credentialKind ??= 'bearer-token';
  }

  // ---------------------------------------------------------------------------
  // wizard-ent-sso-mode + wizard-sso(P2):setupProfile + SSO 结构校验
  // https 强制仍由 sso-config 启动 fail-fast 裁决 —— 设计 §3.4 / §8 R4–R5、§10
  // 输入形态类错误先于任何网络调用(租户自动识别)报出。
  // ---------------------------------------------------------------------------

  // v1.3 D2:非 SSO 模式不接受任何统一认证配置
  if (resolvedSetupProfile === 'enterprise-non-sso' && req.sso) {
    return c.json(
      {
        success: false,
        error:
          'enterprise-non-sso 模式不接受 sso 配置;统一认证请改用 enterprise-sso 模式',
      } satisfies WizardSetupResponse,
      400,
    );
  }

  if (resolvedSetupProfile === 'enterprise-sso') {
    if (!req.sso) {
      return c.json(
        {
          success: false,
          error:
            'enterprise-sso 模式必须提供 sso 配置(publicOrigin/stateSecret 等)',
        } satisfies WizardSetupResponse,
        400,
      );
    }
    // 启用状态由模式推定:SSO 模式不存在"是否启用"的选项,客户端传值被忽略
    req.sso.enabled = true;
    // 网关服务密钥:回调兑换/登录等由 BFF 发往网关的请求都以此鉴权,缺了 SSO 走不通
    if (!req.token) {
      return c.json(
        {
          success: false,
          error: 'enterprise-sso 模式必须提供网关服务密钥(token)',
        } satisfies WizardSetupResponse,
        400,
      );
    }
  }

  // 基本校验
  if (!req.name || !req.type || !req.endpoint || !req.credentialKind) {
    return c.json(
      {
        success: false,
        error: 'name, type, endpoint, credentialKind are required',
      } satisfies WizardSetupResponse,
      400,
    );
  }

  // 4.4.20：setup 写入 endpoint 前的主机策略（白名单/私网拒绝），与 harness-admin 一致。
  const setupEndpointReject = await endpointRejectReason(req.endpoint);
  if (setupEndpointReject) {
    return c.json(
      {
        success: false,
        error: setupEndpointReject,
      } satisfies WizardSetupResponse,
      400,
    );
  }

  // SSRF 预校验(与 probe 路由一致,防止持久化恶意 URL)
  const endpointSafe = await isUrlSafe(req.endpoint);
  if (!endpointSafe) {
    return c.json(
      {
        success: false,
        error: `URL 不安全(可能指向私有 IP)。${SSRF_PRIVATE_IP_HINT}`,
      } satisfies WizardSetupResponse,
      400,
    );
  }

  // m4 修复(P3):intellect-enterprise 的 intellectTenantId 校验(32 位 hex)
  // P3(wizard-sso):RAG 插件必填校验移除——RAG 由管理端补配,不再阻塞首装向导。
  if (req.type === 'intellect-enterprise') {
    // SSO 模式不向用户采集租户 ID:从网关公开端点自动识别(设计 v1.3 §10 D7)
    if (!req.intellectTenantId && resolvedSetupProfile === 'enterprise-sso') {
      const detected = (await fetchTenantInfo(req.endpoint))?.tenant_id?.trim();
      if (!detected || !TENANT_ID_RE.test(detected)) {
        return c.json(
          {
            success: false,
            error:
              '无法自动识别企业租户 ID(网关 /api/tenant/info 不可达或未返回),' +
              '请手动填写 intellectTenantId(32 位 hex)',
          } satisfies WizardSetupResponse,
          400,
        );
      }
      req.intellectTenantId = detected;
    }
    if (!req.intellectTenantId) {
      return c.json(
        {
          success: false,
          error: 'intellect-enterprise 类型必须提供 intellectTenantId',
        } satisfies WizardSetupResponse,
        400,
      );
    }
    if (!TENANT_ID_RE.test(req.intellectTenantId)) {
      return c.json(
        {
          success: false,
          error: 'intellectTenantId 必须为 32 位 hex(Rust 版本要求)',
        } satisfies WizardSetupResponse,
        400,
      );
    }
  }

  // RAG 是 enterprise 插件,不接受独立向导接入(登录也不走 RAG 社区版账号)。
  if (req.type === 'intellect-rag') {
    return c.json(
      {
        success: false,
        error:
          'intellect-rag is not a standalone wizard type; configure it as the RAG plugin of intellect-enterprise',
      } satisfies WizardSetupResponse,
      400,
    );
  }

  const option = getWizardOption(req.type, resolvedSetupProfile);
  if (!option) {
    return c.json(
      {
        success: false,
        error: `Unsupported backend type: ${req.type}`,
      } satisfies WizardSetupResponse,
      400,
    );
  }

  if (req.sso?.enabled) {
    // X-10:非 enterprise 类型携带 sso → 400
    if (req.type !== 'intellect-enterprise') {
      return c.json(
        {
          success: false,
          error: 'sso 配置仅支持 intellect-enterprise 类型',
        } satisfies WizardSetupResponse,
        400,
      );
    }
    const publicOrigin = (req.sso.publicOrigin ?? '').trim();
    if (!publicOrigin) {
      return c.json(
        {
          success: false,
          error: '启用 sso 时 sso.publicOrigin 必填',
        } satisfies WizardSetupResponse,
        400,
      );
    }
    try {
      const origin = new URL(publicOrigin);
      if (origin.protocol !== 'http:' && origin.protocol !== 'https:') {
        return c.json(
          {
            success: false,
            error: 'sso.publicOrigin 必须为 http(s) URL',
          } satisfies WizardSetupResponse,
          400,
        );
      }
    } catch {
      return c.json(
        {
          success: false,
          error: `sso.publicOrigin 不是合法 URL: ${publicOrigin}`,
        } satisfies WizardSetupResponse,
        400,
      );
    }
    // 2026-11-26:stateSecret 已无消费方(V2 移除了启动强校验),不再要求;
    // 请求里携带也直接忽略,避免旧客户端被 400 拦住。
    const rawProviderIds = Array.isArray(req.sso.providers)
      ? req.sso.providers.filter((p): p is string => typeof p === 'string')
      : [];
    const { ok: providerIds, rejected: rejectedProviderIds } =
      sanitizeSsoProviderIds(rawProviderIds);
    if (rejectedProviderIds.length > 0) {
      ssoWarnings.push(
        `sso 渠道白名单含非法 id(已剔除,禁止写入 env): ${rejectedProviderIds
          .map((id) => JSON.stringify(id))
          .join(', ')}`,
      );
    }
    // 回写消毒后的列表,供下方 envSnippet 使用
    req.sso.providers = providerIds.length > 0 ? providerIds : null;
    if (providerIds.length > 0) {
      try {
        const selection = await getLoginProviders(
          req.endpoint.replace(/\/$/, ''),
          'wizard-probe',
          loadSsoConfig(),
        );
        const known = new Set(selection.providers.map((p) => p.id));
        const unknown = providerIds.filter((id) => !known.has(id));
        if (unknown.length > 0) {
          ssoWarnings.push(
            `sso 渠道白名单包含未知或不可用渠道: ${unknown.join(', ')};` +
              '运行期将仅展示白名单内渠道,若全部未知则登录页不展示任何 SSO 渠道(密码登录不受影响)。',
          );
        }
      } catch (err) {
        ssoWarnings.push(
          `sso 渠道白名单校验跳过(统一认证服务不可达): ${(err as Error).message}`,
        );
      }
    }
  }

  const store = getStore(c);
  const registry = c.get('adapterRegistry');
  const vault = c.get('tokenVault');

  // 1. 生成 backendId(kebab-case) + adminTokenEnvVar
  // P1-4 修复:严格清洗,仅保留 [a-z0-9-],防止非法字符导致 env var/路径问题
  const backendId = req.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!backendId) {
    return c.json(
      {
        success: false,
        error: 'name 清洗后为空,需包含至少一个字母或数字',
      } satisfies WizardSetupResponse,
      400,
    );
  }
  // adminTokenEnvVar 始终由 BFF 自动生成,命名规则升级为 HARNESS_<ID>_TOKEN。
  // 前端传入的 adminTokenEnvVar 会被忽略并记录 warn(防止前端污染命名空间)。
  // 向后兼容:已持久化的 config 不变,只有新建 backend 用新规则。
  if (req.adminTokenEnvVar !== undefined) {
    console.warn(
      `[wizard] Ignoring frontend-provided adminTokenEnvVar="${req.adminTokenEnvVar}" ` +
        `for backend "${backendId}"; BFF auto-generates HARNESS_<ID>_TOKEN.`,
    );
  }
  const adminTokenEnvVar = `HARNESS_${backendId.toUpperCase().replace(/-/g, '_')}_TOKEN`;

  // 2. 唯一性校验
  const existing = store.listConfigs?.() ?? [];
  const existingConfig = existing.find((cfg) => cfg.id === backendId);
  if (existingConfig) {
    // 配置已存在:仅当后端未就绪(token 缺失)时允许重新 setup(修复 token),
    // 已就绪则拒绝(防止重复创建)。
    const isReady = store.list().some((b) => b.id === backendId);
    if (isReady) {
      return c.json(
        {
          success: false,
          error: `Backend id "${backendId}" 已存在且已就绪`,
        } satisfies WizardSetupResponse,
        409,
      );
    }
    console.warn(
      `[wizard] Backend "${backendId}" config exists but token is missing, allowing re-setup to fix credentials`,
    );
  }

  // 3. spec-010 v8 修改 3 (B2 修复):若 type='intellect-enterprise',
  //    在持久化**之前**触发 validateTenantConfigs 校验,失败则不创建。
  //    注:此处 store 尚未含新 backend,需构造临时校验对象。
  if (req.type === 'intellect-enterprise' && req.intellectTenantId) {
    // 调用 intellect-team /api/tenant/info 校验 tenant_id 一致性
    const tenantInfo = await fetchTenantInfo(req.endpoint);
    if (tenantInfo && tenantInfo.tenant_id) {
      if (tenantInfo.tenant_id !== req.intellectTenantId) {
        return c.json(
          {
            success: false,
            error:
              `tenant_id mismatch: 配置的 intellectTenantId="${req.intellectTenantId}" ` +
              `与 intellect-team 实际 tenant_id="${tenantInfo.tenant_id}" 不一致`,
          } satisfies WizardSetupResponse,
          400,
        );
      }
    }
    // tenantInfo 不可达时降级放行(与启动校验行为一致),由后续运行时校验兜底
  }

  // 4. 如果有 vault 且提供了凭据,存储到 vault
  // P1-5 修复:email-password 模式必须有 vault,否则凭据会丢失(无 env var 回退)
  // credentialInVault:凭据是否已持久化到 vault,决定 envSnippet 是否还需要 token 环境变量行
  let credentialInVault = false;
  if (req.credentialKind === 'email-password') {
    if (!req.email || !req.password) {
      return c.json(
        {
          success: false,
          error: 'email-password 模式必须提供 email 和 password',
        } satisfies WizardSetupResponse,
        400,
      );
    }
    if (!vault) {
      return c.json(
        {
          success: false,
          error:
            'email-password 模式需要 Token Vault 支持,当前环境未配置 vault',
        } satisfies WizardSetupResponse,
        500,
      );
    }
    await vault.setCredentials(backendId, {
      kind: 'email-password',
      email: req.email,
      password: req.password,
    });
    credentialInVault = true;
  } else if (vault && req.credentialKind === 'bearer-token' && req.token) {
    await vault.setCredentials(backendId, {
      kind: 'bearer-token',
      token: req.token,
    });
    credentialInVault = true;
  }

  // 5. 构造 HarnessBackendConfig(不含 token 明文)
  const newConfig: HarnessBackendConfig = {
    id: backendId,
    name: req.name,
    type: req.type,
    endpoint: req.endpoint,
    adminTokenEnvVar,
    capabilities: option.capabilities,
    credentialKind: req.credentialKind,
    ...(req.intellectTenantId
      ? { intellectTenantId: req.intellectTenantId }
      : {}),
    ...(req.defaultForTenant !== undefined
      ? { defaultForTenant: req.defaultForTenant }
      : {}),
  };

  // P3(wizard-sso):移除向导内伴生 RAG 创建。RAG 由管理端补配(PUT needsCreate 分支),
  // capabilities 端点对未绑定 RAG 的租户自动降级;setup 响应以 warnings 非阻断提示。

  // 6. 持久化 + 热加载 + 缓存失效
  //    若 existingConfig 存在(重新 setup 场景),用 newConfig 覆盖;否则追加。
  const configsToUpsert = [newConfig];
  const byId = new Map(existing.map((cfg) => [cfg.id, cfg]));
  for (const cfg of configsToUpsert) {
    byId.set(cfg.id, cfg);
  }
  const nextConfigs = [...byId.values()];
  try {
    await store.saveConfig(nextConfigs);
    await store.load();
  } catch (err) {
    return c.json(
      {
        success: false,
        error: `Failed to persist config: ${(err as Error).message}`,
      } satisfies WizardSetupResponse,
      500,
    );
  }
  registry.invalidate(backendId);

  // 7. spec-010 v8 修改 3:持久化后再触发一次 validateTenantConfigs(确保 load() 后状态正确)
  //    若校验失败,执行回滚:删除刚创建的 config(防止脏状态导致下次启动 fail-fast)
  if (body.type === 'intellect-enterprise') {
    const ok = await validateTenantConfigs(store);
    if (!ok) {
      // B2 修复:回滚持久化
      try {
        await store.saveConfig(existing);
        await store.load();
        registry.invalidate(backendId);
        // 凭据一并回收:vault 已写入的企业版凭据不能遗留为孤儿条目
        await vault?.deleteCredentials(backendId);
      } catch (rollbackErr) {
        console.error(
          `[wizard] Rollback failed after tenant validation failure: ${(rollbackErr as Error).message}`,
        );
      }
      return c.json(
        {
          success: false,
          error:
            'tenant_id mismatch: 配置的 intellectTenantId 与 intellect-team 实际 tenant_id 不一致,已回滚',
        } satisfies WizardSetupResponse,
        400,
      );
    }
  }

  // 7.5. 创建/更新默认 tenant '0',确保 X-Backend-Id: '0' 的请求能路由到新创建的 backend。
  //      这里只维护绑定关系:认证模式由绑定后的主后端类型推导(services/auth-mode),
  //      不再单独写入 authMode——单独存储的副本曾与主后端类型漂移(2026-12-26 生产事故)。
  const defaultTenantId = '0';
  const bStore = c.get('backendStore');
  const existingDefaultTenant = bStore.getBackend(defaultTenantId);
  // 新后端是否"就绪"(token 已加载):未就绪时 HarnessStore.get 返回 undefined,
  // setHarnessBinding 会抛 BackendNotConfiguredError → 500,而此时配置已落盘。
  const newBackendReady = store.list().some((b) => b.id === backendId);
  const warnings: string[] = [];
  if (existingDefaultTenant) {
    if (!newBackendReady) {
      // env-var 模式(token 后置)的合法场景:保持现有绑定不动,等 token 设置并
      // 重启加载后由 Admin 重新绑定;不能让 500 留下"配置已落盘 + 绑定半更新"的脏状态
      warnings.push(
        `Backend "${backendId}" 未就绪(token 未设置),本次未更新默认租户绑定;` +
          'token 设置并重启 BFF 加载后,请在 Admin 中重新绑定。',
      );
    } else if (
      existingDefaultTenant.intellectBackendId !== backendId &&
      req.defaultForTenant !== true
    ) {
      // 2026-12-27 生产事故回归:已有安装上,向导此前会静默把默认租户重绑到
      // 新建后端——E2E/自动化直接调 setup(未显式声明 defaultForTenant)就会
      // 偷走生产租户的绑定,后续会话请求全部打到新后端的错误凭据上
      // (gateway 401 → BFF 502 "Adapter error")。重绑是破坏性动作,改为必须
      // 显式 defaultForTenant=true;同后端重跑(重配当前绑定的后端)不算重绑,
      // 走下方原分支保持 authMode/intellect 绑定的更新行为。
      warnings.push(
        `默认租户当前绑定后端 "${existingDefaultTenant.intellectBackendId}",` +
          '本次请求未声明 defaultForTenant=true,已保持现有绑定与登录模式不变;' +
          `如需切换到 "${backendId}",请携带 defaultForTenant=true 重新执行向导,` +
          '或在 Admin → Harness Backends 中手动切换。',
      );
    } else {
      // 更新现有默认 tenant 的绑定
      if (existingDefaultTenant.intellectBackendId !== backendId) {
        await bStore.setHarnessBinding(defaultTenantId, backendId);
        // 重绑是破坏性动作:在 warnings 里留下显式痕迹,响应方可审计
        warnings.push(
          `默认租户绑定已从 "${existingDefaultTenant.intellectBackendId}" 切换到 "${backendId}"(defaultForTenant=true 显式确认)。`,
        );
      }
      if (req.type === 'intellect-enterprise' && req.intellectTenantId) {
        await bStore.setIntellectBinding(
          defaultTenantId,
          req.intellectTenantId,
        );
      }
    }
  } else {
    // 全新安装(无 bff-tenants.json 或文件中无 tenant '0'):创建默认 tenant
    // 传入 defaultTenantId='0',确保后续 X-Backend-Id: '0' 的请求能路由到此 tenant
    await bStore.createBackend(
      req.name || 'Default',
      backendId,
      req.intellectTenantId,
      defaultTenantId,
    );
    if (!newBackendReady) {
      warnings.push(
        `Backend "${backendId}" 未就绪(token 未设置),默认租户已先指向该后端;` +
          'token 设置并重启 BFF 加载后生效(期间该租户请求将降级)。',
      );
    }
  }
  // P3(wizard-sso/X-04):RAG 未随向导配置 → 非阻断提示能力降级与补配路径。
  // capabilities 端点对未绑定 RAG 的租户自动置 false(前端隐藏入口),此提示告知恢复路径。
  if (req.type === 'intellect-enterprise') {
    warnings.push(
      'RAG 插件未配置:画布/知识库/记忆/模型管理在管理端补配 RAG 前不可用(Admin → Harness Backends)。',
    );
  }

  // 8. 首个 backend 创建成功后,失效 bootstrap token(spec §9.4)
  const manager = getBootstrapManager(c);
  manager.invalidate();

  // 9. 生成 env snippet(展示 .env 片段,用户手动设置或作为 vault 回退参考)
  // P1-3 修复:响应不含 token 明文,始终使用占位符
  // wizard-sso(P2/X-08):启用 SSO 时追加统一认证配置;stateSecret 永以占位符输出,
  // 真实密钥仅存在于向导 UI(用户复制到 .env),任何响应/落盘均不含明文。
  // P3(wizard-sso):RAG 不再随向导配置,snippet 无 RAG key 行。
  // 设计 v1.3 §10 D4:凭据已存入 vault 时不再输出 HARNESS_<ID>_TOKEN 行——
  // 密钥不靠环境变量生效,保留该行会让人误以为还必须配置环境变量
  const baseSnippetLines: string[] = [];
  if (!credentialInVault) {
    baseSnippetLines.push('# 添加到 .env 文件');
    baseSnippetLines.push(`${adminTokenEnvVar}=<your-token>`);
  }
  const ssoSnippetLines: string[] = [];
  if (req.sso?.enabled && req.type === 'intellect-enterprise') {
    // §9 S2:再次消毒(防御未走上方 enabled 分支的异常路径)
    const { ok: providerIds } = sanitizeSsoProviderIds(
      Array.isArray(req.sso.providers)
        ? req.sso.providers.filter((p): p is string => typeof p === 'string')
        : [],
    );
    const publicOrigin = (req.sso.publicOrigin ?? '')
      .trim()
      .replace(/[\r\n\0]/g, '');
    if (baseSnippetLines.length === 0) {
      ssoSnippetLines.push('# 添加到 .env 文件');
    }
    ssoSnippetLines.push('# 统一认证(SSO)');
    ssoSnippetLines.push(`BFF_PUBLIC_ORIGIN=${publicOrigin}`);
    ssoSnippetLines.push(
      providerIds.length > 0
        ? `BFF_SSO_PROVIDERS=${providerIds.join(',')}`
        : '# BFF_SSO_PROVIDERS= 渠道白名单(留空=不过滤)',
    );

    // 2026-12-03 修复：把 SSO 配置**真正落盘**到运行时 sso-config.json。
    //
    // 此前只生成 envSnippet，从未调用 writeSsoRuntimeConfig()，于是：
    //   用户选「企业版 SSO 模式」→ wizard 成功 → GET /auth/login/channels
    //   读到 ssoConfig.enabled=false → 直接 return ok([]) → 登录页不渲染 SSO
    //   按钮，只剩邮箱/密码表单（表现为「登录界面不是 SSO，而是 team 登录 UI」）。
    //
    // 落盘后 loadSsoConfig() 立即生效（readSsoRuntimeConfig 每次读文件、无缓存），
    // 无需重启。写入失败不阻断 setup —— 用户仍可到「系统 → 统一认证设置」手动开启。
    if (resolvedSetupProfile === 'enterprise-sso' && publicOrigin) {
      try {
        writeSsoRuntimeConfig({
          enabled: true,
          publicOrigin,
          providers: providerIds.length > 0 ? providerIds : null,
          silentRelogin: true,
        });
        ssoWarnings.push(
          '统一认证配置已保存并生效，登录页将显示 SSO 登录入口。',
        );
      } catch (err) {
        console.error(
          '[wizard] failed to persist sso-config.json:',
          (err as Error).message,
        );
        ssoWarnings.push(
          `统一认证配置写入失败(${(err as Error).message})；` +
            '请到「系统 → 统一认证设置」手动启用，否则登录页不会显示 SSO 入口。',
        );
      }
    }
  }
  const snippetLines = [...baseSnippetLines, ...ssoSnippetLines];

  // 10. 联合验证(SSO 模式):服务端探测 + 人工确认项;失败不阻断保存
  let setupChecks: WizardSetupCheck[] | undefined;
  if (resolvedSetupProfile === 'enterprise-sso' && req.sso?.enabled) {
    const publicOrigin = (req.sso.publicOrigin ?? '')
      .trim()
      .replace(/[\r\n\0]/g, '');
    if (publicOrigin) {
      const { ok: checkProviderIds } = sanitizeSsoProviderIds(
        Array.isArray(req.sso.providers)
          ? req.sso.providers.filter((p): p is string => typeof p === 'string')
          : [],
      );
      setupChecks = await verifySsoLoginFlow(
        publicOrigin,
        checkProviderIds[0] ?? '',
      );
    }
  }

  const allWarnings = [...warnings, ...ssoWarnings];
  return c.json({
    success: true,
    backendId,
    ...(snippetLines.length > 0 ? { envSnippet: snippetLines.join('\n') } : {}),
    ...(allWarnings.length > 0 ? { warnings: allWarnings } : {}),
    ...(setupChecks ? { checks: setupChecks } : {}),
  } satisfies WizardSetupResponse);
});
