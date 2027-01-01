# kb-app 管理面归属收口与统一身份整合方案（含方案评审）

- 日期：2027-01-01
- 状态：**方案稿（待评审 / 待拍板，本轮不写实现代码）**
- 范围：intellect-uid、intellect-kb-app、agentui（BFF + 前端）、intellect-rag、intellect-dsl、intellect-mem
- 触发：AgentUI `https://ai.wust.edu.cn/setting/profile` 的用户名/时区/头像/密码四项缺陷分析
- 补充约束（用户 2027-01-01 口头补充，本版据此完善）：
  1. intellect-uid 与 kb-app **长期共存**，由 intellect-uid 管理 kb-app 的用户、租户等（统一身份管理）；
  2. kb-app 的用户 / 租户 / 统一身份管理**合并到 uid 或用 uid 现有功能替换**；
  3. 其余不在 kb-app 的业务面（管理）功能**迁移到 kb-app**。
- 前置事实：生产 `ai.wust.edu.cn` 为 `authMode=intellect-enterprise`（统一认证 SSO + gateway），kb-app 运行在 `KB_IDENTITY_MODE=uid`（UID 为身份上游），kb-platform 进程具备 `KB_PLATFORM_DB_DSN` 数据库连接与共享表读写能力。

---

## 0. 结论摘要（TL;DR）

1. **三层所有权模型**（目标态）：
   - **身份与管理平面 → intellect-uid**：人员、单位/组织、项目、角色、应用注册、应用权限点、授权、外部身份绑定、导入/导出、对账、审计、通知/SMTP、M2M/断言签发。kb-app 的 `/admin/v1/*`（人员/租户/团队/项目 CRUD）与 `/api/v1/admin/users*` 身份管理面退役或改为只读投影，管理入口统一到 UID 门户（AgentUI 已内嵌 `/uid` 门户）。
   - **KB 平台管理平面 → intellect-kb-app**：用户偏好（avatar/timezone/language/color_schema）、KB 入口 key（`api_token`）、模型配置、数据源连接器、聊天渠道、系统运行配置、Langfuse、任务取消、记忆/搜索/Agent/MCP 等业务域。
   - **引擎执行与数据平面 → rag-go / dsl / mem**：datasets / documents / chunks / retrieval / chats / files / workspace、dsl 执行、mem 存储与检索等保持纯引擎；传输统一经 kb-app 门面，不迁移数据面实现。
2. **Profile 问题根因与归属修正**：偏好字段（`avatar/timezone/language/color_schema`）属于**应用级用户偏好**，uid 的 Person 数据模型没有这些字段（`internal/domain/domain.go:97-123`）。方案：**身份字段（name/email/person_no/status/角色）由 uid 权威、kb-app 只读投影**；**偏好字段落 kb-app 新表 `kb_user_preferences`**，由 kb-app 新增 `GET/PATCH /api/v1/users/me` 提供；BFF `/auth/me` 的企业模式合并源从 rag-go 切换为 kb-app，新增 BFF `PATCH` 路由；AgentUI 资料页保存改走 BFF。企业/SSO 下“用户名/邮箱”改由 uid 管理（资料页只读展示），不再保留可编辑但不可保存的假入口。
3. **身份管理替换的硬前置**（评审新增两项）：
   - `uid` 删除/停用人员后，KB 侧必须有 **offboarding 级联**（停用投影、吊销 `api_token`、清理/停用数据集、记忆、文件等），不能只删 kb-app 的 `adminuser` 管理 API 而让数据与 key 残留（当前完整级联只在 rag-go `DELETE /api/v1/admin/users/{email}`，kb-app 恒 501）；
   - 旧共享 `user`/`tenant` 表仍有读取消费方（`tenantapi` 的 `/api/v1/tenants*` join 旧 `user`、`searchapp`、rag 社区登录），退役 `adminuser` 写入口前必须迁移这些读取或保持兼容行同步，否则成员/搜索功能断裂。
   另：intellect-uid 是**身份主数据 + RBAC + 应用注册控制面**，不是登录服务（无登录/会话/密码存储，认证由外部 IdP/断言完成）；kb-app 的部署租户单例（`identity_tenant`）不属于 uid 的 tenant 概念，保留 kb-app 配置。
4. **其余管理面的迁移清单**：rag-go 仍有约 12 类管理面（用户资料/默认模型/模型供应商/连接器/聊天渠道/系统运行配置/Langfuse/任务取消/插件工具/旧版 admin 管理面/社区认证等）；mem-server 有 2 条管理面缺口（`forgotten`、`admin/tasks` 列表/详情）；dsl-service **0 条管理接口**（16 条全为执行 + `/healthz`），无需迁移。完整清单见 §2.4。
5. **评审结论**：方案**有条件通过**。P0 发现 5 项（offboarding 级联缺失、身份/偏好边界与展示名编辑权、模型配置多真源风险、“业务面”范围歧义、旧共享 `user`/`tenant` 读取消费方未迁）已回写进方案并设置阶段门（Phase 2 / Phase 3）。P1 10 项、P2 6 项详见 §7.2。

---

## 1. 背景与问题

### 1.1 Profile 缺陷分析回顾（上一轮）

生产 `ai.wust.edu.cn` 为 `authMode=intellect-enterprise`（统一认证 SSO + gateway）。四项缺陷的根因链：

| 现象 | 根因 | 证据 |
|---|---|---|
| 用户名/头像/时区显示为空或默认值 | 企业版 `GET /api/bff/auth/me` 只映射 gateway `/api/members/me` 的 `member_id/display_name/role/email`；资料页读取的 `nickname/avatar/timezone` 恒为 `undefined` | `bff/src/routes/auth.ts:673` 起的 enterprise 分支；`src/utils/api.ts:62` `setting = /api/bff/proxy/v1/users/me` |
| 用户名框视觉过小/与其他栏不一致 | 空内容导致高度塌陷（14px vs 其他栏 34px），实际宽度一致（均 424px） | 复现 mock：`/tmp/profile-mock/index.html`（非仓库资产） |
| 用户名/时区保存无反应 | 弹窗共用 `baseSchema` 同时校验 `userName` + `timeZone`，隐藏字段为空时校验静默失败；时区值用展示名（`GMT+08:00 Asia/Shanghai`）而非 IANA id；`DEFAULT_TIMEZONE` 用 `tz.name` 对比 `navigator.timeZone` 永不命中 | `src/pages/user-setting/profile/index.tsx` 原 `baseSchema`、`src/constants/setting.ts:57-60` |
| 头像保存不生效 | 头像上传走 `PATCH /api/bff/proxy/v1/users/me` → rag-go `handleUserPatch`；生产用户行 id 为 `mem_<hex>`，旧实现写 `Caller.UserID`（剥掉 `mem_` 的裸 id）命中 0 行仍回 `code:0 success`，静默丢失 | `intellect-rag/internal/httpapi/user_write_routes.go:310`（修复前）；`user_write.go:206` |
| 中文界面弹窗标题显示 “Edit Time Zone” | 弹窗标题是硬编码英文对象 `modalTitle`，未走 i18n | `src/pages/user-setting/profile/hooks/use-profile.ts:29-33` |
| 密码功能 | 密码弹窗 → `rsaPsw()`（Base64+RSA）→ rag-go `PATCH /users/me` 校验/写 `user.password`（scrypt 哈希）；仅社区版 `POST /api/v1/auth/login` 使用。SSO 用户由 gateway/统一身份认证登录（生产 `members.password_hash` 为空），rag 密码修改对登录**无作用**；gateway 无自助改密接口（仅管理员重置通道） | `intellect-rag/internal/httpapi/user_write_routes.go:57,310`；生产 `members` 表实测 `has_pw=f` |

> 上一轮修复（工作区已改、**未提交未发版**）：agentui 前端资料页布局/时区/标题/密码提示、BFF 企业 `/auth/me` 合并 rag profile、rag-go `PATCH /users/me` 目标行与 `requireSelf` 修复（`mem_` 成员行）；对应单测全绿。该修复是**止血**，本方案解决归属层的根因。

### 1.2 深层矛盾（为什么不能只修 bug）

- **身份数据三处分裂**：gateway `members`（登录/显示名/角色）、kb-app `identity_*`（UID 投影/成员关系/本地扩展）、rag `user`（偏好/密码哈希/默认模型）。企业 SSO 下 rag `user` 的 `password` 无意义、`nickname` 常是 `mem_<hex>` 合成值；同一个人的属性跨越 3 个服务。
- **管理面与引擎错配**：`profile/preferences` 本属应用级用户设置，却挂在 rag 引擎 `/api/v1/users/me`；BFF `/auth/me` 被迫二次调用 rag 并拼接两套身份头（`X-Intellect-User/Tenant/Role` + `X-Intellect-Service-Token`）；rag-go 成为资料读写链路的单点，且与“引擎纯执行、kb-app 管理”的目标相悖。
- **管理入口重复**：AgentUI 同时存在两套管理 UI——内嵌的 **UID 门户**（人员/单位/项目/角色/应用/权限/审计/导入导出/对账/SMTP：`src/pages/portal/*`，经 `/api/bff/uid/*`）与 **kb-app/旧管理端**（`/admin/users`、`/admin/teams`、`/admin/projects`、`/admin/tenant-bindings` 以及 `/setting/team`）；kb-app 的 `/admin/v1/*` 在 uid 模式下写操作本就只读（`ErrModeReadOnly`），继续保留只会制造“看似能管、其实 403”的假入口。
- **UI 与接口归属未收口**：`kb-app` 文档 `docs/kbplatform-cutover-manual-2026-12-11.md:20` 明确 `/api/v1/users` 归 rag-go；统一门面 v2 只统一了**传输层**（经 kb-app 门面），**归属层**（哪个服务拥有管理能力）没有完成。

### 1.3 本次补充约束与目标

- **长期共存**：intellect-uid 与 kb-app 是两个独立进程/独立库（《合并可行性分析》方案 E：不合并进程、不合并库、不做代码级强耦合）；kb-app 通过 UID 的 M2M `/api/sync/*`、断言、签名 JWKS 协作。
- **身份管理上收 UID**：kb-app 的人员/租户/团队/项目/角色/应用授权管理面由 uid 现成能力替换或合并；kb-app 只保留**只读身份投影**（用于 ACL/PDP 与离线可用）与本地扩展。
- **业务管理面归 kb-app**：除身份/组织/租户/角色/应用授权外的业务管理功能（资料偏好、模型配置、连接器、渠道、系统运行配置、任务取消、记忆管理缺口等）迁到 kb-app；数据面（引擎）不迁。

---

## 2. 现状盘点

### 2.1 kb-app 现有管理面（对照基线）

| 域 | 路径 / 实现 | 归属现状 | 证据 |
|---|---|---|---|
| 管理会话/自述 | `POST /api/v1/admin/login|logout`、`GET /api/v1/admin/auth|ping|version|log_levels` | kb-app（legacy 共享 `user` 超管会话） | `internal/admin/handler.go:70-87`、`internal/admin/log_levels_handler.go:39-40` |
| 用户与 API Key（legacy） | `/api/v1/admin/users*`（13 op：list/create/detail/delete(501)/password/activate/superuser/datasets/agents/keys） | kb-app `adminuser`，直接写共享 `user/tenant/tenant_membership/api_token` 表 | `internal/adminuser/handler.go:84-97`、`internal/adminuser/users.go:171-180` |
| 服务/配置/环境/变量/沙箱 | `/api/v1/admin/services*`、`configs`、`environments`、`variables`、`sandbox/*` | kb-app `adminservice/adminconfig/adminsandbox` | `internal/adminservice/handler.go:102-106`、`internal/adminconfig/handler.go:106-110`、`internal/adminsandbox/handler.go:102-107` |
| KB 类型/执行/文件共享 | `/api/v1/admin/kb/types*`、`/kb/executions*`、`/files/shares` | kb-app `adminkb/adminfileshare` | `internal/adminkb/handler.go:128-132`、`internal/adminfileshare/handler.go:53` |
| 统一身份管理（重复面） | `/admin/v1/tenants|users|teams|projects|memberships|sync/*` | kb-app `identity`；**uid/team 模式下写操作返回 `ErrModeReadOnly`（403）**，仅读与同步触发可用；数据是 uid/team 的投影 | `internal/identity/handler.go:23-53`、`internal/identity/provider.go:232-311` |
| 平台自述/catalog | `/api/v1/platform/*`（status/hardware/ping/queue/ingestors/all-models/reports + catalog instances） | kb-app `platform/catalog` | `internal/platform/handler.go:62-84`、`internal/catalog/handler.go:31-59` |
| 用户面业务域 | `/api/v1/memories*`、`messages*`（20 条，含 7 条 mem admin 兼容）、`searches*`（7）、`agents*`/`agentbots*`（canvas/execution/webhook/file/webhooks）、`tenants*`+`whoami`（6）、`mcp/servers*`（7） | kb-app `memory/searchapp/agentflow/tenantapi/mcpapi` | `internal/memory/handler.go:93-119`、`internal/searchapp/handler.go:81-90`、`internal/tenantapi/handler.go:36-51`、`internal/mcpapi/handler.go:47-59` |
| 内部裁决 | `/internal/v1/identity/resolve`、`kb-auth`、`facade-auth` | kb-app `identity/kbgate` | `internal/kbgate/kbgate.go:293`、`internal/kbgate/facadeauth.go:42` |
| 身份投影与同步 | `identity_*` 表（tenant/user/team/project/membership/link + `kb_*_ext`）、`/api/sync/*` 拉 uid、`/api/sync/teams|projects` 写回（仅 local 模式）、`TeamAliasLookup` | kb-app；生产 `KB_IDENTITY_MODE=uid` | `internal/dao/migrate_identity_postgres.sql:7-241`、`internal/identity/source.go`、`internal/identity/syncback.go:1-29`、`internal/identity/team_alias.go:18-53` |

**明确缺口**：kb-app **没有任何用户自助 profile / preferences 接口**（全仓 grep `users/me`、`preference` 零命中）；`/api/v1/whoami` 只回 `user_id/tenant_id/channel`（`internal/tenantapi/handler.go:54-60`）。

### 2.2 intellect-uid 现有能力（已有功能，可直接替换）

intellect-uid 主路由集中在 `internal/api/server.go:74-250`（124 条 `mux.Handle` 注册，另有 M2M/sync 路由），核心域：

| 域 | 代表接口 | 能力说明 |
|---|---|---|
| 人员管理 | `/api/persons*`（list/create/get/update/status/transfer/relations/PII/password-reset/claim-idp）、`/api/me`、`/api/me/summary|memberships|invitations` | 人员档案（`principal_uuid`/`person_no`/`name`/`email`/`staff_no`/`student_no`/`account_name`/`status`/`tenant_role`/`auth_version`，`internal/domain/domain.go:97-123`）；**无 avatar/timezone/language/color_schema** |
| 组织/单位 | `/api/units*`（CRUD/leader/impact/members/disable/merge/dissolve）、`/api/classes*`、`/api/students*`、`/api/dicts*` | 行政树/单位成员/班级/字典 |
| 项目 | `/api/projects*`（CRUD/publish/close/transfer-owner/members/blacklist/app-links） | 项目负责人/成员/邀请/黑名单 |
| 角色/权限点 | `/api/roles*`、`/api/role-permissions`、`/api/role-assignments` | 本地权限点 + 应用权限点三档（平台/项目/团队）；角色可携带平台档点（`docs/uid-app-perm-tier-manual.md`） |
| 应用注册与授权 | `/api/apps*`（注册/注销/purge/权限目录/角色映射/preflight/bindings/project-links/unit-links/grants/reconcile）、`/api/app-contracts`、`/api/idp-applications` | 应用 = 接入统一身份的业务系统；应用权限、授权、自动建链 |
| 外部身份 | `/api/external-identities*`、`/api/persons/{id}/claim-idp` | IdP 账号绑定/解绑/认领 |
| 审计/导入导出/对账 | `/api/audit-logs`、`/api/imports*`、`/api/exports*`、`/api/reconcile*`、`/api/outbox*`、`/api/jobs*`、`/api/memberships`、`/api/attributes/{unified_id}` | 操作审计、批量导入导出、漂移对账、同步 outbox |
| 通知/设置 | `/api/settings/smtp*`、`/api/settings/notify-templates*` | SMTP 配置与统计、通知模板预览/重置 |
| 同步（M2M） | `/api/oauth/token`、`/api/sync/{persons,teams,projects,team-memberships,project-memberships,tenants,health}`、`POST /api/sync/teams|projects`（写回，白名单） | kb-app 通过 M2M 增量拉取；载荷含 `principal_uuid/person_no/name/email/status/tenant_role/auth_version`（`internal/app/syncfeed.go:126-150`） |
| 认证/断言 | `X-UID-Assertion`（EdDSA）验签、JWKS、`/api/me`、signer 签发、`av` 强制下线 | kb-app/mem/rag 按断言/服务令牌协作；生产已开启 |
| 门户前端 | AgentUI 内嵌 `/uid` 门户：`src/pages/portal/*`（persons、units、projects、roles、apps、app-detail、role-detail、audit-logs、imports、jobs、reconcile、smtp-settings、dicts、classes、operations、my-workspace/profile 等） | 用户/租户/角色/应用管理 UI **已存在**，无需新建 |

> 结论：kb-app 的 `/admin/v1/*` 与 `/api/v1/admin/users*` 身份管理面属于**重复建设**；uid 不仅覆盖人员/组织/项目/角色/应用授权，还有审计、导入导出、对账、通知、应用权限分级。kb-app 的 `identity_*` 投影、本地扩展与 `api_token` 则不是 uid 的职责。

**uid 定位澄清（评审补充）**：

- **不是登录服务**：`intellect-uid` 没有登录页、会话、密码存储、OAuth/OIDC provider、忘记密码/改密/注册路由（`internal/api/server.go` 无 `login/logout/forgot/change-password` 路由）；认证由外部 IdP（intellect-auth/Casdoor/oauth2-proxy）完成，uid 只消费 `X-UID-Assertion`（EdDSA）并解析到本地 `person`。管理员的“密码重置”是向 IdP 写回的运维动作（`POST /api/persons/{id}/password-reset` → `/api/set-password`，拒绝自助重置，`internal/app/password.go:47-54`）。
- **无偏好字段**：`person` 表/`domain.Person` 没有 avatar/timezone/language/color_schema/nickname（`internal/domain/domain.go:97-123`）；应用级用户偏好必须归 kb-app。
- **应用授权模型**：无独立 `app_authorization` 表；由 `app_registry` + `app_permission`（platform/project/team 三档）+ `app_grant` + `app_role_map` + `project_app_link`/`unit_app_link` 组成（`internal/migrations/postgres/0007_app_registry.sql` 等）；`/api/app-contracts` 内置契约目前只有 `ai-devops`、`aistack`（`internal/app/preflight_app.go:63-118`），**kb-app 未登记内置契约**，其应用权限目录需在 uid 侧通过应用管理导入/登记。
- **服务健康/系统面**：`GET /api/system/services|services/{name}|status`（`X-UID-Service-Token` 或断言，`internal/api/server_system_health.go`）。
- **同步面**：`POST /api/oauth/token`、`GET /api/sync/{tenants,persons,teams,projects,team-memberships,project-memberships,health}`、`POST /api/sync/teams|projects`（sync:write 白名单，`internal/api/server_sync_write.go:26-40`）；`UID_M2M_ENABLED` 门控。
- **数据模型规模**：`internal/migrations/{mysql,postgres}` 共 23 版（`0000`–`0022`），主要表 `person/person_unit/unit_member/org_unit/project/project_member/project_invitation/project_blacklist/class_unit/student_record/external_identity/dict_item` + RBAC（`role/role_assignment/auth_jti`）+ 应用治理（`app_registry/app_permission/app_grant/app_role_map/app_role_link/app_role_shell/app_sync_entity`）+ 运行表（`sync_outbox/sync_log/person_change_log/biz_audit_log/reconcile_state/export_job/smtp_config/notify_template/sync_sequence/sync_change`）。

