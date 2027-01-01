import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { requireAdminRole } from './middleware/admin-role';
import { aihubGate } from './middleware/aihub-gate';
import { aistackGate } from './middleware/aistack-gate';
import { authMiddleware } from './middleware/auth';
import { authSessionMiddleware } from './middleware/auth-session';
import { backendContextMiddleware } from './middleware/backend-context';
import { errorHandler } from './middleware/error';
import { requireValidImtSession } from './middleware/imt-session-guard';
import { kgGate } from './middleware/kg-gate';
import { requireEnterpriseMemberIdentity } from './middleware/require-enterprise-member';
import { tgcAihubGate } from './middleware/tgc-aihub-gate';
import { uidGate } from './middleware/uid-gate';
import { adminRoutes } from './routes/admin';
import { adminUserRoutes } from './routes/admin-users';
import { aidevopsRoutes } from './routes/aidevops';
import { aihubRoutes } from './routes/aihub';
import { aistackRoutes } from './routes/aistack';
import { authRoutes } from './routes/auth';
import { bffAgentRoutes } from './routes/bff-agents';
import { capabilitiesRoutes } from './routes/capabilities';
import { featuresRoutes } from './routes/features';
import { harnessAdminRoutes } from './routes/harness-admin';
import { healthRoutes } from './routes/health';
import { inviteRoutes } from './routes/invites';
import { kbConnectionRoutes } from './routes/kb-connection';
import { kgRoutes } from './routes/kg';
import { llmProxyRoutes } from './routes/llm-proxy';
import { platformRoutes } from './routes/platform';
import { projectRoutes } from './routes/projects';
import { proxyRoutes } from './routes/proxy';
import { serviceHealthRoutes } from './routes/service-health';
import { sessionRoutes } from './routes/session';
import { systemServicesRoutes } from './routes/system-services';
import { teamRoutes } from './routes/teams';
import { tenantBindingRoutes } from './routes/tenant-bindings';
import { tgcAihubRoutes } from './routes/tgc-aihub';
import { uidRoutes } from './routes/uid';
import { AdapterRegistry } from './services/adapter-registry';
import { IntellectEnterpriseAdapter } from './services/adapters/intellect-enterprise/intellect-enterprise-adapter';
import { IntellectRagAdapter } from './services/adapters/intellect-rag/intellect-rag-adapter';
import { JSONFileBackendStore } from './services/backend-store';
import { CanvasService } from './services/canvas-service';
import { markStoreReady } from './services/first-install';
import { JSONFileHarnessStore } from './services/harness-store';
import { startKgHealthMonitor } from './services/kg-health';
import { logKgStartup } from './services/kg-telemetry';
import { systemServicesStore } from './services/system-services-store';
import { validateTenantConfigs } from './services/tenant-validator';
import { EncryptedFileTokenVault } from './services/token-vault';
import { isImtCanvasAgentsEnabled } from './utils/feature-flags';
// spec-010 v8 Phase C-P1/P2/P3 (2026-07-30): 3 个 OpenAI 兼容后端 Adapter 工厂注册
import { AgentScopeAdapter } from './services/adapters/agent-scope/agent-scope-adapter';
import { HermesAdapter } from './services/adapters/hermes/hermes-adapter';
import { IntellectCommunityAdapter } from './services/adapters/intellect-community/intellect-community-adapter';
// spec-012 Phase 1 (C-P4, 2026-07-30): KAG MCP Adapter 工厂注册
import { canvasRoutes } from './routes/canvas';
import { pluginsRoutes } from './routes/plugins';
import { pluginsChatRoutes } from './routes/plugins-chat';
import { wizardRoutes } from './routes/wizard';
import { KagAdapter } from './services/adapters/kag/kag-adapter';
// wizard-sso-followup(A7):统一认证运行时配置管理
import { ssoAdminRoutes } from './routes/sso-admin';
// spec-010 v8 B-1 (B1 修复): BootstrapTokenManager 单例,供 wizard setup 鉴权
import { BootstrapTokenManager } from './services/bootstrap-token';
import { assertSsoConfigAtStartup } from './services/sso-config';
import type { BackendStore, HarnessStore } from './types';
import type { AuthSession } from './types/auth';
import type { BackendContext } from './types/tenant';
const bootstrapTokenManager = new BootstrapTokenManager();

