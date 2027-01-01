# Spec：kbapp-phase4（Phase 4 收口与加固 U18-b / U19 / U20 / U21 / U22 部署侧，2027-01-01）

## 1. 范围与批准说明

- 用户指令：「调用九步交付技能实施：二、Phase 4（未开工 4 项 + 1 部署侧）」——已预先授权，按九步法连续执行至完成。
- 交付范围：
  - **U18-b**：kb-app 管理面双通道（legacy 超管会话 ∨ uid 断言 + `app/kb-app:platform-admin`/`ops-read` 权限点）；`KB_LEGACY_ADMIN_SESSION` 开关；BFF 管理代理附带 `X-UID-Assertion`；门户 kb-app 运维 TAB 权限点门控；审计 actor 统一；uid 新增 M2M 权限点查询端点。
  - **U19**：`KB_IDENTITY_UID_SYNC_BACK` 默认 false + deprecated；`KB_BREAK_GLASS_ADMIN` 开关；文档与迁移步骤。
  - **U20**：UID 门户补齐 状态变更 / claim-idp / 外部身份 / 项目关闭 / 转移负责人 / 黑名单 / outbox 批量重试。
  - **U21**：kb-app cutover manual v2、rag ledger 指针、AgentUI 路由表 §5.5 + 文档索引 §20。
  - **U22 部署侧**：kb-platform `/internal/v1/metrics`（HTTP 计数/时长 + offboard 队列抓取 + reconcile gauges）、`KB_RECONCILE_REPORT_INTERVAL` 周期留痕、`deploy/observability/kb-app-ops/`（PrometheusRule + Grafana dashboard + README）。
- 不做：生产部署/切流；`/admin/*` 旧控制台登录态改造；黑名单列表 API；人员状态恢复 active API；其它 API-only 端点（见 §4）。

## 2. 缺陷/缺口清单与实现（F-P4-01..）

| 编号 | 缺口 | 实现 | 自测证据 |
|---|---|---|---|
| F-P4-01 | kb-app 管理面无 uid 断言通道，只有 legacy 超管会话 | `internal/admin/dual.go`：`DualAuthConfig` / `RequireLegacyAdminDual` / `RequireAdminSessionDual` / `UIDAdminPermission`（`platform-admin` 全量、`ops-read` 只读；兼容 `app/kb-app:` 前缀与 `*`）；`userauth.AuthenticateUIDAssertion` 导出复用（验签/映射/av）；`internal/uidperm`（M2M `/api/oauth/token` + `/api/sync/app-permissions`，令牌/权限短 TTL 缓存、401 重试一次、https 校验、fail-closed）；`internal/server/admin_dual_wiring.go`（回填 UIDAuth/Permissions/EmailOf、登录门） | `internal/admin/dual_test.go`（5 例）+ `internal/uidperm/client_test.go`（3 例） |
| F-P4-02 | uid 无权限点查询端点 | `internal/app/appperm_lookup.go` `AppPermissionsForSubject`（复用 loadPrincipal，仅平台档、revoked 剔除）；`internal/api/server_app_permissions.go` + `server_sync_write.go` 路由 `GET /api/sync/app-permissions`（M2M scope `sync:read`，app_code=token aud 禁跨应用） | `internal/app/appperm_lookup_test.go`、`internal/api/server_app_permissions_test.go` |
| F-P4-03 | 无 `KB_LEGACY_ADMIN_SESSION` 开关；legacy 登录在关闭时未禁 | `config.LegacyAdminSessionDisabled`（KB_LEGACY_ADMIN_SESSION，默认 false=启用）；`server.go` 装配 `dualAuth.LegacySessionEnabled=!disabled...`；`legacyAdminLoginGate`（POST /login → 401） | `internal/config` `TestLoadAdminDualAndBreakGlassSwitches`；dual 测试 `TestDualLegacySessionDisabled` |
| F-P4-04 | `/admin/v1` 审计 tee 在认证之前 → actor 恒空；uid 通道无 actor | server.go 调整 `/admin/v1` 链顺序（认证 → 审计 → 写面冻结门）；uid 通道合成 `adminauth.Credential{Email:identity_user.email}`（缺失回退 localID） | `internal/server` 全量套件；代码检视 |
| F-P4-05 | BFF 管理代理不附带 uid 断言 | `bff/src/routes/admin-users.ts`：存在 `bff_idp_session` 时 `resolveUidAssertion(sessionKey, BFF_UID_ASSERTION_AUD_RAG||'kb-app')` → `X-UID-Assertion`；`AdminUserRouteDeps.resolveUidAssertion` 可注入 | `bff/src/routes/admin-users.test.ts` 2 例（含 AUD 覆盖/无会话不带头） |
| F-P4-06 | 门户无 kb-app 应用权限点门控 | `src/pages/portal/kb-app-access.ts`（`kbAppAdminAccess`）+ `kb-app-ops.tsx` + `nav-groups.ts` `kbApp` TAB（`anyOf` 扩展）、`operations.tsx` 面板映射、i18n zh/en | `kb-app-access.test.ts` 5 例、`group-page.test.tsx` kbApp 门控 1 例 |
| F-P4-07 | U19：sync-back 未标 deprecated；无 `KB_BREAK_GLASS_ADMIN`；本地管理员路径无开关 | config 注释 + `IdentityUIDSyncBack` deprecated；`BreakGlassAdminDisabled`（KB_BREAK_GLASS_ADMIN）→ 跳过 `EnsureDefaultAdmin` + 登录门；启动告警日志；ops checklist §9 + env inventory 三行 | config 测试；代码检视 |
| F-P4-08 | U20：7 项 API-only 操作无 UI（状态/claim-idp/external-identity/项目关闭/转移负责人/黑名单/outbox 批量重试） | `services/uid/shared/{contract,resources}.ts` 新增 10 个方法 + 8 类型；`person-detail.tsx`（状态/claim-idp/外部身份面板+3 弹窗）；`project-detail.tsx`（关闭/转移/黑名单 4 弹窗+按钮）；`jobs.tsx`（批量重试按钮+结果）；i18n zh/en | `person-detail-u20.test.tsx` 6 例；type-check rc=0；jest portal 243 例 |
| F-P4-09 | U21：cutover manual 陈旧；rag ledger 无指针；AgentUI 路由表/文档索引缺 Phase 3–4 | cutover manual v2 重写；rag ledger 顶部注记；frontend-architecture §5.5 + §20；本批 outline/manual/report 等 | 文档检视 |
| F-P4-10 | U22：无 Prometheus 指标、无 Grafana/告警资产、reconcile 无留痕 | `internal/obs/{metrics,metrics_test}.go`（`GET /internal/v1/metrics` 服务令牌门；HTTP 计数+时长 by surface；offboard queue 抓取时查库；reconcile gauges）；`identity/reconcile_metrics.go`（`ReconcileSummary`）+ handler 日志；`server/obs_wiring.go` + `KB_RECONCILE_REPORT_INTERVAL` ticker；`deploy/observability/kb-app-ops/`（PrometheusRule 5 告警、Grafana 9 面板、README） | `internal/obs` 3 例；`internal/identity` 套件；JSON 校验 |

