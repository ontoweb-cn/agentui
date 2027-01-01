# 调研：Phase 4 收口与加固（U18-b / U19 / U20 / U21 / U22 部署侧，2027-01-01）

模块：`kbapp-phase4`　依据：`docs/phase3-4-implementation-plan-2027-01-01.md` §3 Phase 4、
`docs/kb-app-management-consolidation-plan-2027-01-01.md` §7.8 / §7.9（D7 规划）。

## 1. 现状基线（四路并行调研结论）

### 1.1 U18-b（kb-app 运维管理身份接 UID 应用权限，D7）

| 面 | 现状（文件/行） | 缺口 |
|---|---|---|
| kb-app admin 中间件 | `internal/admin/middleware.go:24-62` `RequireAdminSession`（v2 信封，Bearer/cookie）；`:92-144` `RequireLegacyAdminSession`（legacy 信封：未认证 200+code 401、非超管 400+100，Bearer-only）。两套链路都只认 legacy 超管会话 | 无 uid 断言通道；无 `KB_LEGACY_ADMIN_SESSION` 开关 |
| 挂载链 | `internal/server/server.go`：Chain A 会话 `/api/v1/admin/{ping,login,logout,auth}`（`admin.NewHandler`）；Chain B `business`（users/keys、services、configs/envs/vars、sandbox）；Chain C `identityGroup` `/admin/v1/*`；Chain D `management`（version/log_levels/kb/fileshare，cookie/Bearer）。C 链**审计 tee 在认证之前**（actor 恒空） | 审计 actor 不统一 |
| uid 断言通道 | `internal/userauth/middleware.go:57-66` `X-UID-Assertion`（EdDSA JWS，iss=uid/aud=kb-app 可配）；`verifyUIDAssertion` 只解析 iss/aud/sub/org/iat/exp/jti/av —— **无权限点 claim**；`SubjectResolver`→`identity.Store.ResolveUserID`（id/principal_uuid/unified_id）；`av` 校验 `identity_user.auth_version` | kb-app 无法从断言直接拿到权限点 |
| uid 权限模型 | `internal/app/appmgmt.go:24` `app/<app_code>:<perm_code>`；`loadPrincipal`（`access.go:11-100`）只计 active **平台档**目录行；`GET /api/me` 暴露 `Me.Permissions`；**无 M2M/内部权限查询端点**（`/api/internal/person` 只回 av 三元组） | 需补 uid 权限点查询（M2M，复用 `sync:read`） |
| uid app 契约 | `internal/app/preflight_app.go:118-130`：kb-app = `platform-admin`（platform/assignable=false，壳 `kb-app-platform-admin`）+ `ops-read`（platform，壳 `kb-app-ops-read`），`seeds` 空（U18-a 已在） | — |
| BFF 管理面代理 | `bff/src/routes/admin-users.ts:499-517` 白名单透传 content-type/accept/authorization/cookie/xff/x-real-ip + `x-intellect-service-token`；**不转发/不解析 `X-UID-Assertion`**（uid 断言解析在 `uid-assertion-exchange.ts:148 resolveUidAssertion(sessionKey,aud)`，proxy.ts:244-250 在用） | admin 代理需附带 kb-app-aud 断言 |
| agentui 门户 | 门户三分组（`nav-groups.ts`）运行维护=jobs/reconcile/auditLogs/imports（uid 权限点门控）；`/admin/*` 旧运维控制台独立登录（`authorized-layout.tsx` localStorage admin token）；**无 kb-app 应用权限点（app/kb-app:*）任何门控** | 需门户运维入口按 `app/kb-app:platform-admin/ops-read` 门控 |
| kb-app 配置/uid 凭据 | kb-app 已有 `KB_IDENTITY_UID_BASE_URL/CLIENT_ID/CLIENT_SECRET`（uid 模式必配，uid_source.go 用 M2M `/api/oauth/token` + `/api/sync/*`） | 复用同一 M2M 凭据查权限点，无需新 Secret |

### 1.2 U19（退役 `KB_IDENTITY_MODE=local` sync-back 路径）