// Hono context variables type (for c.set / c.get)
interface AppVariables {
  harnessStore: HarnessStore;
  backendStore: BackendStore;
  adapterRegistry: AdapterRegistry;
  canvasService: CanvasService;
  backendContext?: BackendContext;
  authSession?: AuthSession;
}

const app = new Hono<{ Variables: AppVariables }>();

// spec-014 P2:SSO 配置启动校验（开关开启但密钥/公开源缺失时 fail-fast）。
assertSsoConfigAtStartup();

// Multi-Harness P0 Phase 5 + P1 US3:启动时初始化 Store + Registry。
// Constitution Principle V (Tenant Isolation) + Principle II (Adapter Abstraction)。
// 必须在所有路由注册之前,确保 context 注入中间件先于路由处理执行。
// spec-010 v8 A3-5: TokenVault — Wizard setup 时存储凭据,store.load() 时读取,
// 使后端在创建后立即就绪(无需手动设置 env var 重启)。
// EncryptedFileTokenVault 在 HARNESS_TOKEN_ENCRYPTION_KEY 未设置时自动生成并持久化密钥(dev 模式)。
const tokenVault = new EncryptedFileTokenVault();
const harnessStore: HarnessStore = new JSONFileHarnessStore(tokenVault);
const backendStore: BackendStore = new JSONFileBackendStore(harnessStore);
const adapterRegistry = new AdapterRegistry(harnessStore, backendStore);
// 工厂注册:仅 intellect-rag 和 intellect-enterprise 注册 Adapter 工厂。
// intellect-llm 故意不注册(legacy,走 llm-proxy.ts 透传路由,不经 AdapterRegistry 解析)。
// spec-010 v8 A3-8: 防御性约束,避免后续误加。
adapterRegistry.registerFactory(
  'intellect-rag',
  (backend) => new IntellectRagAdapter(backend),
);
// Multi-Harness P3 (Constitution Principle II + VIII):注册企业版 Adapter 工厂。
adapterRegistry.registerFactory(
  'intellect-enterprise',
  (backend) => new IntellectEnterpriseAdapter(backend),
);
// spec-010 v8 Phase C-P1/P2/P3 (2026-07-30): 3 个 OpenAI 兼容后端 Adapter 工厂注册。
// 协议族: openai-compatible;继承 OpenAICompatibleBaseAdapter;默认端口见 research.md。
adapterRegistry.registerFactory(
  'intellect-community',
  (backend) => new IntellectCommunityAdapter(backend),
);
adapterRegistry.registerFactory(
  'hermes',
  (backend) => new HermesAdapter(backend),
);
adapterRegistry.registerFactory(
  'agent-scope',
  (backend) => new AgentScopeAdapter(backend),
);
// spec-012 Phase 1 (C-P4, 2026-07-30): KAG MCP Adapter 工厂注册
adapterRegistry.registerFactory('kag', (backend) => new KagAdapter(backend));

// Global middleware
app.use('*', logger());
app.use(
  '*',
  cors({
    origin: process.env.CORS_ALLOWED_ORIGINS?.split(',') || [
      'http://localhost:5173',
      'http://localhost:9391',
    ],
    credentials: true,
  }),
);
app.use('*', errorHandler);

// 安全响应头中间件
app.use('*', async (c, next) => {
  await next();
  c.res.headers.set('X-Content-Type-Options', 'nosniff');
  c.res.headers.set('X-Frame-Options', 'DENY');
  c.res.headers.set('X-XSS-Protection', '1; mode=block');
  c.res.headers.set(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains',
  );
});

// spec-008: CanvasService 实例(依赖 adapterRegistry,需在路由注册前创建)
const canvasService = new CanvasService(adapterRegistry);