### 2.3 kb-app 与 uid 的现有契约（替换的基石，已生产运行）

| 事实 | 证据 |
|---|---|
| 生产 kb-platform：`KB_IDENTITY_MODE=uid`、`KB_IDENTITY_UID_BASE_URL=https://ai.wust.edu.cn/uid-api`、`KB_IDENTITY_SERVICE_TOKEN`、`KB_GGATE_DB_DSN`、`KB_PLATFORM_DB_DSN` 均就绪 | 生产 pod 环境变量实测（`intellect-rag` pod） |
| kb-app `UIDSource` 调 uid `/api/sync/*` 增量同步，seq 水位；`identity_user` 带 `principal_uuid/unified_id/auth_version/tenant_role` | `internal/identity/source.go`、`internal/identity/sync.go`、`internal/dao/migrate_identity_postgres.sql:25-120` |
| uid 同步载荷已含 `tenant_role`（显式租户档 owner/admin/normal）与 `auth_version`、`principal_uuid` | `intellect-uid/internal/app/syncfeed.go:126-150` |
| kb-app `userauth` 断言通道：`sub`（principal_uuid）→ 本地 `identity_user.id`（`ResolveUserID`），`av` 比对；**header 通道返回原始 `X-Intellect-User`（如 `mem_*`）** | `internal/userauth/middleware.go:271-315`、`internal/identity/store_sync.go:220-246` |
| team 成员 id（`mem_<hex>`）→ uid person_no → 本地 uid 用户的别名桥（`TeamAliasLookup` + `KB_IDENTITY_TEAM_ALIAS_OVERRIDES`） | `internal/identity/team_alias.go:18-53`、`internal/identity/resolve.go:134-172` |
| 带 `mem_*` 的用户在 kb-app `userauth` header 通道下 `UserID(c)=mem_*`，解析本地身份需经 `identity.Resolver`（`/internal/v1/identity/resolve` 或 `TeamAliasLookup`） | `internal/identity/resolve.go:87-172` |
| uid 模式**没有全量对账**：`UIDSource` 忽略 `since`，无全量 ID 列表端点，删除只依赖 `deleted=true` 条目（`uid_source.go:125-131,242-245`）；`identity_link` 唯一约束 `(entity, local_id)` 使一个本地用户只能挂一个 IdP 身份（`migrate_identity_postgres.sql:99-111`） | `internal/identity/uid_source.go:125-131,242-245` |

### 2.4 不在 kb-app 的管理功能清单（现状，含归属建议）

> 口径：kb-app 已承接的旧实现不算缺口；下表按仓库列出**管理/业务管理面**，不含引擎数据面（datasets/documents/chunks/retrieval/chats 等保留在 rag-go）。

#### 2.4.1 rag-go

| # | 管理功能 | 路由（方法 + 路径） | 位置 | kb-app 有对应？ | 目标归属（本方案） |
|---|---|---|---|---|---|
| 1 | 用户资料/偏好 | `GET/PATCH /api/v1/users/me` | `intellect-rag/internal/httpapi/user_routes.go:31`、`user_write_routes.go:60`；数据 `internal/metadata/user_profile.go:144`、`user_write.go:216` | ❌ | **kb-app 新 profile 域**（身份字段读 uid 投影，偏好 `kb_user_preferences`）；社区模式回退 rag |
| 2 | 用户默认模型/租户模型配置 | `GET/PATCH /api/v1/users/me/models` | `user_routes.go:32`、`user_write_routes.go:61` | ❌（kb-app 仅 `/platform/all-models` 只读字典） | kb-app 模型配置域（Phase 3，需先定模型真源 ADR） |
| 3 | 模型供应商/实例/模型管理 | `/api/v1/providers*`（17 条）、`GET /api/v1/models`、`GET/PATCH /api/v1/models/default` | `providers.go:156-181`、`batch3.go:115-117` | ❌（新 model-center 走 aistack，非本表） | kb-app 模型配置域（Phase 3 门控） |
| 4 | 数据源连接器管理 | `/api/v1/connectors*`（17 条：CRUD/日志 6、test/rebuild/sync/sync-due 4、Google Drive/Gmail/Box OAuth web 7） | `connector_routes.go:26-28`、`connector_write_routes.go:37-39`、`connector_ops_routes.go:46-51`、`oauth_connector_routes.go:192-205` | ❌ | kb-app 连接器域（Phase 3） |
| 5 | 聊天渠道管理 | `/api/v1/chat-channels*`（6 条：CRUD + `/runtime`） | `chat_channel_routes.go:31-36` | ❌ | kb-app 渠道域（Phase 3） |
| 6 | 系统运行/配置 | `/api/v1/system/*`（12 条：ping/version/healthz/config/status/oceanbase/status/config/log GET+PUT/storage/config GET+PUT/app/permissions/stats）、根探针 `/live|/readyz|/healthz|/status|/internal/whoami` | `batch3.go:102-117`、`routes.go:328-331` | ⚠️ 部分重叠（kb-app 有 `admin/version|log_levels|services|configs|environments|variables`；**缺** storage/config、system stats/status、oceanbase、app permissions） | kb-app 运行域补齐（Phase 3）；进程探针保留各引擎 |
| 7 | Langfuse 凭据 | `GET/POST/PUT/DELETE /api/v1/langfuse/api-key` | `langfuse_routes.go:38-40`、`system_stats.go:133` | ❌ | kb-app 租户集成配置（Phase 3，可后置） |
| 8 | 任务取消 | `POST /api/v1/tasks/{task_id}/cancel`、`PATCH /api/v1/tasks/{task_id}` | `batch3.go:102-103` | ❌（kb-app 有 `/admin/kb/executions*` 聚合） | kb-app 执行适配器（Phase 3） |
| 9 | 插件工具列表 | `GET /api/v1/plugin/tools` | `plugin_routes.go:26` | ❌（kb-app 有 `/mcp/servers` 注册表） | 当前恒空，低优先级；建议退役或保留 rag（无迁移价值） |
| 10 | 旧版 Admin 管理面（回滚/兼容） | `/api/v1/admin/*` 28 条：session 4、users 13、variables 2、configs/environments 2、services 2、sandbox 5（默认 501）、C8 已删若干 | `admin.go:98-101`、`admin_business.go:72-104` | ✅ 多数 kb-app 已有同域实现；**例外**：`DELETE /api/v1/admin/users/{email}` 完整级联删只在 rag-go 执行（`admin_users.go:287`；kb-app 恒 501） | 迁移 `DELETE` 级联（kb-app 编排）后退役 rag admin 旧面；sandbox 旧码删除 |
| 11 | 社区认证/账号生命周期 | `POST /api/v1/auth/login|logout`、`POST /api/v1/users`（注册）、`GET /api/v1/auth/login/channels`、找回密码 4 条（captcha/otp/verify/reset）、OAuth 登录 2 条 | `user_write_routes.go:57-59`、`auth_forgot_routes.go:70-73`、`oauth_login_routes.go:128-129` | ❌（kb-app 只有 admin 登录 + OIDC 签发；企业 SSO 走 uid/gateway） | **保留在 rag-go**（社区/本地模式）；企业身份统一到 uid；标记为边界外 |
| 12 | 身份投影壳（内部机器） | `POST /internal/v1/users/ensure-shell` | `usershell_routes.go:38-41` | 内部配套 | 保留（kb-app/身份同步调用） |
| 13 | 业务数据面（非管理） | datasets 55 / chats 17 / files 11 / workspace 8 / folders 8 / documents 6 / chat 5 / searchbots 5 等共 135 条 | 见 §2.4.4 | — | **保留 rag-go 引擎**（门面传输），不迁数据面 |

#### 2.4.2 mem-server（23 条：15 业务 + 1 health + 7 admin，`internal/server/server.go:277-299`）

| 状态 | 路由 | 位置 | 处置 |
|---|---|---|---|
| ✅ kb-app 已有对应 | `admin/memories/{init-message-id-sequence,init-memory-size-cache,fix-missing-tokenized-memory}`（no-op 桩）、`by-tenant/{tenant_id}`、`batch-delete`、`messages/{memory_id}/index-exists`、`messages/{memory_id}/index`（7 条） | kb-app `internal/memory/handler.go:112-118` | 保持 |
| ✅ kb-app 高层封装 | `GET /api/v1/admin/tasks`、`GET /api/v1/admin/tasks/{task_id}` 由 kb-app `adminkb` 执行适配器内部调用 | `internal/adminkb/mem_adapter.go:32` | 保持内部调用 |
| ❌ **仅 mem-server 有** | `DELETE /api/v1/admin/messages/{memory_id}/forgotten`（物理清理遗忘 chunk） | `intellect-mem/internal/handler/admin.go:144`、`server.go:296` | Phase 3：kb-app `internal/memory` 补对应管理路由；mem admin 面收内网 |
| ❌ **无 kb-app 直通入口** | `GET /api/v1/admin/tasks`、`GET /api/v1/admin/tasks/{task_id}` | `intellect-mem/internal/handler/admin.go:220,292` | Phase 3：kb-app 补透传/统一到执行记录面 |

> 附带加固项：`MEM_ADMIN_KEY` 在 Go 树从未从 env 接入 `Deps.AdminKey`，实际 admin 永远共用 `MEM_API_KEY`（`internal/server/server.go:264-274` 告警会误导）——迁移前必须修。

#### 2.4.3 dsl-service（16 条，全部执行/探针，`cmd/dsl-service/internal/server/server.go:180-206`）

`POST /run`、`POST/GET /runs`、`GET /runs/:task_id`、`POST /stream`、`POST /cancel`、`POST /component/{input-form,debug,test-db-connection,parse-files}`、`POST /reset`、`POST /dsl/{reset,new-session,meta}`、`POST /ingestion/pipeline/run`、`GET /healthz`；另有保留的 Python 沙箱 `executor_manager` 3 条（`/`、`/healthz`、`/run`）。

- **0 条管理/配置接口**：无 settings/credentials/models/tenants/users/permissions/tokens/audit/usage/quota/stats/admin；配置全部为启动环境变量（`cmd/dsl-service/internal/boot/boot.go:94-131`），`/healthz` 只返回 real/fake boundary 自述。
- 结论：**dsl 侧没有需要迁到 kb-app 的管理功能**；沙箱配置管理已在 kb-app `adminsandbox`；执行态接入统一走 kb-app `adminkb` 执行适配器 + `/api/v1/platform` catalog。

#### 2.4.4 数据面（非管理）边界

| 引擎 | 数据面（保留在引擎，不迁） | 管理面（迁移目标） |
|---|---|---|
| rag-go | datasets 55 / chats 17 / files 11 / workspace 8 / folders 8 / documents 6 / chat 5 / searchbots 5 / retrieval / chatbots / dify / thumbnails / knowledge_graph 等 135 条 | 见 §2.4.1 #1-#11 |
| dsl | 16 条执行/探针 | 无 |
| mem | 15 条 memories/messages/search | 7 条 admin 中 2 类缺口 → kb-app |

### 2.5 AgentUI 侧管理 UI 现状（重复面与缺页）

- `/uid` 门户（AgentUI 内嵌的 UID 门户，`src/pages/portal/*`，API 经 `/api/bff/uid/*` 代理）：dashboard、my-workspace（profile-tab/my-memberships/my-invitations）、persons/person-create/person-detail、units、projects/project-detail、roles/role-detail、apps/app-detail（权限目录/绑定/role-map/项目链接/单元链接/grants/preflight/autolink/reconcile）、classes、dicts、smtp-settings（含 test/preview/template/stats）、jobs、reconcile、audit-logs、imports/exports。**已覆盖人员/组织/项目/角色/应用授权/审计/导入导出/对账/通知管理**；`profile-tab` 只读展示（含 IdP 控制台深链），无偏好编辑。
- UID 门户**API-only（无页面）**的管理操作：人员状态变更（`POST /api/persons/{id}/status`）、`claim-idp`、external-identity 绑定/解绑/列表、项目关闭/黑名单/转移负责人、outbox 批量重试、system health 展示（`/api/system/*`）。若 kb-app 旧管理入口退役，这些操作需要补门户 UI 或保留运维脚本入口（评审 R-P2-06）。
- kb-app/旧管理端（AgentUI `/admin/*` 与 `/setting/team`）：
  - `/admin/users`（`src/pages/admin/users.tsx`）→ `admin-service.ts` → **kb-app `/api/v1/admin/users*`（legacy `adminuser`）**；
  - `/admin/teams`、`/admin/projects` → BFF `/api/bff/admin/teams|projects` → **intellect-team**（不是 kb-app `/admin/v1`）；`/admin/tenant-bindings` → BFF 租户绑定；
  - `/admin/roles` 只读 → rag admin 角色旧面；`/setting/team` → kb-app `/api/v1/tenants*`（用户侧租户成员）；
  - `/admin/services`、`runtime-config`、`sandbox-settings`、`harness-backends`、`platform-catalog`、`sso-settings`、`file-shares` 为 kb-app 平台运维面，**保留**。
  - **kb-app `/admin/v1/*` 在 AgentUI 前端无任何消费方**（grep `admin/v1` 在 `agentui/src`、`agentui/bff/src` 零命中），退役该面的前端改造成本低。

---

## 3. 目标架构与所有权矩阵

### 3.1 三平面模型

```
                 ┌──────────────────────────────┐
                 │  intellect-uid（身份与管理平面）  │
                 │  人员/单位/项目/角色/应用授权/   │
                 │  外部身份/审计/导入导出/对账/SMTP │
                 │  M2M /api/sync/* · 断言签发/JWKS │
                 └──────────────┬───────────────┘
                                │ 投影同步（只读）+ 事件（停用/删除）
                                ▼
   ┌────────────────────────────────────────────────────────────┐
   │  intellect-kb-app（KB 平台管理平面 + 业务面 + 门面/nan）       │
   │  profile 偏好 · 模型配置 · 数据源 · 聊天渠道 · 系统运行配置 ·    │
   │  Langfuse · 任务执行 · memory/searches/agents/MCP · 文件共享   │
   │  identity_* 只读投影 + 本地扩展 + api_token(KB 入口 key)       │
   │  /internal/v1/identity/resolve · kbgate                        │
   └───────┬─────────────────────┬───────────────────────┬────────┘
           │ rag 数据面           │ dsl 执行面             │ mem 存储面
           ▼                     ▼                       ▼
     intellect-rag-go       intellect-dsl-service    intellect-mem
     （纯引擎：datasets/      （纯执行：/run /runs     （纯记忆：memories/
      documents/chunks/         /stream /cancel        messages/search；
      retrieval/chats/files）   /component /dsl …）      admin 面收内网）
```

**边界规则**：

1. **身份写者唯一**：人员/单位/项目/租户/角色/应用权限/授权/密码重置/通知配置的唯一写者是 intellect-uid；kb-app、rag、dsl、mem 不得直接写身份真源（kb-app `identity_*` 是只读投影 + 本地扩展 overlay）。
2. **身份解析链**：外部入口（AgentUI BFF / gateway / 门面）以 uid 断言（`X-UID-Assertion`，`sub=principal_uuid`）或网关头（`X-Intellect-*` + 服务令牌）进入 kb-app；kb-app 用 `identity.Resolver`/`TeamAliasLookup`/`ResolveUserID` 把 `mem_*`/`person_no`/`principal_uuid`/local 32hex 解析到本地 `identity_user.id`；下游（rag/dsl/mem）只接受门面/服务令牌背书的身份。
3. **管理面归 kb-app**：所有业务管理 API 由 kb-app 暴露（原生路由或门面 `/kb/*` 腿）；rag/dsl/mem 不再对外暴露管理面（内部机器面保留 + 服务令牌 + NetworkPolicy）。
4. **数据面不迁移**：datasets/documents/chunks/retrieval/chats、dsl 执行、mem 检索存储仍由引擎承担；传输层继续走 kb-app 门面（统一 KB 入口 v2/v7）。
5. **迁移可回滚**：每个域切换带开关（BFF/门面/kb-app 配置），旧路径保留到验收通过后删除。

### 3.2 所有权矩阵

| 能力 | 目标所有者 | 说明 |
|---|---|---|
| 人员/账号/状态/密码重置/外部身份绑定 | **intellect-uid** | uid `/api/persons*`、`/api/external-identities*`、`/api/persons/{id}/password-reset` |
| 单位/组织/团队、项目、项目成员/邀请/黑名单 | **intellect-uid** | uid `/api/units*`、`/api/projects*`、`/api/invitations*`、`/api/memberships` |
| 角色/权限点/角色分配、应用注册、应用权限/授权 | **intellect-uid** | uid `/api/roles*`、`/api/apps*`、`/api/app-grants` 等 |
| 统一身份管理、审计、导入导出、对账、通知模板/SMTP | **intellect-uid** | uid `/api/audit-logs`、`/api/imports*`、`/api/exports*`、`/api/reconcile*`、`/api/settings/*` |
| 身份投影（`identity_user/team/project/membership/link`）与同步水位 | **kb-app（只读投影）** | 从 uid `/api/sync/*` 拉取；保留 `TeamAliasLookup` 过渡桥与 `KB_IDENTITY_TEAM_ALIAS_OVERRIDES` |
| 本地扩展（`kb_user_ext`/`kb_membership_ext`：enabled_local/quota/note/tags、角色收紧） | **kb-app（本地 overlay）** | 不属 uid 身份真源；如需全局配额/备注再与 uid 对齐（见决策 D6） |
| kb-app **部署租户单例**（`identity_tenant`、`KB_IDENTITY_EXPECTED_TENANT_ID`、`KB_IDENTITY_SHARED_TENANT_ID`） | **kb-app 配置/部署分区** | uid 的「组织/单位/项目」是身份侧组织模型，**没有 kb-app 的 tenant/workspace 实体**；部署租户单例保留在 kb-app（评审 R-P1-10 / 决策 D9） |
| KB 入口 API Key（`api_token`） | **kb-app** | 门面 `kbgate` 的租户 key；绑定租户/租户入口，不是 uid 身份；仍由 kb-app 管理（现有 `/admin/users/{email}/keys*` 改名为 KB key 管理） |
| 用户偏好（avatar/timezone/language/color_schema） | **kb-app 新增 `kb_user_preferences`** | 身份字段（name/email/tenant_role）取 uid 投影；偏好仅 kb-app |
| 用户密码（社区模式本地登录） | rag-go（社区/兼容） | 企业 SSO 用户由 uid/IdP 管；kb-app 不再暴露企业改密（资料页显示提示） |
| 模型配置/供应商/默认模型 | **kb-app**（Phase 3，先过模型真源 ADR） | 现状 rag `/providers*`/`/models*` + gateway model-center + aistack 多源；迁移前先定唯一真源 |
| 数据源连接器（含 OAuth/同步计划） | **kb-app**（Phase 3） | 执行/入库仍在 rag-go worker；kb-app 管 CRUD/配置/OAuth/调度入口 |
| 聊天渠道 | **kb-app**（Phase 3） | 渠道 CRUD/config；运行时适配器在 rag-go |
| 系统运行配置（storage/config、system stats/status、log levels、log config） | **kb-app admin**（Phase 3） | 已有部分（log_levels/services/configs/variables/sandbox）；补齐 storage config、stats/status |
| Langfuse 凭据 | **kb-app**（Phase 3，可后置） | 租户集成配置 |
| 任务取消（parse/execution） | **kb-app 执行适配器**（Phase 3） | 经 `adminkb`/executions 抽象转发到引擎任务表 |
| 记忆管理缺口（`forgotten`、`admin/tasks` 直通） | **kb-app `internal/memory`**（Phase 3） | mem-server admin 面收敛到内网 |
| 业务域：memories/searches/agents/agentbots/mcp/servers | **kb-app**（现状已如此） | 保持 |
| 身份相关 UI（人员/组织/项目/角色/应用/授权） | **AgentUI `/uid` 门户** | 退役 `/admin/users`、`/admin/teams`、`/admin/projects`、`/admin/tenant-bindings`、`/setting/team` 的身份管理职责（重定向或移除） |
| kb-app 平台运维 UI（服务/运行配置/沙箱/模型后端/catalog/SSO 设置/file-shares） | **AgentUI `/admin/*`（保留）** | 管理会话后续可并入 uid 应用权限（见评审 P1-02） |
| 引擎数据面 | rag-go / dsl / mem | 不在本方案迁移范围（见评审 P0-04 与决策 D1） |

