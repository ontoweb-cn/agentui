// 应用路由路径常量。
//
// 抽取自 src/routes.tsx，使需要 Routes 常量的模块不必 import @/routes
// （后者在模块加载时调用 createBrowserRouter() 创建 router 实例，会触发
// react-router 的 startNavigation 副作用，在 Jest/jsdom 环境下报错）。
//
// 所有需要 Routes 常量的代码应优先从 @/constants/routes import；
// src/routes.tsx 通过 re-export 保持向后兼容。

export enum Routes {
  Root = '/',
  Login = '/login-next',
  Logout = '/logout',
  Home = '/home',
  Datasets = '/datasets',
  DatasetBase = '/dataset',
  Files = '/files',
  Dataset = `${Routes.DatasetBase}/${Routes.Files}`,
  Agent = '/agent',
  AgentTemplates = '/agent-templates',
  Agents = '/agents',
  Explore = '/explore',
  AgentExplore = `${Routes.Agent}/:id/explore`,
  // 记忆已并入知识 hub（二级菜单）；旧路径 /memories、/memory/* 由 memories manifest 重定向。
  Memories = '/knowledge/memories',
  Memory = '/knowledge/memory',
  MemoryMessage = '/memory-message',
  MemorySetting = '/memory-setting',
  AgentList = '/agent-list',
  Searches = '/searches',
  Search = '/search',
  SearchShare = '/search/share',
  Chats = '/chats',
  Chat = '/chat',
  Tasks = '/tasks',
  TasksChat = `${Routes.Tasks}/chat`,
  TasksAgent = `${Routes.Tasks}/agent`,
  /** 旧 ONTOWEB 直连任务中心，仅保留给 302 兼容。 */
  TasksCenter = `${Routes.Tasks}/center`,
  Knowledge = '/knowledge',
  KnowledgeDataset = `${Routes.Knowledge}/dataset`,
  KnowledgeFiles = `${Routes.Knowledge}/files`,
  KnowledgeSearch = `${Routes.Knowledge}/search`,
  KnowledgeKg = `${Routes.Knowledge}/kg`,
  KnowledgeKgOntology = `${Routes.KnowledgeKg}/ontology`,
  KnowledgeKgBuild = `${Routes.KnowledgeKg}/build`,
  KnowledgeKgData = `${Routes.KnowledgeKg}/data`,
  KnowledgeKgQuery = `${Routes.KnowledgeKg}/query`,
  KnowledgeKgReasoning = `${Routes.KnowledgeKg}/reasoning`,
  KnowledgeKgAlgorithm = `${Routes.KnowledgeKg}/algorithm`,