// 将 store + registry + canvasService 实例存到 Hono context(必须在路由注册之前挂载,
// 否则路由处理时 c.get('harnessStore') 等返回 undefined)
app.use('*', async (c, next) => {
  c.set('harnessStore', harnessStore);
  c.set('backendStore', backendStore);
  c.set('adapterRegistry', adapterRegistry);
  c.set('canvasService', canvasService);
  c.set('tokenVault' as never, tokenVault as never);
  await next();
});

// 4.4.22：管理面集中角色校验（/admin/* 与 /api/bff/admin/*）。
// 必须在任何 admin 路由注册之前挂载；wizard 首装态与 setup 的豁免在中间件内处理。
app.use('/admin/*', requireAdminRole);
app.use('/api/bff/admin/*', requireAdminRole);

// Health check (no auth required)
app.route('/health', healthRoutes);

// 统一身份门户（intellect-uid）断言代理。
// 前端 /api/bff/uid/* 经 Vite rewrite 去掉 /api/bff 后落到 /uid/*;
// 同时保留 /api/bff/uid/* 供非 Vite 调用方直连。
// 鉴权失败统一由路由返回 403 + auth.reject 审计,因此必须注册在通用
// /api/* authMiddleware 之前,避免被其 401 抢先拦截。
// authSessionMiddleware 只注入 imt_token 会话,不做拦截。
// 统一身份总闸（D2=B）：能力关闭时 uid 代理直接 503，避免"页面隐藏但接口仍可用"。
app.use('/uid/*', uidGate);
app.use('/api/bff/uid/*', uidGate);
app.use('/uid/*', authSessionMiddleware);
app.use('/api/bff/uid/*', authSessionMiddleware);
app.route('/', uidRoutes);

// AIHub 代理（M0）：/api/bff/aihub/* → aihub /api/v1/aihub/*。
// 与 uid 同层级挂载：能力总闸 → 会话注入 → 路由内解析 member 并签发断言。
// 必须先于通用 /api/* authMiddleware 注册，避免被其 401 抢先拦截。
app.use('/aihub/*', aihubGate);
app.use('/api/bff/aihub/*', aihubGate);
app.use('/aihub/*', authSessionMiddleware);
app.use('/api/bff/aihub/*', authSessionMiddleware);
app.route('/', aihubRoutes);

// ONTOWEB-KG 代理（P2）：/api/bff/kg/* → ${ONTOWEB_KG_BASE_URL}/*。
// 与 aihub 同层级挂载：能力总闸（关闭时 404）→ 宿主会话 → 路由内白名单/租户头注入。
// 必须先于通用 /api/* authMiddleware 注册，避免被其 401 抢先拦截。
app.use('/kg/*', kgGate);
app.use('/api/bff/kg/*', kgGate);
app.use('/kg/*', authMiddleware);
app.use('/api/bff/kg/*', authMiddleware);
app.use('/kg/*', authSessionMiddleware);
app.use('/api/bff/kg/*', authSessionMiddleware);
app.route('/', kgRoutes);

// AI DevOps 数据集代理：BFF 代持本地/部署服务会话，浏览器不接触 Aidevops 管理凭据。
// 注入 authSession 供写操作做企业版角色校验（canWrite）。
app.use('/aidevops/*', authMiddleware);
app.use('/api/bff/aidevops/*', authMiddleware);
app.use('/aidevops/*', authSessionMiddleware);
app.use('/api/bff/aidevops/*', authSessionMiddleware);
app.route('/', aidevopsRoutes);

// tgc-aihub（AI 中台）代理（P1 管道）：/api/bff/tgc-aihub/* → ${TGC_AIHUB_BASE_URL}/*。
// 与 kg 同层级挂载：能力总闸（关闭时 404，默认关闭）→ 宿主鉴权 → 会话注入
// → 路由内白名单/租户头注入。上游 tgc-aihub-backend（Go）P2b 起建设。
app.use('/tgc-aihub/*', tgcAihubGate);
app.use('/api/bff/tgc-aihub/*', tgcAihubGate);
app.use('/tgc-aihub/*', authMiddleware);
app.use('/api/bff/tgc-aihub/*', authMiddleware);
app.use('/tgc-aihub/*', authSessionMiddleware);
app.use('/api/bff/tgc-aihub/*', authSessionMiddleware);
app.route('/', tgcAihubRoutes);