- `KB_IDENTITY_UID_SYNC_BACK`：`config.go:204-207,481`（`parseBoolEnv` 空值=false，**实际默认已 false**）；唯一消费点 `server.go:409-434`（local 模式下 `SyncBackProvider`：本地写 identity_* + `identity_sync_back_outbox` 写回 uid `/api/sync/teams|projects` + 周期 merge）。
- `KB_IDENTITY_MODE`：team/uid/local；`ResolveMode`（`identity.go:43-66`）；uid 模式写只读（`UIDProvider`），local 模式=独立部署（`docs/2027-01-02-kb-only-standalone-deployment-guide.md`）。
- `KB_BREAK_GLASS_ADMIN`：**尚无此键**；现有相邻键 `KB_LEGACY_IDENTITY_ADMIN`（U9 写面冻结）与 U18-b 新 `KB_LEGACY_ADMIN_SESSION`。本地超管引导=`adminuser.EnsureDefaultAdmin`（server.go:310）；本地登录=`POST /api/v1/admin/login`（`internal/admin/handler.go:100`）。
- 文档缺口：`docs/tenant-identity-ops-checklist-2026-12-01.md:14` 陈旧错误文案 `must be team or local`；无 local(+sync_back)→uid 迁移步骤；`env-vars-inventory` 未列 `KB_IDENTITY_UID_SYNC_BACK`。
- uid 侧 `/api/sync/teams|projects` 仍被 intellect-team / aidevops 等其它应用调用（不能删），kb-app 仅停止使用。

### 1.3 U20（UID 门户 API-only 页面补齐）

| 能力（uid 后端已存在） | 后端路由 / 权限 | agentui 现状 | 缺口 |
|---|---|---|---|
| 人员状态 left/suspended | `POST /api/persons/{id}/status`（person:write+范围；204；仅 left/suspended，无恢复 active API） | 无 | UI 缺 |
| claim-idp | `POST /api/persons/{id}/claim-idp`（role:admin+Scope.All；`idp_name`/`write_cas`/`confirm_merge`；person 需 `pending_account` 且 `idp_user_uuid==""`；无证据需 confirm_merge 否则 409） | 无 | UI 缺 |
| external-identity | `GET/POST /api/external-identities`、`DELETE /api/external-identities?id=`（role:admin） | 无 | 服务方法 + UI 缺 |
| 项目关闭 | `POST /api/projects/{id}/close`（projectWritePerms；仅 active；204） | 无 | UI 缺 |
| 项目负责人转移 | `POST /api/projects/{id}/transfer-owner`（`project:transfer_owner`；body `owner_person_id`；新负责人须同组织 active STAFF） | `project:transfer_owner` 权限常量已存在但未用 | UI 缺 |
| 项目黑名单 | `POST /api/projects/{id}/blacklist`（`{person_id,reason}`）、`DELETE /api/projects/{id}/blacklist/{person_id}`（projectWritePerms；204）——**无列表查询 API** | 无 | UI 缺（按人员选择增/删，无列表） |
| outbox 批量重试 | `POST /api/outbox/retry`（role:admin+Scope.All；body `{app_code?, ids?}` 或空=全部 manual；返回 `{retried,skipped,truncated}`） | 单条重试已有（`retryOutbox`）；批量缺失 | 批量按钮 + 服务方法缺 |
| 其它 API-only（本轮不做，登记） | `PUT /api/projects/{id}`、`GET /api/memberships`、`POST /api/invitations/accept`、`GET /api/attributes/{uid}`、`POST/GET /api/students`、`GET /api/units/{id}/leader`、`POST /api/units/{id}/members`、`GET /api/system/*`（已有全局 UI） | — | 留后续（见 R6） |

- BFF `/bff/uid` 代理：允许方法 GET/HEAD/POST/PUT/DELETE（无 PATCH）、路径白名单 `/api/[...]`、query 透传——U20 端点全部覆盖，无需改 BFF。
- agentui 服务层：`src/services/uid/shared/{contract,resources}.ts`；页面模式=useState+useEffect+seq 防竞态、`AppModal`、`components/page.tsx` `PageHeader/Panel/Field`、i18n `portal.*`（`locales/{zh,en}.ts`）。
- 状态/进度约定：导航 TAB 在 `nav-groups.ts`（`LEGACY_TAB_REDIRECTS` 11 条有测试钉住）。