## 3. 设计取舍

1. **权限点来源**：uid 断言不携带权限点（签发链与 BFF 均无）；选「kb-app 用既有 uid M2M 凭据向 uid 查 `GET /api/sync/app-permissions`」而不是扩断言 claim——零新 Secret、零改动 signer/uid 验证器/BFF 断言签发；代价是每管理员首次/每 30s 一次 uid 查询（`uidperm` 缓存）。
2. **通道尝试顺序**：legacy 会话优先；legacy 不可用/关闭时才看断言。BFF 会为 SSO 会话附带断言，而旧控制台用户仍持 legacy token —— 两通道并存时不互相干扰；`X-UID-Assertion` 存在但无效且无有效 legacy 时 → 401（不降级）。
3. **只读语义**：`ops-read` = 仅 `GET/HEAD/OPTIONS`；legacy 面拒绝口径 400+code 100（Not admin），v2 面 403/40301。
4. **`KB_BREAK_GLASS_ADMIN` 与 `KB_LEGACY_ADMIN_SESSION`**：两者任一为 false 即关闭 legacy 会话通道；`KB_BREAK_GLASS_ADMIN=false` 另禁本地超管登录与默认引导；两个 switch 都做成零值安全（`...Disabled` 字段，config 缺省启用）。
5. **门户运维入口**：新增运行维护 `kbApp` TAB 作为权限点门控入口（链接到既有 `/admin/*` 控制台页面）；不改造旧控制台登录态（break-glass 保留）。
6. **U20 黑名单**：后端只有增/删 API、无列表查询——UI 提供按人员选择增/删（R6-P4-04）；不改 uid 存储以控制交付面。
7. **U22 指标**：不引第三方 prometheus 客户端；kb-platform 进程内计数器 + 抓取时读队列表；`kb_reconcile_*` 由周期/手动报告刷新（无报告时无序列，告警不误报）。

## 4. 受限注记（R6，报告同款）

| # | 注记 |
|---|---|
| R6-P4-01 | **未发版/未切流**：kb-app / uid / agentui 改动未发版；新行为随下一列车生效。 |
| R6-P4-02 | **U18-b 生产前置**：uid 应用管理须有 kb-app 应用的 active 平台档目录行（`platform-admin`/`ops-read`）并挂到角色/IdP Role 壳；kb-app 依赖 uid M2M 凭据与新的 uid `/api/sync/app-permissions`；BFF 注入依赖 IdP 直通交换链（`resolveUidAssertion` 可用）；`KB_LEGACY_ADMIN_SESSION`/`KB_BREAK_GLASS_ADMIN` 默认 true，切 false 前先双通道验证。 |
| R6-P4-03 | 审计 actor：uid 通道=identity_user.email（缺失回退本地 id）；legacy=email。 |
| R6-P4-04 | U20 遗留 API-only：黑名单无列表查询（UI 按人员增/删）；人员状态无恢复 active API；`PUT /api/projects/{id}`、`GET /api/memberships`、`POST /api/invitations/accept`、`GET /api/attributes/{uid}`、`POST/GET /api/students`、`GET /api/units/{id}/leader`、`POST /api/units/{id}/members` 等未做。 |
| R6-P4-05 | 门户 `/admin/*` 旧控制台保留 legacy 登录（break-glass），未改 uid 登录态；门户侧入口=kbApp TAB。 |
| R6-P4-06 | U19：`KB_IDENTITY_UID_SYNC_BACK` 显式 true 仍可运行（有 deprecated 告警），计划下版本移除；local 独立部署形态保留；local→uid 迁移命令未在真实库演练。 |
| R6-P4-07 | U22：指标进程内无持久化；`kb_reconcile_*` 需配 `KB_RECONCILE_REPORT_INTERVAL`（或手动 reconcile）才有序列；Prometheus 抓取/Grafana 规则为模板未入 ArgoCD 未 apply；告警阈值为建议值。 |
| R6-P4-08 | 测试边界：U20 项目关闭/转移/黑名单与 outbox 批量重试无组件级 jest（仅 type-check + 服务层路径检视）；无浏览器走查/未触生产。 |
| R6-P4-09 | rag 仓仅 docs 注记（e5 ledger 冻结指针），无代码改动。 |