// AIStack（GPUStack fork）代理：/api/bff/aistack/* → ${AISTACK_BASE_URL}/v2/*。
// 模型管理域（部署/目录/路由/实例/提供商/用量），服务账号 API Key 由 BFF 代持，
// 白名单内透传。与 kg/tgc-aihub 同层级挂载：能力总闸（关闭时 404，默认关闭）
// → 宿主鉴权 → 会话注入 → 路由内白名单/鉴权头注入。
app.use('/aistack/*', aistackGate);
app.use('/api/bff/aistack/*', aistackGate);
app.use('/aistack/*', authMiddleware);
app.use('/api/bff/aistack/*', authMiddleware);
app.use('/aistack/*', authSessionMiddleware);
app.use('/api/bff/aistack/*', authSessionMiddleware);
app.route('/', aistackRoutes);

// 服务健康结论（intellect-uid 契约消费）：浏览器只读 BFF，不持有 UID Service Token。
// 精确路径与子路径都要挂载，批量接口本身不带尾部 `/`。
for (const path of [
  '/service-health',
  '/service-health/*',
  '/api/bff/service-health',
  '/api/bff/service-health/*',
]) {
  app.use(path, authMiddleware);
  app.use(path, authSessionMiddleware);
}
app.route('/', serviceHealthRoutes);

// 系统服务配置(Application → 系统服务,unified-app-access §2.6):
// 前端 /api/bff/system-services/* → rewrite 去 /api/bff → BFF /system-services/*。
// 已登录用户可读列表;写操作在路由内要求 admin/owner(企业版 fail-closed)。
for (const path of [
  '/system-services',
  '/system-services/*',
  '/api/bff/system-services',
  '/api/bff/system-services/*',
]) {
  app.use(path, authMiddleware);
  app.use(path, authSessionMiddleware);
}
app.route('/', systemServicesRoutes);

// kb-platform 1a: catalog / status 代理（与 RAG /proxy/v1 分离）。
// 前端 /api/bff/platform/* → Vite rewrite 后 /platform/* → Go :9381。
app.use('/platform/*', authMiddleware);
app.use('/api/bff/platform/*', authMiddleware);
app.route('/', platformRoutes);

// Admin users 使用独立 admin session，由 Go/Flask 上游鉴权；不能叠加 BFF 用户 authMiddleware。
app.route('/', adminUserRoutes);

// Auth-protected routes
app.use('/api/*', authMiddleware);
app.route('/api/session', sessionRoutes);
// Admin routes (BFF-owned: whitelist, roles, resources — migrated from
// Intellect RAG Admin stubs/missing routes). Strongly-coupled admin features
// (users, services, sandbox, system settings) remain on Intellect RAG Admin :9381.
app.route('/api/admin', adminRoutes);
app.route('/api/bff/admin', inviteRoutes);

// Multi-Harness P0-前置:透明反向代理 /api/bff/proxy/v1/* → intellect-rag /api/v1/*
// Constitution Principle I (BFF-Mediated Frontend):前端所有 /api/v1/* 改经此代理。
// 未授权请求返回 401 不透传(Scenario 2)。
// 不删除/不改动现有 agent/session/admin/health 路由(SC-009 回归约束)。
//
// 路径映射:前端 /api/bff/proxy/v1/agents → Vite proxy rewrite 去掉 /api/bff
//         → BFF 收到 /proxy/v1/agents → proxyRoutes 匹配 /proxy/v1/*
//         → 透传到 intellect-rag /api/v1/agents
//
// authMiddleware 挂载到 /proxy/* (与 /api/* 并行,覆盖 proxy 路由)
// 但排除公开接口 /proxy/v1/system/config
app.use('/proxy/v1/system/config', async (c, next) => await next());
app.use('/proxy/*', authMiddleware);
// authSessionMiddleware:从 cookie 提取 imt_token 注入 AuthSession,供 proxy.ts
// 传递 sessionToken 给 fetchWithRagToken(优先于 admin JWT,实现真实身份透传)。
// 不阻塞:无 cookie 时仅不注入 session,不影响公开接口 /proxy/v1/system/config。
app.use('/proxy/*', authSessionMiddleware);
// 审计缺陷 A 修复:企业模式验证 imt_token 真实性(垃圾 cookie 不再旁路数据面)
app.use('/proxy/*', requireValidImtSession);
// LLM Gateway 代理:模型管理 /providers /models 等 → intellect-team :9091。
// 智能体编排运行时仍读取 intellect-kb-app 模型配置；默认让模型提供商页面走 RAG。
// 仅当显式设置 BFF_MODEL_PROVIDER_SOURCE=gateway 时，才把模型管理路由转给 Gateway。
const modelProviderSource = process.env.BFF_MODEL_PROVIDER_SOURCE || 'rag';
if (modelProviderSource === 'gateway') {
  // 必须在通用 proxyRoutes 之前注册,确保 LLM 路径优先匹配
  app.route('/', llmProxyRoutes);
}
// 通用代理:其余 /proxy/v1/* → intellect-rag :9380
app.route('/', proxyRoutes);