### 3.3 身份 / 租户管理：kb-app → intellect-uid 的替换设计

#### 3.3.1 替换范围（Retire / Keep / Add）

| 分类 | 对象 | 动作 |
|---|---|---|
| **退役（写）** | kb-app `/admin/v1/*`（25 条路由，含 `GET/POST/PATCH/DELETE /tenants|users|teams|projects`、`/members`、`POST /sync/full|incremental`、`GET /sync/status`）：`POST/PATCH/DELETE` 写路由 | uid/team 模式下本就 `ErrModeReadOnly`（403）或 409/403；从路由表移除写路由，读路由保留一段时间供内部排查，随后整体下线；无前端消费方（grep 零命中）；同步触发迁内部端点（见下） |
| **退役（写）** | kb-app `/api/v1/admin/users*`：创建/改密/启停/授撤超管/详情/删除（legacy 共享 `user` 表） | 统一由 uid 人员管理（`/api/persons*`、`/password-reset`、`/status`、角色分配）；kb-app 不再直写共享 `user` 表 |
| **前置迁移（读）** | 旧共享 `user`/`tenant` 表的读取消费方：`tenantapi` `/api/v1/tenants*`（join 旧 `user`）、`searchapp`、rag 社区登录 | 必须迁移到 `identity_*` 投影（或保持兼容行同步）后再退役 `adminuser` 写入口；否则成员/搜索列表断裂（评审 R-P0-05） |
| **保留（KB 专属）** | `/api/v1/admin/users/{email}/keys*`（`api_token`） | 改名为 KB 入口 key 管理（绑定租户/门面 key），数据表/接口仍由 kb-app；不迁 uid |
| **保留（KB 专属）** | `/api/v1/admin/services|configs|environments|variables|sandbox|kb/*|files/shares|version|log_levels`、`/api/v1/platform/*` | kb-app 平台运维面，保留 |
| **保留（读/内部）** | `/api/v1/whoami`、`/internal/v1/identity/resolve`、`/internal/v1/kb-auth`、`/internal/v1/facade-auth` | 内部/调试面；`whoami` 仅供联调 |
| **保留（投影与同步）** | `identity_*` 表、UIDSource 同步器、`TeamAliasLookup`、`/admin/v1/sync/*` → 内部维护端点（服务令牌/定时器） | 只读投影 + 本地扩展；同步触发迁内部，不再作为公共管理 API；同步水位/告警保留 |
| **新增（kb-app）** | 用户偏好 `GET/PATCH /api/v1/users/me` + `kb_user_preferences` | 见 §3.4 |
| **新增（kb-app）** | Offboarding 级联消费者（uid person left/disabled 事件 → KB 资源清理） | 见 §3.3.3 |
| **退役（UI）** | AgentUI `/admin/users`、`/admin/teams`、`/admin/projects`、`/admin/tenant-bindings`、`/setting/team` | 重定向到 `/uid` 门户对应页（persons/units/projects/apps）；`/setting/team` 只读或下线；保留跳转提示 |
| **保留（UI）** | AgentUI `/admin/services|runtime-config|sandbox-settings|harness-backends|platform-catalog|sso-settings|file-shares` | kb-app 运维面；普通用户设置页仅保留用户视角的个人资料/其他业务页 |

#### 3.3.2 身份解析与映射

| 身份键 | 值示例 / 来源 | 用法 |
|---|---|---|
| uid `person.id` / `person_no` / `principal_uuid` | uid `person` 表；`/api/me`、同步载荷 | uid 侧唯一；断言 `sub=principal_uuid`；同步到 kb-app `identity_user`（`principal_uuid`/`unified_id`/`person_no`） |
| gateway member id | `mem_<hex>`（team 成员） | BFF/网关 `X-Intellect-User`；`TeamAliasLookup` → person_no → kb-app 本地 id |
| kb-app 本地 id | `identity_user.id`（32hex） | kb-app 的 ACL/PDP、`kb_user_preferences.user_id`、DSL 归属解析 |
| 旧共享 `user.id` | `mem_<hex>` / 旧账号 id | rag 社区/兼容 rows；过渡期由 `ensure-shell`/同步维护 |

- 解析统一走 `identity.Resolver`（`internal/identity/resolve.go`）与 `TeamAliasLookup`（`team_alias.go`）：`mem_*`（裸/带前缀）→ team 别名 → `identity_link(source=uid, external_id=person_no)` → 本地 `identity_user.id`。
- 迁移期保留 `KB_IDENTITY_TEAM_ALIAS_OVERRIDES`（生产已配置 `mem_495c...=202613704157`、`mem_073d...=202613704094`），并在 UID 侧补齐缺失映射后移除该临时覆盖。
- **失败策略**：`PATCH` 偏好/管理写：解析不到用户一律 401/403（fail-closed）；`GET /users/me`（由 `/auth/me` 调用）：解析不到时返回 gateway 身份 + 空偏好（降级不阻断会话探测），并打点告警。

#### 3.3.3 数据与投影（uid 同步 / 本地扩展 / offboarding 级联）

1. **同步方向**：
   - uid → kb-app：`/api/sync/persons|teams|projects|team-memberships|project-memberships|tenants`（M2M，`sync:read`，水位 seq）→ `identity_*` 投影；`tenant_role`、`auth_version`、`principal_uuid` 随载荷落库（现有 `syncfeed.go` 已含）。
   - kb-app → uid：仅在 `KB_IDENTITY_MODE=local` 且 `KB_IDENTITY_UID_SYNC_BACK=true` 时用 `POST /api/sync/teams|projects`（`sync:write` 白名单）；**uid 模式下禁用写回**（与 uid 作为唯一写者一致）。
   - 触发方式：内置定时器 + 内部维护端点（`/internal/v1/identity/sync`，服务令牌）；不再通过 `/admin/v1/sync/*` 暴露给管理 UI。
2. **本地扩展保留在 kb-app**：`kb_user_ext`（enabled_local/archived_local/quota/note/tags）、`kb_team_ext`、`kb_project_ext`、`kb_membership_ext`（角色收紧）等为应用本地策略；不与 uid 真源冲突（uid 管身份/关系，kb-app 管本地 overlay）。
3. **Offboarding 级联（P0 前置，新增）**：
   - uid 人员 status=left/disabled 或删除 → 同步载荷 `deleted/minimal`（`syncfeed.go:120-131`）→ kb-app 消费者触发 `offboardUser(localID)`：
     - `identity_user.enabled_upstream=0`、`identity_membership` 关闭、`kb_user_ext.enabled_local=0`；
     - 吊销该用户/租户名下 `api_token`（`kb-admin` keys 表）；
     - 调用 rag-go 内部级联接口（把现 `DELETE /api/v1/admin/users/{email}` 的 `adminusers.Service.DeleteUser` 级联能力保留为内部服务令牌端点）清理数据集/文件/文档索引；
     - 调用 mem 内部管理清理记忆/datasets 关联（按需）；
     - 写 kb-app 审计 + 指标；幂等（重复同步不报错）；可选延迟/软删窗口。
   - 在此之前，**不得**删除 kb-app 的 `adminuser` 管理面或 rag admin 的 `DELETE` 级联路由。
4. **账号创建**：uid 创建人员/邀请/导入是唯一创建入口；kb-app 不再提供 `POST /api/v1/admin/users`。社区/本地模式仍可保留旧路径（`KB_IDENTITY_MODE=local` 时启用，与 uid 模式互斥）。
5. **租户/工作区**：uid 的 org（`org_code`）与 kb-app 的 tenant/workspace 映射保持现状（kb-app `identity_tenant` + `KB_IDENTITY_EXPECTED_TENANT_ID`）；租户成员/项目/团队关系从 uid 同步。用户侧团队页 `/setting/team` 的成员/邀请能力由 UID 项目/单位成员管理替代。**注意**：`identity_tenant` 是 kb-app 的部署租户单例，不是 uid 的「租户」实体（uid 只有 org/unit/project）；这部分配置保留 kb-app（决策 D9）。
6. **同步可靠性与补洞**：uid 模式目前无全量 ID 对账端点，删除只依赖 `deleted=true` 增量事件（`uid_source.go:125-131,242-245`）；Phase 2 需补「定期全量对账/缺失 ID 探测」（可扩展 uid `/api/sync/*` 提供 full 列表或基于 uid persons 全量拉取做 diff），否则漏事件会造成离职账号残留（评审 R-P1-09）。
7. **旧共享表读取迁移**：`tenantapi` (`GET /api/v1/tenants*` join legacy `user`)、`searchapp`、rag 社区登录仍依赖旧 `user`/`tenant` 表。Phase 2 在退役 `adminuser` 写入口前完成：要么把读取切到 `identity_*` 投影（列表成员从 `identity_user` 取 display_name/email），要么由同步/ensure-shell 持续维护兼容行；二选一写进任务清单（评审 R-P0-05）。
8. **kb-app 应用在 uid 的应用权限目录**：uid `/api/app-contracts` 只有 `ai-devops`/`aistack` 内置契约；kb-app 需在 uid 应用管理中登记 `kb-app` 应用及其平台档权限点（如 `kb-app:platform-admin` 等），作为 Phase 4 管理控制台并入 UID 权限的前置（评审 R-P2-05）。

#### 3.3.4 UI 与访问路径

| 管理操作 | 目标入口 | 说明 |
|---|---|---|
| 人员、组织/单位、项目、角色、权限点、应用注册/授权、外部身份、审计、导入导出、对账、SMTP/通知模板 | AgentUI `/uid` 门户（`/api/bff/uid/*`） | 已在 `/uid` 门户实现（`src/pages/portal/*`）；不再新增 kb-app 身份管理页 |
| KB 入口 Key | AgentUI `/admin/users/{id}`（保留 KB keys 子区）或 `/uid` 应用详情关联 | `api_token` 属 kb-app；不与 uid 角色混用 |
| kb-app 平台运维（服务/运行配置/沙箱/模型后端/catalog/SSO 设置/file-shares） | AgentUI `/admin/*`（保留） | 管理会话暂保留（legacy 超管）；后续可接 UID 应用权限（决策 D7） |
| 旧页面 | `/admin/users`、`/admin/teams`、`/admin/projects`、`/admin/tenant-bindings`、`/setting/team` | 跳到 `/uid` 对应页并提示迁移；`setting-team` 对普通用户只读或移除 |

> 注意：kb-app `/api/v1/admin/*` 与 `/admin/v1/*` 的鉴权是 legacy `user` 表超管会话（`RequireLegacyAdminSession`）；UID 门户走 `X-UID-Assertion`（经 BFF `/uid` 代理）。两套管理身份体系并存属于过渡态（见评审 P1-02）；目标态：kb-app 运维管理身份由 UID 应用权限点（如 `kb-app:platform-admin`）映射，逐步替代共享 `user.is_superuser` 登录。

#### 3.3.5 过渡期兼容与回滚

- 开关：`KB_IDENTITY_MODE` 保持 `uid`；kb-app 新增只读开关（如 `KB_LEGACY_IDENTITY_ADMIN=true` 仅回滚时开旧管理面）；`KB_IDENTITY_SYNC_BACK` uid 模式禁用。
- 迁移期保留：旧管理路由可读（只读投影）；写路由 404/403；`identity_*` 只读视图；`/api/v1/whoami`。
- 回滚：任一阶段出问题，恢复上一版镜像/配置；数据不影响（uid 为真源，kb-app 投影可重放）。

### 3.4 用户资料与偏好（Profile）方案

#### 3.4.1 数据模型（kb-app 新表，独立于 rag `user`）

```sql
CREATE TABLE IF NOT EXISTS kb_user_preferences (
  user_id          VARCHAR(64) PRIMARY KEY,   -- kb-app 本地 identity_user.id（32hex）
  avatar           TEXT,                       -- data URL 或对象存储 key；校验 mime/尺寸（≤256KiB）
  timezone         VARCHAR(64),                -- IANA id（如 Asia/Shanghai），校验在 IANA 表内
  language         VARCHAR(32),
  color_schema     VARCHAR(32),
  nickname_override VARCHAR(100),              -- 可选：默认不启用（见决策 D3）
  created_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by       VARCHAR(64)                 -- self / service（审计）
);
CREATE INDEX IF NOT EXISTS idx_kb_user_preferences_updated_at ON kb_user_preferences (updated_at);
```

- 表放 kb-app 自己的平台库连接（生产 kb-platform 进程已有 `KB_PLATFORM_DB_DSN` 指向 `intellect_rag`；与 `identity_*` 同库，查询无需跨库）。
- 不把偏好写入 rag `user` 表（避免引擎管理面回潮）；rag `user` 的旧偏好列仅在过渡期作为回填来源。

#### 3.4.2 接口设计（kb-app，`userauth.RequireUser`）

| 接口 | 行为 |
|---|---|
| `GET /api/v1/users/me` | 返回合并视图：`id`（本地 identity_user.id）、`member_id`（若可解析）、`display_name`/`name`（uid 投影/网关）、`email`、`nickname`（= `nickname_override || display_name`）、`avatar`、`timezone`、`language`、`color_schema`、`role`、`tenant_role`、`identity_source`（`uid|team|local`）、`password_editable`（local=true，uid/team=false）、`preferences`（原始偏好）。偏好缺失返回 null/默认，不报错。 |
| `PATCH /api/v1/users/me` | 仅接受白名单 `avatar`、`timezone`、`language`、`color_schema`（若启用 `nickname_override`）；**拒绝** `display_name/name/email/password/role/tenant_role/status` 等身份字段（400 + 明确文案）；校验时区（IANA 列表）、avatar 大小/格式、strings 长度；写 `kb_user_preferences` + 审计（谁/何时/字段变更）；返回最新完整视图。 |
| 身份字段更新 | 不提供；由 uid `/api/persons/{id}`、`/api/persons/{id}/status`、`/api/persons/{id}/password-reset` 管理（UID 门户/管理员权限）。 |

- 鉴权：`userauth.RequireUser`（UID 断言通道优先；header 通道 + 服务令牌为 BFF 服务调用）；`mem_*` 等上游 id 经 `identity.Resolver` 映射本地 id；解析失败 `PATCH` 401/403、`GET` 降级。
- 兼容：`KB_IDENTITY_MODE=local` 时，kb-app 也可以从共享 `user` 行读偏好回填响应（或直接代理 rag 旧接口），保证社区模式不回归。

#### 3.4.3 BFF 与 AgentUI 接线

- **`GET /api/bff/auth/me`**（企业模式）：gateway `/api/members/me`（身份） + kb-app `GET /api/v1/users/me`（偏好）；kb-app 调用使用 `KB_PLATFORM_URL`（`/kb/admin` 门面腿/服务令牌）+ `X-Intellect-User/Tenant/Role` + `X-Intellect-Service-Token`（与现有 `fetchEnterpriseRagProfile` 同形，只是目标换成 kb-app）。超时 2-3s，失败**降级**为 gateway 字段（`nickname=display_name`，prefs=null），绝不阻断登录态探测。
- **新增 `PATCH /api/bff/profile`（或 `PATCH /api/bff/auth/me`）**：校验 BFF 会话（`imt_token`）→ 解析 `member_id/role/tenant` → 调 kb-app `PATCH /api/v1/users/me`（服务令牌 + 身份头）；社区模式转发 rag `/api/v1/users/me`。响应透传 code/data/message。
- **开关**：`BFF_PROFILE_SOURCE=kbapp|rag`（默认 `rag` 至灰度完成）；`BFF_PROFILE_WRITE=kbapp|rag` 独立灰度。
- **AgentUI**：
  - `src/utils/api.ts` 新增 `profileUpdate`（BFF 路由）；`use-profile.ts` 保存改为调用新路由，不再走 `/proxy/v1/users/me`。
  - 资料页：用户名/邮箱企业模式只读（去掉编辑按钮与弹窗，或显示“由统一身份管理”）；头像/时区可编辑；密码区企业模式显示 SSO 提示（上一轮已实现）；社区模式保留改名/改密（走后端）。
  - 顶栏/侧栏头像与昵称读 `/auth/me`，随 kb-app 偏好自动生效；保存成功后 invalidate `userInfo`。
  - 其余 `useFetchUserInfo` 消费方无需改动（字段形状保持兼容 `nickname/avatar/timezone/email`）。

#### 3.4.4 回填与切换

1. **回填脚本**（一次性 + 幂等）：读 rag `user` 行（`avatar/timezone/language/color_schema`）→ 通过 `user.id`（`mem_*`/裸 id）→ `identity_link`/`TeamAliasLookup` 解析本地 `identity_user.id` → upsert `kb_user_preferences`；未匹配行输出清单（R6 注记）；`timezone` 统一规范成 IANA id（兼容 `UTC+8\tAsia/Shanghai`、`GMT+08:00 Asia/Shanghai`）。
2. **切换顺序**：kb-app 建表/接口上线 → 回填执行并核对 → BFF 读切 `kbapp`（`GET /auth/me` 合并源）→ 验证 → BFF 写切 `kbapp` → 验证 → 摘除 rag profile 合并代码 → rag `/users/me` 标注“社区/兼容”，企业链路不再调用。
3. **验收**：改头像/时区/用户名边界后刷新/重登/重启不丢；顶栏/侧栏头像一致；`/auth/me` 响应字段形状与旧前端兼容；kb-app 不可用时 `/auth/me` 仍返回 gateway 身份（降级）；社区模式回归通过；回滚开关切回 `rag` 后旧链路恢复。