### 1.4 U21 / U22

- U21：`kb-app docs/kbplatform-cutover-manual-2026-12-11.md` 仍是 v1（`RAG_GO_RULES` 时代口径、`/api/v1/users`→rag-go 旧说法）；`intellect-rag docs/e5-route-equivalence-ledger-2026-12-03.md` 为冻结快照；`agentui docs/frontend-architecture.md` §5.4 路由表停在旧 Admin 树、§20 文档索引无 Phase 3–4 文档；`docs/phase3-4-implementation-plan` 无 §13。
- U22：代码层已有 `GET /internal/v1/offboard/queue`（`internal/offboard/status.go`）+ Drain 日志（`offboard: drain results=… ok=… failed=… pending=… dead_letter=…`）；**无 Prometheus 指标端点**（kb-platform 无 `/metrics`、无请求计数/延迟）；**无 Grafana/PrometheusRule 资产**；reconcile 端点无请求日志、无周期调度。

## 2. 手册 ↔ 代码双向检视（步骤 2/3）

业务手册见 `docs/kbapp-phase4-manual.md`。检视发现（差异清单，随实现收口）：

| # | 手册条目 | 代码依据（目标行为） | 处置 |
|---|---|---|---|
| M-01 | 运维管理面双通道：legacy 超管会话（break-glass）∨ uid 断言 + 应用权限点 | `internal/admin/dual.go`（`RequireLegacyAdminDual`/`RequireAdminSessionDual`/`UIDAdminPermission`）；`internal/userauth.AuthenticateUIDAssertion`；`internal/uidperm`（M2M 查 `GET /api/sync/app-permissions`）；`KB_LEGACY_ADMIN_SESSION=false` 关 legacy；`ops-read` 只读 GET/HEAD | 本批实现 |
| M-02 | 审计 actor 统一（两种通道都落 `adminaudit` 的 actor=email） | `server.go` `/admin/v1` 审计 tee 移到认证之后；uid 通道合成 `adminauth.Credential{Email: identity_user.email}` | 本批实现 |
| M-03 | 门户运维入口按 `app/kb-app:platform-admin` / `app/kb-app:ops-read` 门控 | `src/pages/portal/kb-app-access.ts` + `kb-app-ops.tsx` + nav-groups `kbApp` TAB（anyOf） | 本批实现 |
| M-04 | break-glass 本地管理员开关 `KB_BREAK_GLASS_ADMIN` | `config.BreakGlassAdminDisabled`（零值安全）；`EnsureDefaultAdmin` 跳过 + `POST /api/v1/admin/login` 401 | 本批实现 |
| M-05 | `KB_IDENTITY_UID_SYNC_BACK` 默认 false 且 deprecated | `config.go` 注释 + `server.go` 启动告警；默认零 sync-back | 本批实现 |
| M-06 | 人员详情：状态 / claim-idp / 外部身份；项目详情：关闭 / 转移负责人 / 黑名单；运行维护：outbox 批量重试 | `person-detail.tsx` / `project-detail.tsx` / `jobs.tsx` + `resources.ts` 方法 | 本批实现 |
| M-07 | 路由归属权威=v2 manual；/api/v1/users 订正；AgentUI 路由表含门户三分组+kbApp | `kb-app docs/kbplatform-cutover-manual-2026-12-11.md`（v2）；`agentui docs/frontend-architecture.md` §5.5/§20；rag ledger 冻结注记 | 本批实现 |
| M-08 | 运维观测：`GET /internal/v1/metrics` + Grafana/PrometheusRule + reconcile 周期留痕 | `internal/obs`（HTTP 计数/延迟、offboard queue 抓取、reconcile gauges）；`KB_RECONCILE_REPORT_INTERVAL`；`deploy/observability/kb-app-ops/` | 本批实现 |
| M-09 | 黑名单无列表查询接口（UI 只提供按人员增/删）；人员状态无恢复 active API | uid `server.go:178-179`、`appmgmt.go:2166` | 保持，R6 登记 |