// Multi-Harness P1 (US3): BFF Agent 原生路由 /agents/*
// Constitution Principle I + II: 前端经 BFF 原生路由调 Adapter,不直连 Intellect RAG。
// 路径:前端 /api/bff/agents → Vite proxy rewrite 去掉 /api/bff → BFF 收到 /agents
//       → bffAgentRoutes 匹配 /agents/* → adapter.listAgents / getAgent / sessions CRUD
// US3:通过 AdapterRegistry.getAdapterForBackend(tenantId) 选择 Adapter。
// Canvas DSL 编辑(POST/PUT/DELETE agents)保留透传(Principle III Layer 3)。
// BackendContext 中间件仅挂载到 /agents/* (US3),不影响 /proxy/v1/* 透传路由。
// 挂载点 '/' 与 proxyRoutes 并列,路径前缀不冲突(/agents/* vs /proxy/v1/*)。
// 方案 A:企业版画布/agents 的 imt_ 透传。默认开启;BFF_ENABLE_IMT_CANVAS_AGENTS=false 关闭。
// 开启后 /canvas/* /agents/* 挂上 authSessionMiddleware,企业版已登录请求以 imt_
// (而非 RAG 超管 JWT)访问 intellect-rag。见 docs/enterprise-rag-admin-credential-analysis.md。
const enableImtCanvasAgents = isImtCanvasAgentsEnabled();

app.use('/agents/*', authMiddleware);
app.use('/agents/*', requireValidImtSession);
app.use('/agents/*', authSessionMiddleware);
// SEC-CSI-02: 企业版成员身份 fail-closed —— 解析不到 member_id 时 401/503,
// 绝不能降级为网关 Profile 无身份调用(否则可读同实例任意 run)。
app.use('/agents/*', requireEnterpriseMemberIdentity);
app.use('/agents/*', backendContextMiddleware);
app.route('/', bffAgentRoutes);

// Multi-Harness P2 (US1): Harness Admin 路由 /admin/harness-backends/*
// Constitution Principle I + V (非租户隔离) + Token Security。
// 路径:前端 /api/bff/admin/harness-backends → Vite proxy rewrite 去掉 /api/bff
//       → BFF 收到 /admin/harness-backends → harnessAdminRoutes 匹配
// 鉴权:authMiddleware(运维操作,非租户隔离,无 backendContextMiddleware)。
// 挂载点 '/' 与 bffAgentRoutes 并列,路径前缀不冲突(/admin/harness-backends vs /agents)。
app.use('/admin/harness-backends/*', authMiddleware);
app.use('/admin/harness-backends/*', requireValidImtSession);
app.route('/', harnessAdminRoutes);

// 租户级知识库服务设置。路由内对所选 tenant 实校 owner/admin(社区为超管),
// 因此不再叠加只验证企业 cookie 的 requireValidImtSession。
for (const path of ['/settings/kb-connection', '/settings/kb-connection/*']) {
  app.use(path, authMiddleware);
  app.use(path, authSessionMiddleware);
}
app.route('/', kbConnectionRoutes);