#### 3.4.5 密码边界

- 企业/SSO：kb-app profile 返回 `password_editable=false`；AgentUI 不显示改密（上一轮已做提示）；rag 的 `PATCH /users/me` 密码分支对企业链路不再被调用。
- 社区模式：保留 rag `PATCH /users/me` 密码（`rsaPsw` + scrypt 校验/写入）；或后续评估把社区账号迁 uid（不在本方案）。
- 管理侧：管理员重置走 uid `/api/persons/{id}/password-reset`（已由 uid 门户实现，`REPORT-uid-portal-password-reset-2026-12-22`）。

### 3.5 其余业务管理面迁 kb-app 的设计

> 迁移范式统一为：**“kb-app 拥有管理 API 与配置存储/编排，引擎保留执行/数据面”**。对每个域可选两种实现形态：
> - **形态 A（推荐目标）**：kb-app 新领域（`internal/<domain>`）读写自己的表/共享配置，引擎经内部接口或共享 DB 读取；
> - **形态 B（过渡）**：kb-app 暴露管理 API 作为适配器/代理，先转发到引擎（`adminkb` 风格），数据存储后续再收。
>
> 每域可独立灰度，开关在 BFF 路由层（`RAG_GO_RULES`/BFF 原生路由）或 kb-app 配置。

| 域 | 目标 API（kb-app） | 引擎侧保留 | 迁移形态与阶段 | 验收 |
|---|---|---|---|---|
| 模型配置/供应商/默认模型 | `/api/v1/providers*`、`/api/v1/models*`、`/api/v1/users/me/models`（或统一 `/api/v1/model-config`） | rag-go 读配置执行 embedding/rerank/chat；`/providers` 直连供应商探活可经引擎内部适配器 | **Phase 3 门控**：先出模型真源 ADR（rag `tenant_llm`/gateway model-center/aistack 三者关系）；kb-app 可先做管理 API 适配器（形态 B），后收数据 | 模型页/默认模型/连接测试回归；无第四套真源 |
| 数据源连接器 | `/api/v1/connectors*`（CRUD、logs、test、rebuild、sync、OAuth start/result/callback、cron sync-due） | rag-go worker/connector 执行同步与入库；Google/Box OAuth provider 客户端可留引擎或抽共享 | kb-app `internal/connectors`（形态 A：配置/调度/日志表在 kb-app；同步执行调用 rag 内部接口）；OAuth 回调走 kb-app 公共路由（门面白名单） | 连接器 CRUD/同步/OAuth 全链回归；cron 改指 kb-app 或内部服务令牌 |
| 聊天渠道 | `/api/v1/chat-channels*` | rag-go `chat-channel` 运行时适配 | kb-app `internal/chatchannel` 管理 config；runtime 调用引擎适配 | 渠道页 CRUD + runtime 200 |
| 系统运行配置 | kb-app 已有 `admin/services|configs|environments|variables|sandbox|log_levels`；补 `admin/system/storage/config`、`admin/system/stats/status`、`admin/system/log-levels`（或映射既有） | 引擎进程探针 `/live|/readyz|/healthz|/status` 保留；storage/config 写 `service_conf` 由 kb-app 文件/DB 管 | 形态 A：kb-app admin 域扩展；rag 对应路由退役或内部化 | 管理页全部走 kb-app；rag `/api/v1/system/config/log|storage/config` 404（管理端） |
| Langfuse 凭据 | `/api/v1/admin/langfuse`（新） | rag-go 任务上报读取配置（内部/共享表） | 形态 B/A；可后置 | 凭据保存/删除/生效 |
| 任务取消 | `/api/v1/tasks/{task_id}/cancel` 或 `/api/v1/admin/kb/executions/{id}/cancel` | rag 任务表/worker 继续执行 | 形态 B：kb-app `adminkb` 适配器转发引擎内部取消接口 | 解析中任务取消后状态 cancelled |
| 记忆管理缺口 | kb-app `internal/memory` 补 `DELETE /admin/messages/{memory_id}/forgotten`、`GET /admin/tasks`、`GET /admin/tasks/{task_id}`（或统一执行记录） | mem-server 保留同路由但仅内网/服务令牌可达 | 形态 B：kb-app 转发 mem；mem admin 面收内网 | 新路由与 mem 返回对拍；网络策略验证外网不可达 |
| rag 旧 admin 管理面 | — | — | **退役**：kb-app 接管 `DELETE /users/{email}` 级联（offboarding）后，删除 rag `/api/v1/admin/*`（users/variables/configs/environments/services/sandbox 旧实现）；`sandbox` legacy 代码清理；`/api/v1/admin/version|log_levels` rag 本就不存在 | 旧端点 404；管理控制台功能全走 kb-app |
| 插件工具列表 | — | — | 恒空且无消费者，直接退役，不迁 | — |
| 社区认证/账号/找回密码/OAuth | — | rag 保留 | **不迁**（企业 SSO/uid 不走）；若未来社区模式退出，再整体下线 | — |
| 业务数据面（datasets/documents/chunks/retrieval/chats/files/workspace/folders/searchbots/chat 等） | — | rag-go 保留；kb-app 门面透传 | **不迁**（见评审 P0-04 / 决策 D1） | — |

---

## 4. 分阶段实施计划

### Phase 0 — 决策与契约冻结（0.5-1 天，无运行时变更）

| 任务 | 产出 |
|---|---|
| 拍板 §6.3 待决策项（D1-D10），冻结所有权矩阵 | 本文件更新下一版 + 决策记录 |
| 定 kb-app profile API 契约（`GET/PATCH /api/v1/users/me` 响应形状、字段白名单、错误码、审计格式） | openapi/契约文档（`internal/profile`） |
| 定 UID 管理替换边界与 offboarding 状态机（事件/同步载荷/幂等/重试） | 设计说明 + 对接清单 |
| 定模型真源 ADR（Phase 3 模型域前置；未拍板前 Phase 3 模型域不开工） | ADR 文档 |

**验收**：决策记录齐全，各仓 owner 签字（文档层面）。

### Phase 1 — Profile/偏好收口（P1，2-4 天）

| 任务 | 仓库 | 验收 |
|---|---|---|
| `kb_user_preferences` 迁移 + `internal/profile` + `GET/PATCH /api/v1/users/me` | intellect-kb-app | 单测：白名单/拒绝身份字段/时区校验/解析映射/降级/审计；与 rag 旧响应形状兼容 |
| `GET /auth/me` 合并源切 kb-app（开关 `BFF_PROFILE_SOURCE`）+ 新增 `PATCH /api/bff/profile`（开关 `BFF_PROFILE_WRITE`） | agentui BFF | vitest：双模式（企业/社区）、降级、回滚开关 |
| 资料页改造（企业用户名只读/头像时区可存/保存走新路由/错误展示） | agentui 前端 | jest + 类型检查；中文/英文 i18n |
| 回填脚本 + 核对报告 | kb-app/运维 | 幂等；未匹配清单；抽查生产账号（只读演练） |
| 灰度切换、验证、摘除 rag profile 合并 | 运维/agentui | §5 验收项 P1 全过；回滚演练通过 |

### Phase 2 — 身份/租户管理替换为 intellect-uid（P1，3-5 天，含前置）

| 任务 | 仓库 | 验收 |
|---|---|---|
| **前置**：kb-app offboarding 级联（uid deleted/disabled 同步 → 停用投影/吊销 `api_token`/调 rag 内部级联/清理 mem） | intellect-kb-app + intellect-rag（内部端点） | 级联测试（测试账号）+ 幂等 + 审计；外网不可直调 |
| **前置**：全量对账补洞（uid 无全量 ID 端点 → 定期 diff/全量拉取比对；删除事件漏发兜底） | intellect-kb-app（+ uid 可选扩展 `/api/sync/*` full） | 注入缺失事件场景可被对账发现并修复 |
| **前置**：旧共享 `user`/`tenant` 读取消费方迁移（`tenantapi`/`searchapp` 切投影或维护兼容行） | intellect-kb-app | `/api/v1/tenants*`、搜索、成员展示回归；无孤儿/空列表 |
| 冻结/移除 kb-app 身份写管理面（`/admin/v1/*` 写路由、`/api/v1/admin/users*` 身份 CRUD） | intellect-kb-app | uid 模式下 404/403；只读投影保留；`adminusers` 级联能力转内部 |
| `admin/v1/sync/*` 迁内部端点（服务令牌 + 定时器），保留运维触发 | intellect-kb-app | 外部无法触发；内部同步成功/水位推进 |
| `/api/v1/tenants*` 用户侧写收敛（uid 模式只读/下线）；`/setting/team` 与身份类 admin 页跳 `/uid` 门户 | agentui | 旧页面跳转/只读；UID 门户全流程回归 |
| KB API key 管理保留（`/admin/users/{email}/keys*` 更名与权限说明） | kb-app + agentui | 门面 kbgate 仍可解析 key；创建/删除/禁用回归 |
| kb-app 运维管理身份规划（后续接 uid 应用权限点） | 设计项 | 决策 D7 落定后另行排期 |

**验收**：见 §5 身份类用例；工程文档（`kbplatform-cutover-manual` 等）同步更新。

### Phase 3 — 其余管理面迁 kb-app（P2，按域分批）

顺序建议（按收益/风险从低到高）：

1. **P3-a 低耦合**：mem 管理缺口补 kb-app（`forgotten`/`tasks`）+ `MEM_ADMIN_KEY` 接线修复 + mem admin 面收内网；系统运行配置补齐（storage config、stats/status）；任务取消接入 `adminkb`。
2. **P3-b 中等**：聊天渠道 → kb-app；数据源连接器 → kb-app（含 OAuth 回调与同步调度）；Langfuse 凭据。
3. **P3-c 高耦合（门控）**：模型配置/供应商/默认模型 → kb-app（必须先过模型真源 ADR，避免产生第四套模型源）。
4. **P3-d 退役**：rag `/api/v1/admin/*` 旧面（在 Phase 2 级联 + 各域对拍通过后）；删除无用插件工具端点与 legacy 代码；更新路由等价台账、测试与文档。

每域迁移的验收统一含：功能对拍（新旧返回形状/错误码）、前端回归、旧端点关闭（404/内部化）、回滚开关可用、审计/日志。

### Phase 4 — 收口与加固（持续）

- kb-app 运维管理登录并入 UID 应用权限（决策 D7）；在 uid 注册 kb-app 应用契约/平台档权限点；清理共享 `user` 表的身份管理职责（保留社区兼容列）。
- 退役 `KB_IDENTITY_MODE=local` 的 uid sync-back 路径（uid 成为唯一组织写源后）；保留 break-glass 本地管理员路径（如产品需要）。
- UID 门户补齐 API-only 操作页面（人员状态/claim-idp/external-identity/项目关闭/黑名单/转移负责人/outbox 批量重试等）。
- 文档与台账：`kbplatform-cutover-manual-2026-12-11.md`（`/api/v1/users` 归属）、`e5-route-equivalence-ledger`、无用的 `admin` 路由表、AgentUI 路由表、i18n 文案、`docs/` 索引。
- 观测：迁移域的错误率/延迟面板；offboarding 清理成功/失败告警。

---

## 5. 验收矩阵（摘）

| 编号 | 分类 | 场景 | 期望 |
|---|---|---|---|
| P1-01 | Profile | 企业 SSO 用户修改头像/时区 → 刷新/重登 | 偏好持久生效；顶栏/侧栏头像同步；`/auth/me` 返回新值；审计有记录 |
| P1-02 | Profile | 用户名/邮箱在资料页 | 只读（由 uid 管理）；`PATCH` 传 `display_name/email/password` 被 400 拒绝 |
| P1-03 | Profile | kb-app 故障时 `GET /auth/me` | 仍返回 gateway 身份（`nickname=display_name`），会话探测不失败 |
| P1-04 | Profile | 社区模式 | 现有 rag `/users/me`（含改密/改名）回归通过；开关回滚可用 |
| P1-05 | Profile | 回填脚本 | 幂等；历史 `UTC+8\tAsia/Shanghai`/展示名/IANA 三种值均归一；未匹配有清单 |
| ID-01 | 身份 | uid 门户新建/停用/删除人员 | kb-app 投影同步（enabled_upstream/status）；kb-app 不再有身份写 API |
| ID-02 | 身份 | uid 人员 left → offboarding | `api_token` 吊销、rag 数据集/文件清理或停用、mem 关联清理、审计留痕；二次同步幂等 |
| ID-03 | 身份 | 旧 `/admin/v1/*` 写、`/api/v1/admin/users` 写 | uid 模式下 404/403；只读投影/内部同步仍可用 |
| ID-04 | 身份 | UID 门户管理全流程（人员/单位/项目/角色/应用权限/授权/审计/导入/对账） | 全通过，kb-app 侧资源权限按新成员关系生效 |
| ID-05 | 身份 | `mem_*` 成员（team alias 路径） | 能解析到本地用户，profile/权限一致；无映射时按策略 fail-closed/降级 |
| ID-06 | 身份 | KB 入口 key | kbgate 解析/门面调用 200；key 管理与 uid 角色互不干扰 |
| MG-01 | 管理面无迁移 | rag `/api/v1/admin/*` 旧面退役 | 旧端点 404；管理页对应功能全走 kb-app；无 5xx |
| MG-02 | 管理面迁移 | 模型配置/供应商（门控后） | 与模型页/默认模型/连接测试回归；只有一套真源 |
| MG-03 | 管理面迁移 | 连接器/渠道/系统配置/任务取消/Langfuse | 对拍通过；旧端点内网化或 404；cron/调度正常 |
| MG-04 | mem 管理 | `forgotten`/`admin/tasks` 经 kb-app | 与 mem 返回对拍一致；mem admin 外网不可达 |
| ID-07 | 身份 | 旧共享表消费方（`/api/v1/tenants*`、searchapp、成员展示）在 adminuser 退役后 | 读取从投影/兼容行正常返回；无空列表/500 |
| ID-08 | 身份 | 漏删除事件对账 | 定期对账能发现 uid 已删/停用但 kb-app 仍 active 的用户并修复；审计留痕 |
| ID-09 | 身份 | kb-app 部署租户单例 | `identity_tenant`/`KB_IDENTITY_EXPECTED_TENANT_ID` 行为不变；不误当 uid org 管理 |
| SEC-01 | 安全 | profile PATCH 越权/伪造 | 服务令牌+身份头/断言严格校验；角色不能改身份字段；跨用户不可写 |
| SEC-02 | 安全 | 迁移后服务令牌/断言 | 各面仍按 per-caller key/断言校验；无匿名管理面 |
| OPS-01 | 运维 | 回滚开关 | 任一阶段可切回旧路径（BFF/配置/镜像），无数据丢失 |

---

## 6. 风险、回滚与待决策项

### 6.1 主要风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| uid 与 kb-app 身份 ID 映射不齐（legacy `mem_*`/人工账号/无 SSO identity） | 偏好/权限错配、登录后空偏好 | 解析链 + alias override + 回填报告；未映射可见告警；不阻断会话降级 |
| Offboarding 级联遗漏 | 离职账号仍可持 key 访问、数据残留 | Phase 2 前置实现 + 测试账号全链验证 + 定期对账（uid 与 kb-app 投影 diff） |
| 模型配置多源（rag/gateway/aistack） | 迁移产生第四套真源、模型选择不一致 | Phase 3 门控 ADR 先定唯一真源；未定前不迁模型域 |
| “业务面”范围误解（把数据面也迁 kb-app） | 巨量重写、性能/延迟/风险不可控 | 文档冻结边界（数据面留引擎）；需求方确认 D1 |
| kb-app 成为管理面单点 | 管理功能受 kb-app 可用性影响 | profile GET 降级、缓存；管理面按域保留引擎内部代理兜底；监控告警 |
| 两套管理身份（legacy 超管 vs UID 断言）并行 | 权限口径分裂、审计不一致 | 过渡期明确边界；Phase 4 统一到 UID 应用权限（D7） |
| 迁移期旧前端/旧脚本调用 rag 旧路由 | 404 打断运维 | 两阶段：先 kb-app 新路由并行 → 再切前端 → 最后退役旧路由；保留开关与文档 |
| `MEM_ADMIN_KEY` 未接线等既有缺陷 | 管理面安全语义不实 | Phase 3 前修复并加测试 |
| 旧共享表消费者未迁（tenantapi/searchapp） | 退役 adminuser 写入口后列表/搜索断裂 | Phase 2 前置迁移读取或维护兼容行（R-P0-05） |
| uid 模式无全量对账、删除仅靠事件 | 漏事件 → 离职账号残留/仍可访问 | Phase 2 补定期全量对账/缺失 ID 探测（R-P1-09） |
| kb-app 部署租户概念与 uid org/unit 混淆 | 权限/租户映射错位 | 明确部署租户单例留 kb-app（D9）；uid 只管网关身份侧 org/unit/project |

### 6.2 开关与回滚

- `BFF_PROFILE_SOURCE` / `BFF_PROFILE_WRITE`：`kbapp|rag` 双开关。
- kb-app：`KB_LEGACY_IDENTITY_ADMIN`（回滚时临时开旧只读/写管理面）；同步触发内部端点服务令牌。
- 门面/NetworkPolicy：迁移域切流后关闭旧直连（例如 mem admin/rag admin 面收内网），回滚=临时放开白名单。
- 每阶段镜像可回退（kb-app/agentui/rag/uid 按发版列车）；数据迁移幂等（回填/同步可重放）。

### 6.3 待决策项（需拍板）

| # | 决策点 | 推荐 | 说明 |
|---|---|---|---|
| D1 | “其余业务面迁 kb-app”是否包含引擎数据面（datasets/chunks/retrieval/chats 等）？ | **不包含**（仅管理/配置面迁 kb-app） | 数据面重写成本巨大且与“引擎纯执行”目标冲突；如确认包含，需单独立项评估（见评审 P0-04） |
| D2 | 企业/SSO 下显示名（name/display_name）是否允许用户在 AgentUI 修改？ | **不允许**（uid 管理，资料页只读） | 若产品要求，需在 uid 侧新增自助改 name + 审计，kb-app 不存副本 |
| D3 | 是否需要应用内显示名覆盖（`nickname_override`） | **暂不启用** | 避免双真源；如后续确有需求再加（键已预留） |
| D4 | 社区模式（非 SSO）是否继续维护？ | 继续，保留 rag 社区认证与 `/users/me` 回退 | 决定 Phase 3 是否需要为社区维护独立适配；若退出可整体下线 |
| D5 | 模型配置真源最终归谁（rag 共享表 / gateway model-center / aistack）？ | Phase 3 前出 ADR；倾向以 gateway/aistack 统一口径 | 决定 Phase 3-c 设计与数据迁移，避免第四套真源 |
| D6 | kb-app 本地扩展（quota/note/tags/enabled_local）是否上收 uid？ | 暂留 kb-app 本地 overlay | uid 无对应字段；如需统一配额/备注再另立项 |
| D7 | kb-app 运维管理控制台（`/admin/*`）登录是否/何时改用 UID 应用权限代替 legacy 超管会话？ | Phase 4 评估；Phase 2-3 保留 legacy 运维会话 | 过渡期两套管理身份并存，需要审计与权限边界清晰 |
| D8 | KB 入口 `api_token` 的管理入口归属与命名 | 保留 kb-app（更名 KB key 管理），不迁 uid | `kbgate` 直接读取 `api_token` 表，绑定租户；与 uid 应用授权体系正交 |
| D9 | kb-app 的部署租户单例（`identity_tenant`）是否归 uid 管理？ | **保留 kb-app 配置** | uid 无 tenant/workspace 实体（只有 org/unit/project）；部署租户是部署分区，不是身份组织；如未来要多租户需另设计 |
| D10 | 旧共享 `user`/`tenant`/`tenant_membership` 表的退场策略 | Phase 2 把 `tenantapi`/`searchapp` 读取迁到 `identity_*` 投影；共享表仅保留 rag 社区模式兼容/逐步退场 | 决定 R-P0-05 的实施方案与工作量 |