  Skills = '/files/skills',
  ProfileSetting = '/profile-setting',
  Profile = '/profile',
  Api = '/api',
  Mcp = '/mcp',
  Team = '/team',
  Plan = '/plan',
  Model = '/model',
  Prompt = '/prompt',
  DataSource = '/data-source',
  DataSourceDetailPage = '/data-source-detail-page',
  ChatChannel = '/chat-channel',
  KnowledgeService = '/knowledge-service',
  // 平台策略与审计（用户设置内；敏感词/访问日志仅管理员可见）
  SensitiveWords = '/sensitive-words',
  GrowthRecords = '/growth-records',
  AccessLogs = '/access-logs',
  ProfileMcp = `${Routes.ProfileSetting}${Routes.Mcp}`,
  ProfileTeam = `${Routes.ProfileSetting}${Routes.Team}`,
  ProfilePlan = `${Routes.ProfileSetting}${Routes.Plan}`,
  ProfileModel = `${Routes.ProfileSetting}${Routes.Model}`,
  ProfilePrompt = `${Routes.ProfileSetting}${Routes.Prompt}`,
  ProfileProfile = `${Routes.ProfileSetting}${Routes.Profile}`,
  DatasetTesting = '/retrieval',
  Chunk = '/chunk',
  ChunkResult = `${Routes.Chunk}${Routes.Chunk}`,
  Parsed = '/parsed',
  ParsedResult = `${Routes.Chunk}${Routes.Parsed}`,
  Result = '/result',
  ResultView = `${Routes.Chunk}${Routes.Result}`,
  KnowledgeGraph = '/knowledge-graph',
  AgentLogPage = '/agent-log-page',
  AgentShare = '/agent/share',
  ChatShare = `${Routes.Chats}/share`,
  ChatWidget = `${Routes.Chats}/widget`,
  UserSetting = '/user-setting',
  Models = '/models',
  ModelsOverview = `${Routes.Models}/overview`,
  // 模型中心（v0.9 起由 models 模块统一承载，原 /aihub/models/* 已 302）
  ModelsMyModels = `${Routes.Models}/my-models`,
  ModelsFineTuning = `${Routes.Models}/fine-tuning`,
  ModelsEvaluation = `${Routes.Models}/evaluation`,
  ModelsManagement = `${Routes.Models}/management`,
  ModelsManagementService = `${Routes.ModelsManagement}/service`,
  ModelsManagementDeployments = `${Routes.ModelsManagement}/deployments`,
  ModelsManagementRoutes = `${Routes.ModelsManagement}/routes`,
  ModelsManagementProviders = `${Routes.ModelsManagement}/providers`,
  ModelsManagementInferenceBackends = `${Routes.ModelsManagement}/inference-backends`,
  ModelsManagementCacheServices = `${Routes.ModelsManagement}/cache-services`,
  // 资源域（原 models 轻量页保留部分）：资源概览与 aistack 资源列表
  ModelsResources = `${Routes.Models}/resources`,
  ModelsServiceMarket = `${Routes.Models}/service/market`,
  ModelsServiceBenchmark = `${Routes.Models}/service/benchmark`,
  ModelsServiceBenchmarkDetail = `${Routes.Models}/service/benchmark/:id`,
  ModelsServiceFiles = `${Routes.Models}/service/modelfiles`,
  ModelsGpuInstances = `${Routes.Models}/gpu/instances`,
  ModelsGpuInstanceTypes = `${Routes.Models}/gpu/instance-types`,
  ModelsGpuTemplates = `${Routes.Models}/gpu/templates`,
  ModelsGpuStorage = `${Routes.Models}/gpu/storage`,
  ModelsGpuStorageTypes = `${Routes.Models}/gpu/storage-types`,
  ModelsGpuPublicKeys = `${Routes.Models}/gpu/public-keys`,
  // 门户（intellect-uid 能力）一级菜单及其二级功能；仅能力开启时菜单可见。
  // 注意：不能使用 /portal —— ai.wust.edu.cn 的边缘 ingress 把 /portal*
  // 整体路由给旧 HIEDU Portal（hiedu-portal-gateway），刷新/直链会被截走
  // 并返回 404。改用 /uid；旧 /portal* 由 uid manifest 302 到本前缀。
  Portal = '/uid',
  /** 旧门户前缀，仅用于 302 兼容。 */
  LegacyPortal = '/portal',
  PortalDashboard = `${Routes.Portal}/dashboard`,
  // 管理菜单三分组（门户 D5 后续）：组内功能以 TAB 形式内联，TAB 状态同步 ?tab=。
  PortalSettings = `${Routes.Portal}/settings`,
  PortalOrgPeople = `${Routes.Portal}/org`,
  PortalOps = `${Routes.Portal}/ops`,
  PortalUnits = `${Routes.Portal}/units`,
  PortalRoles = `${Routes.Portal}/roles`,
  PortalApps = `${Routes.Portal}/apps`,
  PortalPersons = `${Routes.Portal}/persons`,
  PortalPersonCreate = `${Routes.Portal}/persons/new`,
  PortalProjects = `${Routes.Portal}/projects`,
  PortalClasses = `${Routes.Portal}/classes`,
  PortalDicts = `${Routes.Portal}/dicts`,
  PortalJobs = `${Routes.Portal}/jobs`,
  PortalReconcile = `${Routes.Portal}/reconcile`,
  PortalAuditLogs = `${Routes.Portal}/audit-logs`,
  PortalImports = `${Routes.Portal}/imports`,
  PortalSmtpSettings = `${Routes.Portal}/smtp-settings`,
  PortalProfile = `${Routes.Portal}/profile`,
  // 普通用户自助（门户「我的」）：仅本人数据，不依赖数据范围。
  PortalMyWorkspace = `${Routes.Portal}/my`,
  PortalMyMemberships = `${Routes.Portal}/my/memberships`,
  PortalMyInvitations = `${Routes.Portal}/my/invitations`,
  PortalRoleDetail = `${Routes.Portal}/roles/:code`,
  // 系统专区（一级菜单「系统」）：模型 / 集群 / 应用系统。
  System = '/system',
  SystemApps = `${Routes.System}/apps`,
  SystemServices = `${Routes.System}/services`,
  /** 集群专区（建设中占位页）。 */
  SystemCluster = `${Routes.System}/cluster`,
  /** 旧「应用」一级菜单路径，仅保留给 302 兼容。 */
  Applications = '/applications',
  // 应用内「系统服务」子页(unified-app-access §2.6)。
  ApplicationsServices = `${Routes.Applications}/services`,
  DataSetOverview = '/logs',
  DataSetSetting = '/configuration',
  DatasetVersions = '/versions',
  DataflowResult = '/dataflow-result',
  Admin = '/admin',
  // AIHub 能力：顶部「资源」入口（M0 为静态资源类型，M1 起由 taxonomy 驱动）。
  // /hub/:type/:assetId 为选中资源详情（右侧 workspace 区）。
  Hub = '/hub',
  HubType = `${Routes.Hub}/:type`,
  HubAsset = `${Routes.Hub}/:type/:assetId`,
  // 历史路径：保留常量供路由重定向使用，新代码一律使用 Hub 系列。
  Resources = '/resources',
  ResourcesType = `${Routes.Resources}/:type`,
  AdminServices = `${Routes.Admin}/services`,
  AdminUserManagement = `${Routes.Admin}/users`,
  AdminFileShares = `${Routes.Admin}/files/shares`,
  AdminSandboxSettings = `${Routes.Admin}/sandbox-settings`,
  /** 1b-rest：只读运行时配置（系统变量/运行环境/服务配置） */
  AdminRuntimeConfig = `${Routes.Admin}/runtime-config`,
  AdminWhitelist = `${Routes.Admin}/whitelist`,
  // 邀请码管理(企业版注册治理,2026-10-14)。
  AdminInvites = `${Routes.Admin}/invites`,
  AdminRoles = `${Routes.Admin}/roles`,
  AdminMonitoring = `${Routes.Admin}/monitoring`,
  // Multi-Harness P2 (US3):Harness 后端配置 Admin 页面。
  AdminHarnessBackends = `${Routes.Admin}/harness-backends`,
  /** kb-platform 1a catalog demo */
  AdminPlatformCatalog = `${Routes.Admin}/platform-catalog`,
  // wizard-sso-followup(A7):统一认证运行时配置设置页。
  AdminSsoSettings = `${Routes.Admin}/sso-settings`,
  // Multi-Harness P5 (US1/US2/US3):Team/Project/Tenant-binding Admin 页面。
  AdminTeams = `${Routes.Admin}/teams`,
  AdminProjects = `${Routes.Admin}/projects`,
  AdminTenantBindings = `${Routes.Admin}/tenant-bindings`,
  // spec-010 v8 B-6: 首次安装向导页面(不经过 AuthWrapper)。
  Wizard = '/wizard',
  // tgc-aihub 门户旧路由：v0.9 起仅由 src/features/legacy-aihub 做 302 兼容，
  // 页面已拆入 models / data / applications 模块。
  AihubPortal = '/aihub',
  AihubDevCenter = '/aihub/dev',
  AihubDevDatasets = `${Routes.AihubDevCenter}/datasets`,
  AihubAnnotations = `${Routes.AihubDevCenter}/annotations`,
  AihubDataAnnotations = `${Routes.AihubAnnotations}/data`,
  AihubMultiAnnotations = `${Routes.AihubAnnotations}/multi`,
  AihubAppsCenter = '/aihub/apps',
  AihubComponentsCenter = '/aihub/components',
  AihubModelsCenter = '/aihub/models',
  AihubDevFineTuning = `${Routes.AihubDevCenter}/fine-tuning`,
  // 开发专区（一级菜单「开发」）。历史 /data、/data/* 由 data manifest 302 到本树。
  Dev = '/dev',
  // 智能体专区
  DevAgents = `${Routes.Dev}/agents`,
  DevAgentTemplates = `${Routes.Dev}/agents/templates`,
  // 机器学习专区：评估在 AgentUI 原生页承载；微调走 aidevops 外链。
  DevMlEvaluation = `${Routes.Dev}/ml/evaluation`,
  // 知识图谱专区：复用 kg 页面，KgLayout 以 basePath 生成页签路径。
  DevKg = `${Routes.Dev}/kg`,
  DevKgOntology = `${Routes.DevKg}/ontology`,
  DevKgBuild = `${Routes.DevKg}/build`,
  DevKgData = `${Routes.DevKg}/data`,
  DevKgQuery = `${Routes.DevKg}/query`,
  DevKgReasoning = `${Routes.DevKg}/reasoning`,
  DevKgAlgorithm = `${Routes.DevKg}/algorithm`,
  // 数据专区
  DevDataMediaDatasets = `${Routes.Dev}/data/media/datasets`,
  DevDataDatasetNew = `${Routes.DevDataMediaDatasets}/new`,
  DevDataMetadataTables = `${Routes.Dev}/data/metadata/tables`,
  DevDataMetadataMetrics = `${Routes.Dev}/data/metadata/metrics`,
  DevDataMetadataDimensions = `${Routes.Dev}/data/metadata/dimensions`,
  DevDataAnnotations = `${Routes.Dev}/data/annotations`,
  DevDataMultiAnnotations = `${Routes.Dev}/data/multi-annotation`,
  // 开发管理专区：团队管理 / 项目管理 / 任务中心。
  DevTeam = `${Routes.Dev}/team`,
  DevProjects = `${Routes.Dev}/projects`,
  DevTasks = `${Routes.Dev}/tasks`,
  /** 旧「数据」一级菜单路径，仅保留给 302 兼容。 */
  Data = '/data',
}