// Multi-Harness P2 (US2): Capabilities 路由 /capabilities/*
// Constitution Principle I + II + V + VIII: 前端经 BFF 查询能力,按 tenant 隔离。
// 路径:前端 /api/bff/capabilities → Vite proxy rewrite 去掉 /api/bff
//       → BFF 收到 /capabilities → capabilitiesRoutes 匹配
// 中间件:authMiddleware + backendContextMiddleware(注入 tenantId/userId)。
// 挂载点 '/' 与其他路由并列,路径前缀不冲突(/capabilities vs /agents vs /admin)。
app.use('/capabilities/*', authMiddleware);
app.use('/capabilities/*', requireValidImtSession);
app.use('/capabilities/*', backendContextMiddleware);
app.route('/', capabilitiesRoutes);

// 系统级能力路由 /features/*（统一认证等，与 harness 后端无关）。
// 前端 /api/bff/features → rewrite 去 /api/bff → BFF 收到 /features。
app.use('/features/*', authMiddleware);
app.use('/features/*', requireValidImtSession);
app.route('/', featuresRoutes);

// 运行时插件路由 /plugins/*(PawAPP 式动态装载,docs/cognitive-wargame-plugin-migration-design.md)。
// 路径:前端 /api/bff/plugins/* → Vite proxy rewrite 去掉 /api/bff → BFF 收到 /plugins/*。
// 列表/静态产物供启动引导与懒装载;install 限本地路径,定位 dev/内部可信环境。
app.route('/', pluginsRoutes);
app.route('/', pluginsChatRoutes);

// spec-008: Canvas 路由 — 画布脱离 Proxy 路由
// Constitution Principle I + III: 前端画布操作经 BFF /canvas/*,硬绑定 IntellectRagAdapter。
// Constitution Principle V: 按 BffTenant.canvasBackendId 路由,未绑定返回 503。
// 路径:前端 /api/bff/canvas/* → Vite proxy rewrite 去掉 /api/bff → BFF 收到 /canvas/*
// 中间件:authMiddleware(鉴权) + backendContextMiddleware(租户上下文注入,缺失回退 default)
// 挂载点 '/' 与其他路由并列,路径前缀不冲突(/canvas/* vs /agents/* / /admin/* / /capabilities/*)
app.use('/canvas/*', authMiddleware);
app.use('/canvas/*', requireValidImtSession);
if (enableImtCanvasAgents) app.use('/canvas/*', authSessionMiddleware);
app.use('/canvas/*', backendContextMiddleware);
app.route('/', canvasRoutes);

// Multi-Harness P4b (US1/US2/US3): BFF 统一认证路由 /api/bff/auth/*
// Constitution Principle I + V + VIII: 前端认证经 BFF,企业版用 member token(imt_*)存 HttpOnly cookie。
// 路径:前端 /api/bff/auth/* → Vite proxy rewrite 去掉 /api/bff → BFF 收到 /auth/*
// 中间件策略:
//   - 公开端点(login/register/login/channels/login/{channel}/oauth/callback)无需鉴权
//   - 需认证端点(me/logout)挂 auth-session 中间件(从 cookie 提取 token)
// authMiddleware(全局 Authorization header 校验)不拦截 /auth/*,因社区版透传用前端自带 Authorization,
// 企业版用 cookie 而非 Authorization header。
app.use('/auth/me', authSessionMiddleware);
app.use('/auth/logout', authSessionMiddleware);
app.route('/', authRoutes);

// Multi-Harness P5 (US1/US2/US3): Team/Project CRUD + Tenant 绑定路由。
// Constitution Principle I + V + VIII: 前端经 BFF 管理 intellect-team Team/Project,
// BffTenant 绑定真实 team_id 后启用实例内 Team 数据隔离。
// 真正的租户隔离通过多实例:不同 BffTenant 绑定不同 intellectBackendId(intellect-team 实例)。
// 路径映射(Vite proxy rewrite 去掉 /api/bff):
//   前端 /api/bff/admin/teams/*                     → BFF /admin/teams/*
//   前端 /api/bff/admin/projects/*                  → BFF /admin/projects/*(独立路径,对齐 intellect-team)
//   前端 /api/bff/admin/tenants/:id/binding         → BFF /admin/tenants/:id/binding
// 鉴权:authMiddleware(运维操作,非租户隔离,无 backendContextMiddleware)。
// 挂载点 '/' 与其他路由并列,路径前缀不冲突。
app.use('/admin/teams/*', authMiddleware);
app.use('/admin/teams/*', requireValidImtSession);
app.use('/admin/projects/*', authMiddleware);
app.use('/admin/projects/*', requireValidImtSession);
app.use('/admin/tenants/*', authMiddleware);
app.use('/admin/tenants/*', requireValidImtSession);
app.route('/', teamRoutes);
app.route('/', projectRoutes);
app.route('/', tenantBindingRoutes);