**决策记录（2027-01-01，按用户「一至六逐项实施」指令采纳上表推荐默认值，D5 另见 ADR）**

| # | 决策 | 落地影响 |
|---|---|---|
| D1 | **不包含**引擎数据面；本方案只迁管理/配置面，datasets/chunks/retrieval/chats 等数据面留在 rag-go | Phase 3 范围按 §3.5 管理面清单执行 |
| D2 | 企业/SSO 显示名**不允许**用户改（uid 管理，资料页只读）——已实现（kb-app PATCH code101 拒绝 nickname/display_name；前端企业只读提示） | 无后续动作 |
| D3 | `nickname_override` **暂不启用**（列预留，无写入口；SEC-KBP-09 按「不启用」关闭） | 前端/API 不暴露 |
| D4 | **继续维护**社区模式：保留 rag 社区认证与 `/users/me` 回退（`BFF_PROFILE_SOURCE/WRITE=rag`） | 回滚/社区路径长期保留 |
| D5 | 模型配置**唯一管理真源 = kb-app/RAG DB 模型中心**（`tenant_model_provider`/`tenant_model_instance`/`tenant_model` + `tenant_llm`），运行时统一经 `modelGateway` 三模式出口（`team`=intellect-team gateway / `embedded`=kb-model-gateway / `external`=外部 OpenAI 兼容平台）；agentui/BFF 模型管理面迁 kb-app 时作为模型中心适配层，不新建第四套源。详见 `docs/ADR-D5-model-source-2027-01-01.md` | Phase 3-c 开工门解除（按该 ADR 设计） |
| D6 | kb-app 本地扩展（quota/note/tags/enabled_local）**暂留 kb-app 本地 overlay**，不上收 uid | `kb_user_ext` 保留 |
| D7 | Phase 2-3 **保留 legacy 运维管理会话**；Phase 4 评估并接入 UID 应用权限（`kb-app` 应用契约 + 平台档权限点） | Phase 4 U18 |
| D8 | KB 入口 `api_token` **保留 kb-app** 管理（更名 KB key 管理），不迁 uid | Phase 2 U12 |
| D9 | kb-app 部署租户单例（`identity_tenant`）**保留 kb-app 配置**，不归 uid | 无后续动作 |
| D10 | Phase 2 将 `tenantapi`/`searchapp` 读取迁到 `identity_*` 投影；共享 `user`/`tenant`/`tenant_membership` 仅保留 rag 社区模式兼容并逐步退场 | Phase 2 U8 |

---

## 7. 方案评审

### 7.1 评审范围与方法

- 评审视角：架构一致性（与 UID 长期共存约束、统一 KB 门面 v2/v7 设计）、身份与安全（单一真源/权限/审计/越权）、数据所有权与迁移（映射/回填/级联/回滚）、运维与可用性（单点/降级/开关）、前端与产品（入口/交互/文案）、测试与文档。
- 评审输入：本文件 §1-§6、各仓代码实测与既有设计文档（`identity-architecture-target-proposal-2026-12-09.md`、`2026-12-31-kb-single-facade-closure-design.md`、`intellect-uid/docs/analysis/2026-12-05-intellect-uid-kb-app-merge-feasibility.md`、`intellect-uid/docs/uid-app-perm-tier-manual.md` 等）。
- 评审结论：**有条件通过**——Phase 0/1 可立即排期；Phase 2 以 R-P0-01（offboarding 级联）、R-P0-05（旧共享表读取迁移）、R-P1-09（全量对账补洞）为开工门；Phase 3 以 R-P0-03 模型真源 ADR 为开工门；R-P0-04 范围歧义需 D1 拍板确认。

### 7.2 评审发现与处置（已回写方案）

| 编号 | 级别 | 问题（评审发现） | 影响 | 处置 / 方案回写 |
|---|---|---|---|---|
| R-P0-01 | P0 | 替换 kb-app 用户管理时漏掉 **offboarding 级联**：uid 删除/停用人员不会自动清理 rag 数据集/对象存储/记忆/`api_token`；完整级联目前只在 rag-go `DELETE /api/v1/admin/users/{email}`，kb-app 恒 501 | 离职/停用账号残留数据与访问能力（安全与合规风险） | 新增 §3.3.3.3 offboarding 消费者与 Phase 2 前置任务；保留 rag 级联为内部服务令牌端点；未实现前不得删用户管理 API |
| R-P0-02 | P0 | 身份/偏好边界原先含糊：uid Person 无 avatar/timezone/language；若继续让 kb-app 存 display_name 会与 uid 形成双写 | 资料页“用户名能编辑”的假入口重演；姓名口径分裂 | §3.2/§3.4.1 明确拆分：身份字段只读来自 uid 投影；kb-app 只存偏好；PATCH 白名单拒绝身份字段；D2/D3 待拍板 |
| R-P0-03 | P0 | “模型配置/供应商迁 kb-app”未评估 **多真源**：生产同时存在 rag `/providers`、BFF `BFF_MODEL_PROVIDER_SOURCE=gateway`（model-center）、aistack 模型目录 | 迁移可能造出第四套模型源，导致模型选择/默认模型不一致 | §3.5 模型域标注 Phase 3 门控 + D5 模型真源 ADR；未拍板前不启动模型域迁移 |
| R-P0-04 | P0 | “其余不在 kb-app 的业务面功能迁移至 kb-app”存在 **范围歧义**：管理面 vs 引擎数据面（datasets/documents/chunks/retrieval/chats 135 条） | 若按字面含数据面 → 巨型重写项目，工期/风险不可控 | §3.1/§3.5/§6.3 D1 明确边界：本方案迁管理/配置面，数据面保留引擎；需需求方确认 |
| R-P0-05 | P0 | 退役 `adminuser` 写入口时遗漏**旧共享 `user`/`tenant` 表的读取消费方**：`tenantapi` 的 `/api/v1/tenants*` join 旧 `user`（`internal/tenantapi/store.go`）、`searchapp`、rag 社区登录 | 成员/租户/搜索列表变空或报错；直接阻塞 Phase 2 | §3.3.3.7 + Phase 2 前置任务：先迁读取到 `identity_*` 投影或维护兼容行；验收 ID-07；决策 D10 |
| R-P1-01 | P1 | 身份键四空间（uid person/person_no/principal_uuid、kb-app local 32hex、team `mem_*`、legacy user id）映射与回填未细化 | 偏好/权限错配；回填失败 | §3.3.2 解析链 + §3.4.4 回填流程；沿用 `identity_link`/`TeamAliasLookup`/overrides；未匹配输出清单 |
| R-P1-02 | P1 | **两套管理身份并存**：kb-app `/api/v1/admin/*` 用 legacy 超管会话（共享 `user.is_superuser`），UID 门户用断言；替换后权限/审计口径分裂 | 谁能管什么不清；审计分裂 | §3.3.4 明确过渡边界；新增 D7（Phase 4 接 UID 应用权限）；Phase 2-3 保留 kb-app 运维会话并标注 |
| R-P1-03 | P1 | Profile 依赖 kb-app：若 kb-app 不可用且 `/auth/me` 强依赖，会拖垮登录态探测 | 全站登录态误判 | §3.4.3 超时 2-3s + 降级为 gateway 身份；`/auth/me` 不得因偏好失败而 401/502 |
| R-P1-04 | P1 | `api_token`（KB 入口 key）归属易与 uid 权限混淆 | 若误迁 uid，`kbgate` 读取链断裂；若不迁，用户会问为何不在 uid 管 | §3.2/§3.3.1 明确 kb-app 专属（门面 key/租户绑定）；D8 记录；UI 更名 KB key 管理 |
| R-P1-05 | P1 | 社区模式兼容未覆盖：kb-app 新 `/users/me` 若替换 rag 旧接口，社区部署行为可能回归 | 社区用户无法改密/改名/无偏好 | §3.4.2/§3.4.5/§3.4.3：`BFF_PROFILE_SOURCE=rag` 回退；kb-app local 模式兼容；D4 明确社区继续维护 |
| R-P1-06 | P1 | 安全/审计：profile PATCH 可能被伪造 `X-Intellect-User` 绕过（header 通道与断言通道差异）；`mem_*` 解析失败处理不清 | 越权写他人偏好/身份 | §3.4.2：`RequireUser` + 服务令牌+身份头成对；解析失败 PATCH fail-closed；字段白名单/大小/时区校验；审计记录 |
| R-P1-07 | P1 | kb-app 的 `/admin/v1/sync/*` 是管理面触发入口；迁走后若直接删，会影响同步运维 | 同步无法手动触发/观测 | §3.3.1/§3.3.3：迁到内部维护端点（服务令牌 + 定时器），保留运维可观测；同步水位/告警不丢 |
| R-P1-08 | P1 | Phase 3 迁移域（连接器/渠道/系统配置）缺 cron/外部消费方清单（如 `connectors/sync-due` 被 K8s CronJob 直接调用；BFF `RAG_GO_RULES` 前缀绑定） | 切换时漏改消费方导致 404/同步停摆 | Phase 3 每域迁移前置“消费方盘点”（cron/BFF/前端/网关/文档）；验收含消费方全量回归；旧路由并行窗口 |
| R-P1-09 | P1 | uid 模式**无全量同步对账**（无全量 ID 端点，删除仅靠 `deleted=true`）；`identity_link` 唯一约束 `(entity, local_id)` 限制一人多 IdP 身份 | 漏事件致离职账号残留/仍可访问；映射边界不清 | §3.3.3.6 + Phase 2 补定期全量对账/缺失 ID 探测；验收 ID-08；`identity_link` 限制登记为已知边界（如需一人多 IdP 另设计） |
| R-P1-10 | P1 | 把 kb-app「租户」交给 uid 管理存在**概念错位**：uid 只有 org/unit/project，无 kb-app 的 `identity_tenant`/workspace 单例 | 误把 `KB_IDENTITY_EXPECTED_TENANT_ID` 等部署配置当 uid 数据，或试图在 uid 建“租户” | §3.2 矩阵 + §3.3.3.5 + 决策 D9：部署租户单例保留 kb-app；uid 管身份侧组织/项目/成员；验收 ID-09 |
| R-P2-01 | P2 | 文档/台账漂移：`kbplatform-cutover-manual` 明确 `/api/v1/users` 归 rag；路由等价台账冻结；无 `profile` 归属文档 | 后续维护误判 | Phase 4 文档更新清单；本文件作为归属权威口径（v1） |
| R-P2-02 | P2 | `MEM_ADMIN_KEY` env 未接入、mem admin fail-open 口径（kb-app 兼容面）等既有缺陷 | 管理面安全语义不实 | Phase 3-a 修复 + 单测；mem 管理面收内网 |
| R-P2-03 | P2 | UI 重复入口清理范围大（`setting-team` 还被普通用户使用），直接删除可能破坏用户路径 | 用户投诉/功能不可达 | 先跳转/只读提示再下线；普通用户资料/偏好保留在 `/setting/profile`，团队/租户入口引导至 UID 门户对应只读视图或申请流 |
| R-P2-04 | P2 | 测试与发布成本：5 仓联改，需跨仓测试资产（uid/kb-app/agentui/rag） | 回归缺口 | Phase 1-3 各自补单测+集成测试；阶段验收以 §5 矩阵为准；发版按多仓同号列车与开关灰度 |
| R-P2-05 | P2 | uid 内置应用契约仅 `ai-devops`/`aistack`，**kb-app 未登记应用权限目录**；未来 kb-app 管理控制台并入 UID 权限缺基础 | 管理控制台权限无法映射到 uid 应用权限点 | Phase 4 在 uid 注册 `kb-app` 应用及平台档权限点（`app_registry`/`app_permission`），再把 kb-app admin 会话切到 UID 应用权限（决策 D7） |
| R-P2-06 | P2 | UID 门户存在 API-only 管理操作（人员状态变更/claim-idp/external-identity/项目关闭/黑名单/转移负责人/outbox 批量重试/系统健康） | 退役旧管理 UI 后部分操作无页面入口 | Phase 4 门户补页或保留运维脚本入口清单；不影响 API 级管理 |

### 7.3 被否/备选方案评估

| 备选 | 评估 | 结论 |
|---|---|---|
| 继续把 profile/preferences 留在 rag-go（只修 bug） | 止血成本低，但身份/偏好仍三处分裂，BFF 持续拼装，与 uid/kb-app 目标冲突 | 否（只保留社区模式兼容） |
| 把偏好字段并入 uid Person | uid 定位是身份/组织/授权，Person 无偏好字段；会污染身份模型并把应用级 UI 设置耦合进统一身份 | 否（偏好留 kb-app） |
| kb-app 与 uid 合并代码/库/进程 | 既有可行性文档已否（依赖/事务/故障域/许可/迁移风险）；用户明确长期共存 | 否（维持方案 E：能力整合、独立部署） |
| kb-app 用户/租户管理改为直接读写 uid 库 | 跨库耦合、破坏 uid 唯一写者与审计/av 机制 | 否（走 uid API/同步） |
| 模型配置等管理面也留在 rag | 引擎不再承载管理面的目标落空；但模型域多真源复杂，故设 ADR 门控 | 有条件：Phase 3-c 暂缓，先决策 |
| 把全部数据面（datasets/chunks 等）迁入 kb-app | 与 kb-app 的“平台/管理面”定位冲突，重写引擎成本巨大，延迟与故障域恶化 | 否；若需求方坚持需另立项（D1） |

### 7.4 评审结论与放行门

- **结论：有条件通过**。方案与“uid 长期共存 + 身份管理替换 + 业务管理面回 kb-app”的约束方向一致，且复用了已投产的 uid↔kb-app 同步/断言/投影基础。
- **放行门**：
  - Phase 0/Phase 1（profile）：**可立即开工**（Phase 1 不需等待 uid 决策；身份字段读现有投影即可）。
  - Phase 2（身份替换）：**R-P0-01 级联实现并通过测试账号验证、R-P0-05 旧共享表读取迁移完成、R-P1-09 全量对账补洞落地后方可开工**；remove 写 API 前必须完成映射与回填/offboarding 设计。
  - Phase 3-c（模型配置）：**D5 模型真源 ADR 拍板后方可开工**。
  - D1（业务面范围）：需需求方确认“管理面 vs 数据面”边界后再冻结 Phase 3 范围。

---

## 7.5 评审意见响应清单（v1.2）

> 本节把 §7.2 的每条评审发现映射到“方案回写点 + 实施任务 + 放行状态”，作为评审闭环依据。
> 实施默认按推荐决策推进（用户已下令“根据评审意见完善方案并开始实施”）；D1/D5 等需业务拍板项在对应阶段仍保留开工门。

| 编号 | 方案回写位置 | 实施任务/阶段 | 状态 |
|---|---|---|---|
| R-P0-01 offboarding 级联 | §3.3.3.3 / §4 Phase 2 前置 | Phase 2 前置：uid deleted/disabled → kb-app 消费者（停投影/吊销 `api_token`/调 rag 内部级联/清理 mem）+ 测试账号验证 | **已纳入，Phase 2 门** |
| R-P0-02 身份/偏好边界 | §3.2 矩阵 / §3.4.1 / §3.4.2 / D2/D3 | Phase 1：`kb_user_preferences` 只存偏好；身份字段读 uid 投影；PATCH 白名单拒绝身份字段；企业资料页用户名只读 | **已采纳，Phase 1 实施** |
| R-P0-03 模型多真源 | §3.5 模型域 / D5 | Phase 3-c 门控：先出模型真源 ADR；未拍板不动 | **已纳入，Phase 3 门** |
| R-P0-04 业务面范围歧义 | §3.1 / §3.5 / D1 | 默认按推荐：只迁管理/配置面，数据面留引擎；范围确认前 Phase 3 数据面不启动 | **默认推荐，待确认** |
| R-P0-05 旧共享表读取消费方 | §3.3.1 / §3.3.3.7 / Phase 2 前置 / D10 | Phase 2 前置：`tenantapi`/`searchapp` 读取迁投影或维护兼容行 | **已纳入，Phase 2 门** |
| R-P1-01 身份键映射 | §3.3.2 / §3.4.4 | Phase 1 解析链（resolver/TeamAliasLookup/本地 id 兜底）+ Phase 1 回填 | **Phase 1 实施** |
| R-P1-02 两套管理身份 | §3.3.4 / D7 | Phase 2-3 保留 kb-app 运维会话；Phase 4 接 UID 应用权限 | **已登记** |
| R-P1-03 Profile 依赖 kb-app 的降级 | §3.4.3 | Phase 1：BFF merge 超时 2-3s + 失败降级 gateway 字段 | **Phase 1 实施** |
| R-P1-04 `api_token` 归属 | §3.2 / §3.3.1 / D8 | 保留 kb-app KB key 管理，不迁 uid | **已定** |
| R-P1-05 社区模式兼容 | §3.4.2 / §3.4.3 / §3.4.5 / D4 | Phase 1：`BFF_PROFILE_SOURCE/WRITE=rag` 回退；社区 PATCH 转发 rag `/users/me` | **Phase 1 实施** |
| R-P1-06 安全/审计 | §3.4.2 | Phase 1：`RequireUser` + 服务令牌成对、字段白名单/大小/时区校验、解析失败 PATCH fail-closed、更新日志审计 | **Phase 1 实施** |
| R-P1-07 同步触发入口 | §3.3.1 / §3.3.3 | Phase 2：`/admin/v1/sync/*` 迁内部端点（服务令牌+定时器） | **Phase 2 实施** |
| R-P1-08 Phase 3 消费方盘点 | §3.5 / Phase 3 | 每域迁移前置消费方清单（cron/BFF/网关/前端/文档） | **Phase 3 任务** |
| R-P1-09 无全量对账 | §3.3.3.6 / Phase 2 前置 | Phase 2：定期全量对账/缺失 ID 探测 | **已纳入，Phase 2 门** |
| R-P1-10 部署租户概念 | §3.2 / §3.3.3.5 / D9 | 部署租户单例保留 kb-app；uid 只管身份侧 org/unit/project | **已定** |
| R-P2-01 文档/台账漂移 | Phase 4 | 更新切流手册/路由台账/本文件权威口径 | **Phase 4** |
| R-P2-02 既有缺陷（MEM_ADMIN_KEY 等） | §2.4.2 / Phase 3-a | Phase 3-a 修复 + 单测 | **Phase 3-a** |
| R-P2-03 UI 重复入口清理 | §3.3.4 / Phase 2 | 先跳转/只读提示，再下线；普通用户保留资料页 | **Phase 2** |
| R-P2-04 测试与发布成本 | Phase 1-3 | 分仓单测+集成测试；按阶段验收矩阵；多仓发版列车+开关灰度 | **持续** |
| R-P2-05 kb-app 应用契约缺失 | §3.3.3.8 / Phase 4 / D7 | Phase 4 在 uid 登记 kb-app 应用权限目录 | **Phase 4** |
| R-P2-06 UID 门户 API-only 缺口 | §2.5 / Phase 4 | 门户补页或保留运维脚本入口清单 | **Phase 4** |