// spec-010 v8 B-3: Wizard 路由 /admin/wizard/*
// Constitution Principle I: 前端经 BFF Wizard 路由完成首次配置。
// 鉴权:
// - status/backend-types 公开(authMiddleware publicPrefixes)
// - probe/setup 走 authMiddleware(此处挂载)
// - setup 端点额外接受 bootstrap token(wizard.ts 内 wizardSetupAuth)
// 路径:前端 /api/bff/admin/wizard/* → Vite rewrite 去掉 /api/bff → BFF /admin/wizard/*
app.use('/admin/wizard/*', async (c, next) => {
  // 注入 BootstrapTokenManager 供 setup 端点使用
  c.set('bootstrapTokenManager' as never, bootstrapTokenManager as never);
  // 注入 TokenVault 供 setup 端点存储凭据(setCredentials)
  c.set('tokenVault' as never, tokenVault as never);
  // D-04 修复(wizard-sso):必须转发 authMiddleware 的返回值。
  // authMiddleware 对非公开路径会短路返回 401 Response;此前的裸 `await` 丢弃了它,
  // 包装中间件自身无返回 → Hono 判定 "Context is not finalized" → 500。
  // 既有 wizard 路径全部位于 publicPrefixes,该分支从未被触达,故隐患潜伏至今;
  // /admin/wizard/sso/providers 上线后首次触达暴露。
  return await authMiddleware(c, next);
});
app.route('/', wizardRoutes);

// wizard-sso-followup(A7):统一认证运行时配置管理 /admin/sso/config
// 鉴权:authMiddleware + requireValidImtSession 双层(同 harness-backends 模式)。
// 评审补强:authMiddleware 仅凭据存在性检查(任意非空 cookie/header 即放行),
// 而本路由是全局运维变更面(PUT 后即时生效,影响全员登录链路),必须叠加
// 后端实校——企业模式实校 imt_token(60s 缓存,401/502/503 fail-closed);
// 社区模式直通(与既有 /admin/* 一致,鉴权由上游/部署面承担)。
app.use('/admin/sso/*', authMiddleware);
app.use('/admin/sso/*', requireValidImtSession);
app.route('/', ssoAdminRoutes);

const port = Number(process.env.BFF_PORT) || 9390;

// ONTOWEB-KG 启动诊断（集成方案 §7）：打印一次解析结果与失败原因，baseUrl 仅留 origin。
logKgStartup();
// 上游可达性探测（R6-10）：地址填错/跨宿主时 fail-closed 关闭入口，避免「可见但全 503」。
startKgHealthMonitor();

// 系统服务配置：必须在开始监听前载入（load 是同步的），否则早到请求会读到
// 默认值并把已有配置写回去。
systemServicesStore.load();