### 7.5.1 Phase 1 实施规格冻结（kbapp-profile，九步交付）

- 交付范围：**kb-app profile 偏好域 + AgentUI BFF/前端接线**；不改 rag 数据面；社区模式走 rag 回退。
- kb-app：
  - 新表 `kb_user_preferences(user_id PK, avatar, timezone, language, color_schema, nickname_override NULL, updated_at, updated_by)`，迁移 `dao.MigrateProfilePreferences`（MySQL/PG 双 SQL，启动时执行，幂等）。
  - 新包 `internal/profile`：`GET /api/v1/users/me`、`PATCH /api/v1/users/me`（`userauth.RequireUser` 挂载；身份解析顺序=本地 id 直查 → `identity.Resolver.Resolve(external)`（`mem_*`→team alias→`identity_link`→local）→ `ResolveSubject` 断言 sub → 去 `mem_` 兜底；解析失败 GET 返回 `code:102`（BFF 降级），PATCH fail-closed；白名单仅 `avatar/timezone/language/color_schema`，拒绝 `nickname/display_name/email/password/role` 等身份字段；时区归一为 IANA id 并用 `time.LoadLocation` 校验；**avatar 安全白名单（评审 SEC-KBP-02）：仅 `data:image/{png,jpeg,jpg,webp,gif};base64,` ≤256KiB 或 `https://` URL ≤2048，拒绝 `image/svg+xml` 与 `http://`**；字段数 ≤16、字段名回显截断 64；语言/配色限长度与字符集；**更新写两条审计：结构化日志行（字段名，不含值）+ `adminaudit.Writer.WriteProfileUpdate` JSONL（actor=本地 id/request_id/PATCH/path/code=0）**；disabled 用户拒绝写入）。
  - `password_editable = (identity source == local)`；kb-app 自身不接受密码修改。
- AgentUI BFF：
  - `GET /auth/me` 企业模式合并源开关 `BFF_PROFILE_SOURCE=kbapp|rag`（未设默认 `rag`，回滚=切 rag）；kbapp 源调 `${KB_PLATFORM_URL}/api/v1/users/me`（身份头 `X-Intellect-User/Tenant/Role` + `X-Intellect-Service-Token=BFF_RAG_SERVICE_TOKEN`），超时 3s，失败降级 gateway 身份字段；两个来源共用 `fetchEnterpriseProfile` 合并/降级逻辑。
  - 新增 `PATCH /auth/me`：**流式请求体上限 512KiB（Content-Length 预检 + 读取计数，超限 413，SEC-KBP-01）**；企业模式校验 body 白名单（仅 `avatar/timezone/language/color_schema`，字段数 ≤8、非法字段名回显截断 64，其余 400），按 `BFF_PROFILE_WRITE`（未设跟随 `BFF_PROFILE_SOURCE`，默认 `rag`）转发 kb-app 或 rag `/api/v1/users/me`；**kbapp 路径上游 401 映射 502「Profile service unavailable」并留日志（SEC-KBP-08，避免触发会话复验）**；社区模式带 `Authorization` 透传 rag `/api/v1/users/me`；密码字段企业模式一律拒绝。
- AgentUI 前端：
  - 资料页企业/SSO 模式隐藏用户名编辑入口（只读展示 + 统一身份管理提示），时区/头像可保存，密码区保持 SSO 提示；社区模式保留改名/改密。
  - `use-profile.ts` 保存改走 BFF `PATCH /auth/me`（新 `useUpdateProfile` 钩子；参数类型 `ProfileUpdatePayload` 收窄，QA-KBP-06），成功后 invalidate `['userInfo']`。
  - **语言菜单 `useChangeLanguage` 也改为 `useUpdateProfile({ language })`（统一偏好写入口，QA-KBP-07）；登录时一次性语言同步仍留 rag 兼容路径。**
  - i18n 新增 `usernameSsoManaged/usernameEnterpriseManaged`（zh/en/zh-traditional）。
- 九步资产：`tests/e2e-tests/{outline,cases,fixtures,spec,reports}/kbapp-profile*`；手册 `docs/kbapp-profile-manual.md`；报告 `tests/e2e-tests/reports/REPORT-kbapp-profile-2027-01-01.md`。
- 验收：kb-app go 单测（profile handler/store/dao 迁移）+ agentui BFF vitest + 前端 jest/type-check 全绿；本地 kb-platform 启新路由后 curl 冒烟（GET/PATCH/降级/拒绝身份字段）；生产部署与灰度开关翻转列 R6（本轮不直接上生产）。

---

## 7.6 代码评审整改轮（v1.3，2027-01-01）

评审报告：`tests/e2e-tests/reports/REVIEW-kbapp-profile-2027-01-01.md`（结论：**通过，P0=0**）。

### 7.6.1 已修复项（两轮）

| 编号 | 级别 | 发现 | 修复 |
|---|---|---|---|
| SEC-KBP-01 | P1 | BFF `PATCH /auth/me` 无请求体上限（DoS + 错误回显放大） | `readProfileBody` 流式 512KiB 上限（413）+ 字段数 ≤8 + 字段名回显截断 64 |
| SEC-KBP-02 | P1 | kb-app avatar 接受 `image/svg+xml` 与 `http://` | MIME 白名单（png/jpeg/jpg/webp/gif）+ 仅 `https://` |
| SEC-KBP-03 | P2 | 未知字段名回显放大（kb-app） | 字段数 ≤16、字段名截断 64 |
| SEC-KBP-04 | P2 | `resolveUser` 吞非 NotFound 错误 | 非 NotFound 错误落日志（语义不变） |
| SEC-KBP-06 | P2 | profile 审计未落 adminaudit JSONL | `adminaudit.Writer.WriteProfileUpdate` + `server.go` 接线；保留字段日志行 |
| SEC-KBP-08 | P2 | BFF PATCH kbapp 上游 401 被当成会话 401 | kbapp 上游 401 → 日志 + 502；rag 路径不变 |
| QA-KBP-01 | P2 | BFF 两 profile 合并函数重复 | 抽 `fetchEnterpriseProfile` 复用 |
| QA-KBP-02 | P2 | BFF PATCH `meResp.json()` 未捕获异常 | 捕获返回 502 并留日志 |
| QA-KBP-03 | P2 | kb-app 字段数/字段名无边界 | 常量与校验统一 |
| QA-KBP-04 | P2 | BFF 缺开关跟随/边界用例 | 新增 3 例（跟随开关、413/400 边界、kbapp 401→502） |
| QA-KBP-05 | P2 | 缺 `ResolveSubject` 路径单测 | fakeResolver 实现 ResolveSubject + 新单测 |
| QA-KBP-06 | P2 | `useUpdateProfile` 类型宽泛 | `ProfileUpdatePayload` 类型收窄 |
| QA-KBP-07 | P2 | 语言菜单仍走 rag | `useChangeLanguage` 改走 BFF `PATCH /auth/me` + 单测 |

### 7.6.2 维持登记（不阻塞，平台级/现状注记）

- SEC-KBP-05：CSRF 依赖 `imt_token` Cookie `SameSite=Lax`（与既有端点同姿态，平台级双提交 token 另立项）。
- SEC-KBP-07：header 通道裸头信任仅限非断言/本地姿态（生产已配 `KB_PLATFORM_HEADER_TRUST_TOKEN`）。
- SEC-KBP-09：`nickname_override` 列只读（无写入口，待 D3 决策启用）。
- SEC-KBP-10：头像 `https://` 外链仅本人可见；如未来聚合展示需代理/白名单。
- QA-KBP-08：`updated_at` 为新增字段，前端未消费，向后兼容。
- QA-KBP-09：上线前核对三处服务令牌同值（见 §7.6.3）。

### 7.6.3 Phase 1 上线运维检查单（回填/开关/令牌）

1. **令牌同值核对（QA-KBP-09）**：`agentui` 的 `BFF_RAG_SERVICE_TOKEN` = 门面 `_legacy_auth` 比对值（kb-platform per-caller key `KB_PLATFORM_RAG_SERVICE_TOKEN`）= kb-platform `KB_PLATFORM_HEADER_TRUST_TOKEN`；不一致时 GET 降级、PATCH 返回 502（kbapp 源）/401（rag 源）。上线前用只读 curl GET `/kb/admin/api/v1/users/me`（带身份头+服务令牌）确认 200 `code:0`。
2. **部署顺序**：kb-app 新镜像（含 `kb_user_preferences` 迁移 + profile API）→ 校验迁移日志/表存在 → 置 `BFF_PROFILE_SOURCE=kbapp`（先读灰度）→ agentui 新镜像 → 验证 `/auth/me` 返回 kb-app 偏好 → 置 `BFF_PROFILE_WRITE=kbapp`（写灰度）→ 验证 PATCH 落库/审计 JSONL → 观察窗口 → 回调切 rag 演练。
3. **回填**：执行 rag `user` 偏好 → `kb_user_preferences` 的幂等回填（经 `identity.Resolver` 映射 `mem_*`/裸 id → 本地 id；未匹配输出清单）；核对关键账号时区/头像。
4. **审计**：确认 `/tmp/intellect-kb-app/admin-audit.log`（或 `KB_PLATFORM_ADMIN_AUDIT_LOG`）出现 `PATCH /api/v1/users/me` 行（actor=本地 id、code=0）。
5. **回滚**：`BFF_PROFILE_SOURCE=rag` / `BFF_PROFILE_WRITE=rag` 切回旧链路；kb-app 表/路由保留无副作用。
6. **未迁项登记**：登录时 `saveSetting({language})` 一次性同步仍走 rag（非用户交互主链）；后续可随社区退场一并处理。

### 7.6.4 生产上线执行记录（A1–A8，2027-01-01）

| 步骤 | 执行 | 结果 / 证据 |
|---|---|---|
| A1 提交推送 | agentui `08a1ccfd`（代码）→ `0840f107`（v0.8.26）→ `ddd87c56`（部署提版）→ `328181a2`（读开关）→ `6fa4391d`（写开关）；kb-app `462e3b3`（Phase 1）→ `012c853`（回填脚本）→ `a23ae3b`（回填映射修正） | 已推 gitee；agentui main=simon；kb-app origin/main=`a23ae3b`（origin/simon 仍为并行会话 `c5ee23d` model-gateway，未强推覆盖，待合并） |
| A2 kb-app 发版 | 四仓 tag v0.42.47（rag `f2ba7b36e`/dsl `457034d`/mem `0e8eb45`/kb-app `462e3b3`）→ 列车 #203 SUCCESS → bump-prod `ee1dd65`/`074be6d` → argocd sync intellect-kb-app-prod | combined `0.42.47`、rag-go `v0.42.47-arm64`、mem `v0.42.47-arm64` 全 Running；kb-platform 日志注册 `GET/PATCH /api/v1/users/me`；`kb_user_preferences` 9 列表已建（迁移幂等）；dsl-go #104 闸⑨失败为并行会话 owner_user_id fixture 偏移（预存，不阻塞） |
| A3 agentui 发版 | tag `v0.8.26`（`0840f107`）→ agentui-release #1 SUCCESS → kustomization `newTag: 0.8.26` → argocd sync agentui | `hub.wust.edu.cn/intellect/agentui:0.8.26` pod Running |
| A5 令牌核对 | 取各 pod env sha256 前 16 位比对：agentui `BFF_RAG_SERVICE_TOKEN` = kb-platform `KB_PLATFORM_HEADER_TRUST_TOKEN`/`KB_PLATFORM_RAG_SERVICE_TOKEN` = 门面 `_legacy_auth` = `07e35bc3808ff89f` | 同值（低优先级 `RAG_SERVICE_TOKEN` 不同，未被 profile 链路使用） |
| A6 回填 | 先 dry-run，再 apply；首跑发现映射顺序偏差（`mem_a4e3…` 错配到停用 local 行 `a4e3d7e1…`），修脚本（identity_link/team 别名优先、去前缀 local 兜底最后）并更正数据 | 终态 2 行：`f818a3a8…`（Simon Gu）language=zh-Hans（updated_by=backfill）、`02a06f3e…`（何中凯）language=zh-Hans；UNMATCHED 2 行：`mem_2195dd817a4832fa`（生产 Resolver identity_not_found→GET code102）、`2b0cdab…`（admin local 不在 uid）——留人工核对，后续可幂等重跑 |
| A4 开关灰度 | 读：`BFF_PROFILE_SOURCE=kbapp`（`328181a2`）→ sync/验证 → 写：`BFF_PROFILE_WRITE=kbapp`（`6fa4391d`）→ sync | agentui pod env 两键均 kbapp；两次 rollout 成功；BFF 日志无 profile 错误；`/api/bff/auth/me` 未登录 401、站点 200 |
| A7 生产实测 | 从 agentui pod 用 `X-Intellect-User: mem_a4e3d7e16e2ad0cb` + 服务令牌直连门面 `/intellect-kb/kb/admin/api/v1/users/me`：GET→code0（id=f818a3a8…、language=zh-Hans、password_editable=false）；PATCH nickname→code101「field nickname is not editable」；PATCH language/timezone=Asia/Shanghai→GET 回读一致→PATCH timezone="" 还原（终态 timezone=null、language=zh-Hans）；GET mem_495c…→`02a06f3e…`何中凯 zh-Hans；GET mem_2195…→code102 | API 级通过；生产浏览器 UI 走查受 SSO 挡自动化（R6-KBPROF-02 保留） |
| A8 审计核查 | `/tmp/intellect-kb-app/admin-audit.log`：3 条 JSONL `{"request_id":"a7-kbprof-verify-1","actor":"f818a3a8…","method":"PATCH","path":"/api/v1/users/me","status":200,"code":0}`（被拒 101 请求不写） | 通过 |

**回滚**：`BFF_PROFILE_SOURCE`/`BFF_PROFILE_WRITE` 改 `rag`（或删键）并 argocd sync agentui；kb-app 表/路由保留无副作用。**待跟进**：2 个 UNMATCHED 账号人工核对（如补 identity_link 可幂等重跑回填）；kb-app `simon` 分支与 main 收敛（不覆盖并行会话提交）；生产浏览器 UI 走查。

### 7.6.5 收尾与分阶段实施状态台账（2027-01-01，U1–U5 + 一至六逐项）

**本批已完成（代码/操作/文档均已推送）**

| 项 | 结果 | 证据 |
|---|---|---|
| U1 回填 UNMATCHED 核对 | ✅ | · `mem_2195dd817a4832fa` → team identity `wust-sso provider_id=1390901` → `identity_user.unified_id=1390901` → 郑策 `2df558a1…`。根因：team 别名桥只查 `identity_link`（external_id=登录名 cezhengwust），工号只在 unified_id。修：`resolveTeamAlias` 未命中回落 `ResolveUserID` 三键（commit `7c23155` + 测试 `TestResolverTeamAliasBridgeFallsBackToUnifiedID`）；回填脚本加 unified_id 分支并重跑 → 终态 3 行 `kb_user_preferences`（f818a3a8/02a06f3e/2df558a1，language=zh-Hans，updated_by=backfill）。<br>· `2b0cdab…`（admin@intellect.ontoweb.cn，`is_superuser=t`）= rag legacy 超级管理员（`RAG_IDENTITY_HEADERS` 固定运营账号），不在 `identity_user`/`identity_link`，不经 `/auth/me` 用户面 → **登记不回填**（如未来需要，另建 identity_link）。<br>· 生效需 kb-app v0.42.48 发版（见下）。 |
| U2 kb-app 分支收敛 | ✅ | origin/simon（`664cacb` model-gateway + kb-legs 收尾）与 origin/main（`a23ae3b` profile/回填/CI bump）合并 + U1 修复 → **main=simon=`7c23155`**（fast-forward 双推，无覆盖）；`go build ./...` + identity/profile/modelgateway/adminaudit/dao 测试全绿 |
| U3 回滚演练 | ✅ | 切 `BFF_PROFILE_SOURCE/WRITE=rag`（`b4da67b7`）→ sync → pod env 确认 + rollout 成功 + rag leg 直连 `/intellect-kb/api/v1/users/me` 200（code0，language=zh-Hans，id=mem_a4e3…）→ 翻回 `kbapp`（`75820a97`）→ sync → 两键 kbapp + rollout 成功。记录：SSO 挡登录态，端到端登录会话的 `/auth/me` 未在演练中实测（R6） |
| U4 生产浏览器走查 | ✅（用户登录后自动化完成） | 2027-01-01 用户登录后于 IAB 生产 `/setting/profile`（Simon Gu）全项通过：①用户名只读+「用户名由统一身份认证管理」提示，用户名框与时区框等宽对齐；②时区弹窗标题「编辑时区」；③时区选 Tokyo 保存→toast「更新成功」→DB `timezone=Asia/Tokyo`（updated_by=self:identity-header）；④头像夹具 `e2e-avatar-200.png` 经 File+DataTransfer 直传→裁剪弹窗「剪裁图片」→确认→表单/顶栏/侧栏头像同步、DB avatar data URL 2142 字符；⑤密码区 SSO 提示正确；⑥语言菜单切 English→UI 全英文（Account/Name/Time zone/Edit Time Zone 本地化正确）→DB `language=en`；⑦时区/语言还原+头像移除（× 按钮）恢复初始态；⑧刷新后偏好持久回显；⑨审计 JSONL 新增 6 条 `PATCH /api/v1/users/me`（actor=f818a3a8…、code=0）。证据：`tests/e2e-tests/results/kbapp-profile/u4-prod/01..08.png` + README.md |
| U5 登录语言同步走 BFF | ✅ | `use-login-request.ts` 改 `useUpdateProfile(true)` → `PATCH /api/bff/auth/me`（企业按开关落 kb-app，社区透传 rag）；`useUpdateProfile(silent)` 新增；`tsc` 0、相关 jest 16 例通过；commit `a288be96`（需 agentui v0.8.27 上线生效） |
| 二 D1–D10 | ✅ | 采纳推荐默认值，记录见 §6.3；D5 单独成文 `docs/ADR-D5-model-source-2027-01-01.md`（唯一管理真源=RAG DB 模型中心；运行时统一经 modelGateway 三模式出口；不建第四套源；Phase 3-c 开工门解除） |
| 六 SEC-KBP-05 | ✅ | `PATCH /auth/me` 增加 Origin/Referer 允许来源校验（`resolveAllowedProfileOrigins`/`isProfileRequestOriginAllowed`，白名单=CORS_ALLOWED_ORIGINS，回落本地默认；无 Origin/Referer 的非浏览器客户端放行；跨站 403）；`auth.test.ts` 89 例全绿（新增跨站 Origin/Referer 403 + 允许来源放行例）；commit `42ae24b6`（需 agentui v0.8.27） |
| 六 SEC-KBP-07/09/10、QA-KBP-08 | 登记关闭 | 07=生产已配 `KB_PLATFORM_HEADER_TRUST_TOKEN`（A5 同值）；09=D3 不启用 `nickname_override`；10=头像 https 外链仅本人可见（自读）；08=`updated_at` 新增字段前端未消费、向后兼容 |

**下一批（Phase 2，代码勘察已完成，可直接开工）**

| # | 任务 | 勘察结论（文件/行）→ 实施要点 |
|---|---|---|
| U6 | **offboarding 级联** | kb-app `internal/identity/sync.go`：`syncUsers` 的 `Deleted`（L383-390）与非投影停用（L391-404）只做 `enabled_upstream=0`+`auth_version`+tombstone，**无级联**；`disableMissingUsers` 同理。缺：post-commit 钩子、`api_token` 吊销（`internal/adminuser/keys.go`，tenant_id=legacy user id）、legacy `user.is_active` 停用、rag 内部级联端点（rag-go 只有 admin 会话的 `DELETE /api/v1/admin/users/{email}`，级联在 `internal/adminusers/{delete_user,cascade,cascade_related}.go`；`adminusers.Store.PrecheckUser` 拒活跃账号与超管）、mem 清理（kb-app `internal/memory` 有批量删除路由 L719-747 无调用方）。映射：legacy user id = team `member_id`（如 `mem_a4e3…`）；team 别名反向 + `identity_link` 可解。建议：新增 `internal/offboard` 包（开关 `KB_OFFBOARD_ENABLED` 默认 off）+ `Syncer.SetOffboardHook`（事务提交后触发，幂等）+ rag-go `POST /internal/v1/users/offboard`（X-Intellect-Service-Token=`isServiceCredential`，内部调 `UserDeleter.DeleteUser`）。另修两处残留：`explicitTenantRoles`/`MembershipsByUser` 未过滤 `enabled_upstream`。估算 400-600 行含测试。 |
| U7 | **全量对账补洞** | uid `/api/sync/*` 支持 `snapshot`+`since_seq` 分页（`intellect-uid/internal/api/server_sync.go:94-199`）但只有变更日志，无「当前全量 ID」端点 → kb-app `UIDSource` 忽略 since（`uid_source.go:161-249`），`UpstreamIDs` 返回 nil（L245-249），`Full==Incremental`（24h ticker 空转）。建议二选一：(a) uid 增 `GET /api/sync/persons/ids`（+teams/projects/memberships，scope sync:read，返回当前未删 ID 集）→ kb-app `UIDSource.UpstreamIDs`/`FullMembershipSnapshot` 实现真对账；(b) kb-app 独立 `Reconcile`（从 seq 0 重放 snapshot 计算存活集，diff `identity_user`/`identity_team`/`identity_project`/membership，只读报告 + `?apply=true` 停用缺失项），暴露 `/internal/v1/identity/reconcile`。推荐 (a)+(b) 只读报告先行。 |
| U8 | **旧共享表读取迁移** | `internal/tenantapi/store.go`：`ListTenantsForUser`(L91-120)/`ListMembersOfTenant`(L124-158) `JOIN "user" u`；`UserByID`(L202-218)/`UserByEmail`(L221-237) 直读 `"user"`；`internal/searchapp/dao.go`：`listByTenants`(L171-174)/`detailByTenant`(L249-252) `LEFT JOIN "user" u ON u.id = s.tenant_id`。k-app `identity_user` 与 legacy `user` 是两个 id 空间（uid 本地 id 32hex vs legacy mem_*）→ 迁到 `identity_user`（nickname←display_name、email、is_active←enabled_upstream、update_date←updated_at、avatar 置空/null），社区/本地模式双读回落。改后补 `/api/v1/tenants*` + searchapp 回归（含 uid owner 租户 254da… 成员可见）。 |
| U9/U10 | **写面冻结 + sync 迁内部** | kb-app `internal/server/server.go` 挂 `/admin/v1/*`（identity handler）与 `/api/v1/admin/users*`（adminuser handler）；加 `KB_LEGACY_IDENTITY_ADMIN` 开关（默认 true，uid 模式生产配 false 后写路由 403/404）；`/admin/v1/sync/*` 迁 `/internal/v1/identity/sync`（service token=`KB_IDENTITY_SERVICE_TOKEN`，已有 `RegisterInternalRoutes` 同款 authorize），保留定时器。 |
| U11/U12/U13 | **UI/命名/身份规划** | `src/routes.tsx:176-179` `/setting/team`、`:349-362` `/admin/users`；uid 门户 `/uid/org?tab=persons`/`/uid/persons/*` 已有 → `/setting/team` 与 `/admin/users` 跳 `/uid` 并提示；`adminuser` `/admin/users/{email}/keys*` 更名 KB key 管理；D7 运维会话规划（Phase 4）。 |

**Phase 3 / Phase 4（未开工，按方案 §4 + D5 ADR）**

- P3-a：mem `forgotten`/`admin/tasks` 补 kb-app + `MEM_ADMIN_KEY` 接线（R-P2-02）；系统运行配置补齐（storage config、stats/status、oceanbase、app permissions）；任务取消接 `adminkb`。
- P3-b：聊天渠道 → kb-app；数据源连接器 → kb-app（含 OAuth 回调/sync-due 消费方盘点 R-P1-08）；Langfuse 凭据。
- P3-c：模型配置/供应商/默认模型 → kb-app 适配层（按 D5 ADR：读写 RAG DB 模型中心表，不建第四套源）。
- P3-d：rag `/api/v1/admin/*` 退役（Phase 2 级联 + 各域对拍后）。
- Phase 4：kb-app 运维登录接 UID 应用权限（D7/U18）；uid 注册 `kb-app` 应用契约与平台档权限点（R-P2-05）；退役 `KB_IDENTITY_MODE=local` sync-back（U19）；UID 门户 API-only 页面（U20）；文档台账（U21）；观测面板/告警（U22）。

**待发版（本批代码生效所需）**

- kb-app **v0.42.48**：U1 resolver unified_id 回落 + U2 合并（含 model-gateway）+ 回填脚本更新。
- agentui **v0.8.27**：U5 登录语言同步 + SEC-KBP-05 Origin 校验 + 切流开关维持 `kbapp`。


### 7.6.6 Phase 2 实施记录（v1.5，2027-01-01）

**提交位**：kb-app `c63f10a`（main=simon）；rag-go `e513f3b2b`；agentui `0c6f6750`。全部默认开关保持与现状兼容（offboard 默认 off、写面冻结默认关、U8 读切换为行为增强），生产行为在显式配开关前不变。

| 项 | 实现（代码/接口/开关） | 测试/验证 | R6 注记 |
|---|---|---|---|
| **U6 offboarding 级联** | **rag-go**：`POST /internal/v1/users/offboard`（`internal/httpapi/user_offboard_routes.go`；机器门控同 ensure-shell：无钥匙 503 / 令牌错 401；`user_ids`+`emails` ≤50），`adminusers.Service.OffboardUser`（`internal/adminusers/offboard.go`：按 id→email 查行 → 超管拒绝 → 活跃账号先 `is_active='0'` → 复用完整 `DeleteUser` 级联）。**kb-app**：`internal/offboard` 包（`Service.Offboard`：kb_user_ext.enabled_local=0 → identity_membership.enabled=0 → DELETE api_token（本地+legacy 候选 tenant）→ legacy `user`.is_active='0'（跳过超管）→ rag 内部级联 → mem 清理；持久化队列 `kb_offboard_queue`（`dao.MigrateOffboardQueue` + 两方言 SQL）`Enqueue`/`Drain` 重试，attempts/last_error 可观测）；`LegacyLookup`（team 反向别名 `MemberIDsByPersonNoAll` + `KB_IDENTITY_TEAM_ALIAS_OVERRIDES` 反转）；`RagOffboardClient`；`MemoryCleaner`（`memory.ListMemoryIDsByTenant`/`BatchDeleteMemories`，仅 per-user tenant=userID 的记忆）；`identity.Syncer.SetOffboardHook`（事务提交后触发；`OffboardEvent{LocalID,ExternalID,Email,Reason}`，仅「启用→停用/删除/缺失」迁移首次上报，重复同步不重发）；残留修复：`explicitTenantRoles` 过滤 `enabled_upstream=1`、`MembershipsByUser` 要求 `enabled_upstream=1`。**开关**：`KB_OFFBOARD_ENABLED`（默认 **false**）、`KB_OFFBOARD_RAG_URL`（回落 `KB_RAG_SHELL_URL`）、`KB_OFFBOARD_RAG_TOKEN`（回落 `KB_RAG_SHELL_TOKEN`）、`KB_OFFBOARD_INTERVAL`（默认 1m 队列兜底 drain）。 | rag：`TestOffboardUserDeletesActiveAccount`/`RefusesSuperuser`/`ResolvesByEmailAndMissing`/`DeactivatesBeforeCascade` + 路由门控/空体/超限 2 例；kb-app：`internal/offboard` 4 例（停用+级联计数/错误记录/队列重试至成功/OnSyncEvents）+ `TestSyncUsersEmitsOffboardEventsOnTransition`（迁移上报、第二轮不重发） | ① 共享租户下 mem 记忆不按租户批量删（owner 非租户维度）→ 仅清 per-user tenant（遗留形态）；共享租户记忆清理列为后续项。② rag 级联沿用 console 删除语义（对象存储/文档引擎/记忆）；若级联依赖未装配则 rag 端点不挂载、kb-app 侧队列保持 pending 并记录 last_error。③ 生产启用顺序：先配 rag `RAG_GO_API_KEY`/服务钥匙 → kb-app `KB_OFFBOARD_ENABLED=true` → 观察队列 `kb_offboard_queue`。 |
| **U7 全量对账** | **kb-app**：`identity.UIDSource.FullLiveCodes`（`uid_reconcile.go`：change-log 从 seq 0 按 cursor 分页重放、冻结 snapshot、按 code 取最后一条得 live 集；不改 `identity_uid_state` 水位）；`identity.Reconciler`（`reconcile.go`：persons/teams/projects 对照 `identity_user`/`identity_team`/`identity_project`+`identity_link`；输出 upstream_live/local_active/orphans/missing/unlinked；`apply=true` 时 orphan 用户 `enabled_upstream=0`+墓碑+offboard 钩子（missing 原因）、orphan team/project 归档；重复执行幂等）；路由 `GET /internal/v1/identity/reconcile?apply=true`（`X-Intellect-Service-Token` = `KB_IDENTITY_SERVICE_TOKEN`，同 resolve 门控 501/401），仅 uid 模式挂载（`server.go`）。 | `TestReconcileReportOnly`、`TestReconcileApplyDisablesOrphans`、`TestUIDSourceFullLiveCodes`（含水位不变量）、`TestReconcileRouteGateAndApply` | ① memberships 不纳入本轮对账（uid 无全量成员快照；随用户/团队停用级联清理）。② missing（上游 live 本地缺失）仅报告不自动补建。③ 快照重放页数上限 400 页/对象（防循环）。 |
| **U8 旧共享表读取迁移** | `internal/tenantapi/store.go`：`ListTenantsForUser`/`ListMembersOfTenant` 改 JOIN `identity_user` + LEFT JOIN `kb_user_preferences`（avatar），`is_active`←`enabled_upstream`，`update_date`←`updated_at`；`UserByID`/`UserByEmail` 投影优先、legacy `"user"` 兜底（社区/本地兼容）。`internal/searchapp/dao.go`：`listByTenants`/`detailByTenant` 的 owner 字段改 `LEFT JOIN identity_user` + `kb_user_preferences`（display_name/avatar）。 | tenantapi handler 套件（fixture 补 identity_user/kb_user_preferences 两表并 seed）；searchapp handler 套件（两 fixture 同步补表）全绿 | ① searchapp 不再回落 legacy user（legacy tenant id 无投影行时 owner 昵称/头像为空，原值为合成名）。② tenantapi 保留 legacy 兜底（local/社区模式）。 |
| **U9 写面冻结** | `KB_LEGACY_IDENTITY_ADMIN`（默认 true；`config.LegacyIdentityAdminDisabled` 零值 false=不冻结，显式 false 置冻结）；`server.legacyIdentityAdminGate` 挂 `/admin/v1` 与 `/api/v1/admin` 组：冻结时非 GET 回 403（`/admin/v1/*` 写路由 + `/api/v1/admin/users*` 身份 CRUD），`/users/.../keys*` 豁免（D8 KB 入口 key），其余 `/api/v1/admin/*` 业务域不受影响；读路由保留。 | `TestLegacyIdentityAdminGateDisabled`（12 路径矩阵：403/200）与 `TestLegacyIdentityAdminGateEnabledByDefault`；既有 `TestIdentityRoutesWithoutDBAnswer501` 等全绿（零值默认不冻结） | 冻结后旧管理页写操作 403；生产启用需先配 `KB_LEGACY_IDENTITY_ADMIN=false` 并确认 UID 门户接管。 |
| **U10 sync 内部化** | `identity.RegisterSyncInternalRoutes`：`POST /internal/v1/identity/sync/full|incremental`、`GET /internal/v1/identity/sync/status`（`X-Intellect-Service-Token`=`KB_IDENTITY_SERVICE_TOKEN`，501/401 门控；复用 Handler 同步实现），server.go 挂载；定时器不变。 | `TestSyncInternalGateMatrix`（501/401/200+stats） | `/admin/v1/sync/*` 在写面冻结时 403；未冻结时两者并存。 |
| **U11 UI 跳转** | agentui `src/pages/portal/migrated.tsx`（迁移提示 + 1.5s 自动跳转 + 立即前往按钮）；路由：`/setting/team`、`/admin/users`、`/admin/users/:id`、`/admin/teams` → `/uid/org?tab=persons`；`/admin/projects` → `/dev/projects`；三语 locale `setting.portalMigrated.*`。 | `src/pages/portal/__tests__/migrated.test.tsx`（2 例：延时跳转/点击即跳）；`tsc` 0；portal 路由测试 14 例通过 | ① `/admin/tenant-bindings` 保留未跳转（属 BFF↔team/后端绑定配置，非 uid 身份功能；如产品要求可后续迁）。② 旧页面组件文件暂留（未挂路由），P3-d 清理。 |
| **U12 KB key 命名** | `internal/adminuser/handler.go` 契约注释：`/users/:email/keys*` = **KB 入口 Key（api_token）管理**（kb-app 专属、不受写面冻结影响、不迁 uid，D8）；响应/接口不变（与 rag parity）。 | 既有 adminuser 测试/对拍全绿 | UI 端无独立 KB key 管理页（仅 API/门户后续可按需补）。 |
| **U13 D7 规划** | 见下「D7 运维管理身份规划」 | 文档 | Phase 4 开工前评审。 |

**D7 运维管理身份规划（U13，Phase 4 输入）**

- 目标：kb-app 运维管理面（`/api/v1/admin/*` 除 KB key、`/api/v1/platform/*`、`/admin/v1` 读路由）的管理员身份从 legacy 超管会话（共享 `user.is_superuser` + Bearer 会话）迁移为 UID 应用权限（断言通道 + 应用权限点）。
- 前置：① 在 uid 应用管理登记 `kb-app` 应用契约与平台档权限点（如 `kb-app:platform-admin`、`kb-app:ops-read`，R-P2-05）；② BFF/门户带 uid 断言调用 kb-app admin 面（现有 `X-UID-Assertion` 验签已具备）；③ kb-app admin 中间件增加断言通道并按权限点授权，legacy 会话保留为 break-glass 开关（`KB_LEGACY_ADMIN_SESSION=true` 默认 true）。
- 迁移步骤：登记契约 → kb-app 双通道（会话∨断言+权限点）→ 门户运维页接权限点 → 关闭 legacy 会话（生产配 false）→ 审计双写对拍 → 文档与 i18n。回滚=重开 legacy 会话开关。
- 风险/边界：uid 门户 API-only 操作页面缺口（U20）；两套管理身份过渡期并存（评审 R-P1-02）；审计口径需统一到 adminaudit（actor=local id/email）。

**待发版（Phase 2 生效所需）**：kb-app **v0.42.49**（含 U6–U10 + 前批 U1/U2 及并行 model-gateway）+ rag-go 同列 v0.42.49（offboard 端点，需同 tag 四仓列车）+ agentui **v0.8.28**（U11 跳转 + 前批 U5/SEC-KBP-05）。


### 7.7 Phase 3–4 细化方案与首批落地（v1.6，2027-01-01）

**细化方案成文**：`docs/phase3-4-implementation-plan-2027-01-01.md`（v1.0）——把 P3-a–d 与 U18–U22 拆为 14 个工作包（WP），逐项给出目标接口、实现形态（A/B）、开关/灰度、验收、依赖、工期、回滚与风险；含实施顺序（4 个波次 + Phase 4 并行）、开关与回滚矩阵、验收用例矩阵（AC-MIG/P3A/P3C/P4）。

**本批已落地（代码+测试+门禁全绿）**

| WP | 实现 | 验收 |
|---|---|---|
| **P3-a1** 记忆管理缺口 | kb-app `internal/memory`：新增 `DELETE /api/v1/admin/messages/:memory_id/forgotten`（→ mem `PurgeForgotten`，data `{purged}`）、`GET /api/v1/admin/tasks`（转发 tenant_id/memory_id/state/limit/offset；items/total + `X-Total-Count`）、`GET /api/v1/admin/tasks/:task_id`（上游 404 → 业务码 404、上游 400 → 400）；沿用 `memAdminAuth` 门控 | `admin_tasks_test.go` 3 例 PASS（转发路径/查询/信封/404 映射） |
| **P3-a2** `MEM_ADMIN_KEY` 接线 | `MemAdminKey()` 链 = `KB_MEM_ADMIN_KEY` → `MEM_ADMIN_KEY`（与 mem-server 同名可单配）；`memAdminAuth` 入站接受独立管理钥匙（AdminAPIKey 或 MemAdminKey 任一；皆空维持 parity / `KB_PLATFORM_MEM_ADMIN_STRICT=1` 503） | `admin_tasks_test.go` 2 例 + 既有 key 矩阵/专用钥匙测试全绿 |
| **P3-a3** 任务取消接 adminkb | `allowedOperations["rag"] += "cancel"`；`RagAdapter.ValidateParams` cancel 分支（task_id+tenant_id+user_id）；`RagAdapter.submitCancel` → rag `POST /api/v1/tasks/{task_id}/cancel`（代租户身份头）→ Execution `state=canceled`；404→ErrNotFound(40401)、4xx→ErrRejected、5xx→ErrUnavailable | `rag_dsl_adapter_test.go` 新增 `TestRagAdapterCancel`/`TestRagAdapterCancelNotFound` PASS |
| **U18-a** uid kb-app 应用契约 | `intellect-uid` `appContractRegistry` 增 `kb-app` 契约：`platform-admin`（kb-app 平台管理员，platform 档不可直授，IdP Role 壳 `kb-app-platform-admin`）、`ops-read`（运维只读，platform 档）；`GET /api/app-contracts` 契约数 2→3 | `TestListAppContracts` 更新（排序 ai-devops/aistack/kb-app + kb-app 2 perms platform/non-assignable）+ `TestAppContractRegistry_AllContractsValid/kb-app` PASS；`go test ./internal/app ./internal/api` 全绿 |