// 启动 Store 加载(异步,不阻塞 serve 启动;加载完成前 list() 返回空数组)
harnessStore
  .load()
  .then(() => backendStore.load())
  .then(async () => {
    // 4.4.22 评审 P2-5：加载完成标记——首装态豁免只在此后生效，避免启动窗口误放行。
    markStoreReady(harnessStore);
    console.log(
      `[BFF] Stores loaded: ${harnessStore.list().length} backend(s), ${backendStore.listBackends().length} tenant(s)`,
    );

    // 配置中心 P1：从 vault 水合服务密钥内存镜像（解析层同步读镜像）。
    // 读取失败按未配置处理（fail-closed），不阻塞启动。
    const { hydrateSystemServiceSecrets } =
      await import('./services/system-services-resolve');
    const hydratedCount = await hydrateSystemServiceSecrets(tokenVault);
    if (hydratedCount > 0) {
      console.info(
        `[system-services] hydrated ${hydratedCount} service secret(s) from vault`,
      );
    }

    // spec-010 v8 B-1 (B1 修复):首次安装检测到无后端配置时,生成 Bootstrap Token。
    // 供 /admin/wizard/setup 端点鉴权(无 admin token 时通过 bootstrap token 完成首个 backend 创建)。
    // 多实例部署(BOOTSTRAP_ENABLED=false)时不生成,强制要求 admin 鉴权。
    if (harnessStore.list().length === 0) {
      bootstrapTokenManager.generate();
    } else {
      // 已有后端配置时清理可能残留的 bootstrap token
      bootstrapTokenManager.invalidate();
    }

    // 改进 1 (P0):启动时校验 intellectTenantId 配置一致性。
    // 调用 intellect-team GET /api/tenant/info (改进 6 新增公开端点),
    // 比对 HarnessBackend.intellectTenantId 与实际 INTELLECT_TENANT_ID env var。
    // 不一致 → fail-fast (process.exit(1)),防止 TEAM/RAG 租户数据分裂。
    const ok = await validateTenantConfigs(harnessStore);
    if (!ok) {
      console.error('[BFF] FATAL: Tenant config validation failed, exiting.');
      process.exit(1);
    }

    // 方案 3 (P2):启动后台定期校验 tenant 配置(60s 周期)。
    // 与启动校验不同:后台校验不 fail-fast,仅更新 tenant-status 状态,
    // 由 /health/readiness 探针反映,K8s 摘除流量而非杀进程。
    // 立即执行一次,再 setInterval。
    const { validateTenantConfigsForStatus } =
      await import('./services/tenant-status-runner');
    validateTenantConfigsForStatus(harnessStore).catch(() => {});
    const tenantCheckTimer = setInterval(() => {
      validateTenantConfigsForStatus(harnessStore).catch(() => {});
    }, 60_000);
    tenantCheckTimer.unref(); // 不阻塞进程退出

    // 预热 RAG token(后台异步,失败不阻塞 BFF 启动)。
    // 方案 A (B6): flag 默认开启(企业版走 imt_),无需预热 RAG admin token。
    if (!isImtCanvasAgentsEnabled()) {
      const { ragTokenProvider } =
        await import('./services/rag-token-provider');
      ragTokenProvider.login().catch(() => {});
    }

    // D2 wave1:aistack→网关模型目录同步器(docs/aistack-model-consumption-analysis.md
    // §7.2,2026-12-17 立项)。默认关闭;启用=AISTACK_SYNC_ENABLED=true,首周期
    // 默认 dry-run(AISTACK_SYNC_DRY_RUN=false 才写)。红线:同步目录≠同步绑定。
    if (
      (process.env.AISTACK_SYNC_ENABLED || '').trim().toLowerCase() === 'true'
    ) {
      const { startAistackSyncScheduler } =
        await import('./services/aistack-sync');
      startAistackSyncScheduler();
    }
  })
  .catch((err) => {
    console.error('[BFF] FATAL: Failed to load stores, exiting:', err);
    // P1 改进:Store 加载失败应 fail-fast,避免 BFF 在半启动状态下接收请求
    // (所有依赖 stores 的路由会返回 500,浪费调试时间)
    process.exit(1);
  });

serve(
  {
    fetch: app.fetch,
    port,
    // 评审 H1 修复:默认只绑定回环地址,BFF 不暴露到 LAN
    // (CORS 只约束浏览器,挡不住直连 curl;变更类路由如 /plugins/install
    //  需要网络层隔离)。容器/多机部署经 BFF_HOST=0.0.0.0 显式放开
    // (nginx 与 BFF 同容器时 127.0.0.1 即可达)。
    hostname: process.env.BFF_HOST ?? '127.0.0.1',
  },
  (info) => {
    console.log(
      `[BFF] INTELLECT BFF running on http://${info.address}:${info.port}`,
    );
  },
);

export default app;