**下一批（按细化方案 §4 波次）**：波次1 P3-a4 系统运行配置/P3-a5 mem admin 内网/U22 观测；波次2 P3-b1/b3/b2；波次3 P3-c1/c2/c3（模型中心适配层，遵守 ADR-D5）；波次4 P3-d1/d2/d3（退役，前置=U6 上产+对拍）；并行 U18-b/U19/U20/U21。


**评审整改（2027-01-01，REVIEW-phase3a-p2）**：质量+安全评审（P0=0，P1×2，P2×13，P3×6）后完成整改并复跑门禁全绿——① SEC-P3A-01 `memAdminAuth` 与 mem-server `protectAdmin` 同口径（配独立管理钥匙后仅认该钥匙、业务钥匙 401；`KB_MEM_ADMIN_KEY`/`MEM_ADMIN_KEY` 链；常量时间比较）；② SEC-P3A-02/03/04/05 memory 转发统一 helper（路径 id 正则+PathEscape、上游错误仅日志不回显、forgotten/index-delete/batch-delete 写 adminaudit JSONL `WriteAdminAction`）；③ SEC-P3A-06 取消改为动作路由 `POST /api/v1/admin/kb/tasks/{task_id}/cancel`（`Canceller` 接口，不伪造 Execution；提交路径移除 cancel）；④ SEC-P2-01..06 rag offboard 脱离请求上下文+写超时+审计；kb-app offboard `Drain` 互斥+done 行重入队+异步钩子+死信；reconcile 只读 GET + `POST /identity/reconcile/apply` + 安全阈值（live=0/孤儿>半数拒）；subtle 常量时间；⑤ QA-P2-01/02、QA-P3A-01..07 全部处理。未关闭登记：SEC-P3A-07（U18-b 接线属 Phase 4 下一 WP）。整改详见 `tests/e2e-tests/reports/REVIEW-phase3a-p2-2027-01-01.md` §6。


### 7.8 Phase 3 其余工作包与路由/基址环境变量收口（2027-01-01，v1.7）

- **Phase 3 其余 12 WP 落地**（详见 `docs/phase3-4-implementation-plan-2027-01-01.md` §3/§9、`REPORT-phase3-remaining-2027-01-01.md`）：kb-app 新增 `internal/adminsystem`（P3-a4 系统运行配置 6 路由）、`internal/chatchannel`（P3-b1）、`internal/connectors`（P3-b2：6 配置面直写共享表 + 11 执行腿代理回 rag-go）、`internal/langfuse`（P3-b3：SSRF 守卫+不回显 secret）、`internal/modelcenter`（P3-c1/c2：模型中心 4 表直写直读 + 连接测试等验证腿代理，ADR-D5 无新表）；U22 `GET /internal/v1/offboard/queue` + Drain 日志指标；helm `env.yaml` modelGateway 派生 `KB_PLATFORM_DEFAULT_*_MDL`（P3-c3）；rag-go 删 `plugin_routes.go`（P3-d2）；agentui 删 legacy 死页面（P3-d3）；P3-a5 运维手册成文（`kb-app docs/2027-01-01-mem-admin-internalization-runbook.md`）；P3-d1 盘点完成（生产 `RAG_GO_ADMIN_ROUTES=minimal` 即退役态，full 实现删码待 U6 上产+对拍）。
- **环境变量收口**（`REPORT-rag-env-consolidation-2027-01-01.md`）：`RAG_GO_RULES` 退役（BFF/Vite/nginx 单上游 + 静态 `/api/v1/*` 回环；管理面路由归 kb-app 门面 `facade.kbManagementPathRegex`）；`KB_RAG_API_BASE` 退役（kb-app `config.RagAPIBase` 由既有 `KB_RAG_SHELL_URL` 导入，缺省回落 `KB_OFFBOARD_RAG_URL` → catalog `kind=rag` 在线实例；values 同值替换）。
- **二轮收口（同日，用户令「按推荐方式来」）**：`KB_RAG_SHELL_URL` 与 `KB_INTERNAL_BASE` 退役——kb-app 出站 rag-go 默认改走同 pod 门面回环内部腿 `/kb/internal/rag/`（`RagAPIBase` = `KB_RAG_SHELL_URL` 可选覆盖 → internal 模式 `{127.0.0.1:9380+basepath}/kb/internal/rag` → `KB_OFFBOARD_RAG_URL` → catalog）；helm 删 `KB_RAG_SHELL_URL`，rag-go 地址仅在 chart `facade.ragGoUpstream`；`InternalBaseURL` 固定常量（不再读 `KB_INTERNAL_BASE`）；`INTELLECT_RAG_URL` 保留（BFF 唯一全局上游）。详见 `REPORT-rag-env-consolidation-2027-01-01.md` §7。
- **质量与安全评审 + 整改（同日，v1.9）**：评审 `tests/e2e-tests/reports/REVIEW-phase3-remaining-env-2027-01-01.md`（P0=0/P1=0/P2×5/P3×8）→ 用户令「根据评审意见修复代码，完善文档」→ **13 项全闭环**（详见评审报告 §5）：新增 `internal/tenantrole`（identity_membership owner/admin，精确租户优先、enabled_upstream 过滤、fail-closed），五个 Phase 3 管理域写面挂 `RequireAdmin`（403 40303 / adminsystem 40301）；connectors 可见性改 `tenantrole.IsAdmin` 不再读 `X-Intellect-Role`；门面平台/管理两条正则直通 location 补 `{{ $authGate }}`（`_legacy_auth`）；`RagAPIBaseFromInternal` + server `internalChannelReady` 启动自检回落；adminsystem `confMu`+`checkWritable`+stats 102 无 data+日期校验；connectors 频率/超时边界；modelcenter 类型校验 + `DeleteProviderCascade` 事务 + 拆 `handlers_models.go`/`store_tenant.go`；memory 死检查/注释清理；BFF `forceServiceToken` 补身份头/服务令牌；nginx `= /api/v1/auth`+`^~ /api/v1/auth/`+`= /api/v1/wargame`；新增 `tests/nginx-routes.test.sh`（28 断言）入 CI。提交位：kb-app `9b02d24`、agentui `3d8b2dc4`（main=simon）+ 文档提交；门禁复跑 kb-app go-gate rc=0、BFF vitest 1861 PASS、type-check rc=0、helm 12/12+4 套 PASS、nginx-routes 28/0。未发版/未切流。

### 7.9 Phase 4 收口与加固（2027-01-01，v2.0）

- **Phase 4 评审整改（同日，v2.1）**：`tests/e2e-tests/reports/REVIEW-phase4-2027-01-01.md`（P0=0/P1=0/P2×2/P3×15）→ 用户令「根据评审意见修复代码，完善方案」→ **P2 全修 + P3 修复 11 项 + 接受注记 4 项**（详见评审报告 §5）：`ops-read` 改封闭只读路由白名单（密钥/PII 类 GET 照旧拒绝）；`AdminAuthorizedLayout` 接受 uid kb-app 权限点会话（控制台死路消除）；uidperm 禁重定向/负缓存/uid 端点限流；合成凭证非超管；`subject` 通用参数；obs 队列抓取失败指标与告警；批量重试确认；补 3 个组件测试。门禁复跑全绿。
- **Phase 4 收口与加固**：U18-b kb-app 运维管理身份接 UID 应用权限（D7）——`internal/admin/dual.go` 双通道（legacy 超管会话 ∨ uid 断言 + `app/kb-app:platform-admin` 全量 / `ops-read` 只读）+ `internal/uidperm` M2M 权限点查询（uid 新端点 `GET /api/sync/app-permissions`）+ `KB_LEGACY_ADMIN_SESSION` 开关 + `/admin/v1` 审计 actor 统一；BFF `admin-users.ts` 附带 `X-UID-Assertion`；门户运行维护 `kbApp` TAB 按权限点门控（`kb-app-access.ts`）。U19 sync-back 退役标记 + `KB_BREAK_GLASS_ADMIN` + 迁移文档。U20 门户补齐 人员状态 / claim-idp / 外部身份 / 项目关闭 / 转移负责人 / 黑名单 / outbox 批量重试。U21 cutover manual v2 + rag ledger 指针 + frontend-architecture §5.5/§20。U22 部署侧 `GET /internal/v1/metrics` + reconcile 周期留痕 + `deploy/observability/kb-app-ops/`（PrometheusRule + Grafana + README）。详见 `docs/phase3-4-implementation-plan-2027-01-01.md` §13、`tests/e2e-tests/reports/REPORT-phase4-2027-01-01.md`。

---

## 8. 证据索引（关键文件）

- AgentUI：`src/utils/api.ts:62`、`bff/src/routes/auth.ts:272,673`、`src/pages/user-setting/profile/*`、`src/constants/setting.ts:57-63`、`src/services/uid/api.ts`、`src/pages/portal/*`、`deploy/k8s/agentui.yaml:154`
- rag-go：`internal/httpapi/{user_routes.go,user_write_routes.go,providers.go,connector_routes.go,connector_write_routes.go,connector_ops_routes.go,oauth_connector_routes.go,chat_channel_routes.go,batch3.go,langfuse_routes.go,plugin_routes.go,admin.go,admin_business.go,admin_users.go,usershell_routes.go}`、`internal/metadata/{user_profile.go,user_write.go}`
- kb-app：`internal/identity/{handler.go,provider.go,resolve.go,team_alias.go,source.go,sync.go,syncback.go,member_reverse.go,store_sync.go}`、`internal/userauth/middleware.go:271-315`、`internal/adminuser/{handler.go,users.go}`、`internal/admin/{handler.go,log_levels_handler.go}`、`internal/adminservice|adminconfig|adminsandbox|adminkb|adminfileshare`、`internal/memory/handler.go:93-119`、`internal/tenantapi/handler.go:36-60`、`internal/mcpapi/handler.go:47-59`、`internal/kbgate/kbgate.go`、`internal/server/server.go`、`internal/dao/migrate_identity_postgres.sql`、`docs/kbplatform-cutover-manual-2026-12-11.md`、`docs/identity-architecture-target-proposal-2026-12-09.md`、`docs/model-config-migration-plan.md`
- uid：`internal/api/server.go:74-250`、`internal/api/server_sync.go`、`internal/api/server_sync_write.go`、`internal/api/server_me.go`、`internal/domain/domain.go:97-123`、`internal/app/me.go`、`internal/app/syncfeed.go:120-190`、`docs/analysis/2026-12-05-intellect-uid-kb-app-merge-feasibility.md`、`docs/analysis/2026-12-05-kb-app-intellect-uid-identity-source-plan.md`、`docs/uid-app-perm-tier-manual.md`、`docs/contracts/kb-app-auth-contract.md`
- dsl：`cmd/dsl-service/internal/server/server.go:180-206`、`cmd/dsl-service/internal/boot/boot.go:94-131`、`intellect_dsl/tools/sandbox/executor_manager/api/routes.py:20-24`
- mem：`internal/server/server.go:277-299`、`internal/handler/admin.go:57,144,220,292`、`docs/go-mem-prod-manual.md`
- uid 数据模型/契约补充：`internal/migrations/postgres/0001_init.sql`、`0002_rbac.sql`、`0004_external_identity.sql`、`0007_app_registry.sql`、`0012_smtp_settings.sql`、`0017_sync_change.sql`；`internal/api/server_system_health.go`、`internal/api/server_m2m.go`、`internal/app/access.go`、`internal/domain/access.go:11-46`；`deploy/k8s/configmap.yaml:68-78`（`UID_ASSERT_AUD_MAP` 含 kb-app）；`intellect-uid/docs/analysis/2026-12-05-uid-first-login-provisioning-and-service-collaboration.md`（uid 非登录入口）
- kb-app 旧共享表消费方：`internal/tenantapi/store.go`（join legacy `user`）、`internal/adminuser/store.go:1-8`、`internal/searchapp/dao.go:173`；kb-app 门户页面清单：`src/pages/portal/*`、`src/services/uid/shared/resources.ts`、`bff/src/routes/uid.ts:1-45`
- 跨仓设计：`intellect-team/docs/plans/2026-12-31-kb-single-facade-closure-design.md`、`intellect-team/tests/e2e-tests/spec/kb-facade-closeout-spec.md`

---

## 9. 变更记录

| 版本 | 日期 | 变更 |
|---|---|---|
| v1.0 | 2027-01-01 | 初稿：保存 profile 缺陷分析 + 管理面清单；按用户补充约束加入“uid 长期共存/接管 kb-app 用户/租户/统一身份；其余业务管理面迁 kb-app”，给出目标矩阵、分阶段计划与评审（P0×4 / P1×8 / P2×4），并列出待决策 D1-D8 |
| v1.1 | 2027-01-01 | 按 uid 能力清查与 kb-app 身份面清查结果完善：补 uid 定位澄清（非登录服务/无偏好字段/应用授权模型/同步面）、kb-app 旧共享表读取消费方（R-P0-05）、uid 无全量对账与 identity_link 约束（R-P1-09）、部署租户单例概念（R-P1-10/D9）、kb-app 应用契约缺失（R-P2-05）、UID 门户 API-only 缺口（R-P2-06）、旧共享表退场决策 D10；评审计数更新为 P0×5 / P1×10 / P2×6 |
| v1.2 | 2027-01-01 | 新增 §7.5 评审意见响应清单（R-* → 方案回写点/实施任务/放行状态）与 §7.5.1 Phase 1 实施规格冻结；按用户指令启动九步交付实施 kbapp-profile（kb-app 偏好域 + BFF/前端接线） |
| v1.3 | 2027-01-01 | 代码质量与安全评审完成并两轮整改闭环：新增 §7.6（评审整改轮：P1×2 + P2×11 修复落地、SEC/QA 登记项、Phase 1 上线运维检查单含令牌同值/回填/审计/回滚）；§7.5.1 同步 avatar 白名单、请求体上限、审计 JSONL、401→502、语言菜单统一、ProfileUpdatePayload 类型收窄 |
| v1.4 | 2027-01-01 | 按用户「U1–U4 + 一至六逐项实施」指令：§6.3 追加 D1–D10 决策记录（采纳推荐默认；D5 另见 `docs/ADR-D5-model-source-2027-01-01.md`）；§7.6.4 追加收尾执行（U1 回填修正/UNMATCHED 核对、U2 分支收敛 main=simon=7c23155、U3 回滚演练、U5 登录语言同步走 BFF）；SEC-KBP-05 Origin/Referer 校验落地 |
| v1.5 | 2027-01-01 | Phase 2（U6–U13）实现落地：新增 §7.6.6 实施记录（U6 offboarding 级联 kb-app internal/offboard + rag `/internal/v1/users/offboard` + 持久队列 `kb_offboard_queue` + 开关 `KB_OFFBOARD_ENABLED` 默认 off；U7 Reconcile 报告/`apply` + `/internal/v1/identity/reconcile`；U8 tenantapi/searchapp 读迁 identity_user；U9 写面冻结 `KB_LEGACY_IDENTITY_ADMIN`；U10 `/internal/v1/identity/sync/*`；U11 旧入口跳 UID 门户；U12 KB 入口 key 命名；U13 D7 规划）；提交 kb-app c63f10a / rag e513f3b2b / agentui 0c6f6750 |
| v1.6 | 2027-01-01 | Phase 3–4 细化方案成文（`docs/phase3-4-implementation-plan-2027-01-01.md`：P3-a–d + U18–U22 共 14 WP，含接口/形态/开关/验收/工期/回滚/风险）+ 首批落地（§7.7：P3-a1 memory admin 缺口路由、P3-a2 MEM_ADMIN_KEY 接线、P3-a3 adminkb rag cancel、U18-a uid kb-app 应用契约） |
| v1.7 | 2027-01-01 | Phase 3 其余 12 WP 落地（adminsystem/chatchannel/connectors/langfuse/modelcenter + U22 + P3-c3 helm 派生 + P3-d2/d3 清理，§7.8）；环境变量收口：`RAG_GO_RULES` 与 `KB_RAG_API_BASE` 退役（kb-app 门面 `kbManagementPathRegex` + 既有 `KB_RAG_SHELL_URL` 导入）；报告 `REPORT-phase3-remaining-2027-01-01.md`、`REPORT-rag-env-consolidation-2027-01-01.md` |
| v1.8 | 2027-01-01 | 二轮环境变量收口：`KB_RAG_SHELL_URL`/`KB_INTERNAL_BASE` 退役（kb-app 出站 rag-go 走门面回环腿 `/kb/internal/rag/`，rag-go 地址仅在 `facade.ragGoUpstream`；`INTELLECT_RAG_URL` 保留）；新增 helm 断言 11 项 + 门面功能路由 10 项验证 |
| v1.9 | 2027-01-01 | Phase 3 其余批质量与安全评审（P0=0/P1=0/P2×5/P3×8）+ 整改全闭环（13 项）：新增 `internal/tenantrole` 租户 admin/owner 门控（五域写面 + connectors 可见性去 `X-Intellect-Role` 头）；门面两条正则直通 location 补 `_legacy_auth`（helm 断言 12）；rag 回环腿启动自检回落；边界校验/事务级联/锁/信封与日期校验/拆分；BFF forceServiceToken 补身份头；nginx 段边界 + `tests/nginx-routes.test.sh` 入库 CI。提交 kb-app `9b02d24` / agentui `3d8b2dc4` |
| v2.0 | 2027-01-01 | Phase 4 收口与加固全落地（U18-b/U19/U20/U21/U22 部署侧）：kb-app 管理面双通道（uid 断言 + `app/kb-app` 权限点；`KB_LEGACY_ADMIN_SESSION`/`KB_BREAK_GLASS_ADMIN`；审计 actor 统一）+ uid M2M 权限点端点 + BFF 断言注入 + 门户 kbApp TAB 门控；U19 sync-back deprecated；U20 门户 7 项 API-only 页面；U21 文档台账；U22 `internal/obs` metrics + reconcile 周期留痕 + Grafana/PrometheusRule 资产。详见 `docs/phase3-4-implementation-plan-2027-01-01.md` §13、`REPORT-phase4-2027-01-01.md` |
| v2.1 | 2027-01-01 | Phase 4 质量与安全评审（P0=0/P1=0/P2×2/P3×15）+ 整改：`ops-read` 封闭只读白名单、控制台 uid 权限点会话、uidperm 禁重定向/负缓存、obs 失败指标+告警、subject 参数、批量重试确认、补组件测试；详见 `REVIEW-phase4-2027-01-01.md` §5、细化方案 §14 |
| v2.2 | 2027-01-01 | Phase 4 评审第二轮整改（接受注记全部修复）：断言 jti 一次性校验（管理面 ReplayCache）、未认证写 stdout 日志、duration 指标升级标准 histogram（p95 面板/告警）、`internal/netutil` 去重、person-detail/project-detail 拆分（1780→1494 / 1054→895）；详见 `REVIEW-phase4-2027-01-01.md` §6、细化方案 §15 |
