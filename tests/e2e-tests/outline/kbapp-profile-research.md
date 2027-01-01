# 调研笔记（kbapp-profile / Phase 1，2027-01-01）

> 九步交付步骤 1。范围：将用户资料偏好（avatar/timezone/language/color_schema）从 rag-go `user` 表/BFF 二次合并迁入 kb-app 自有 profile 域；BFF 开关化合并源并新增 profile 写路由；AgentUI 资料页企业模式用户名改只读。
> 依据方案：`docs/kb-app-management-consolidation-plan-2027-01-01.md` §3.4 / §7.5.1。

## 1. 前端组件树（资料页）

- 路由：`src/routes.tsx` → `Routes.UserSetting/profile` → `src/pages/user-setting/profile/index.tsx`。
- 页面结构：用户名行（展示框+编辑按钮）→ 头像（`AvatarUpload`）→ 时区（展示框+编辑按钮）→ 邮箱 → 密码（企业模式提示 / 社区模式编辑）。
- 弹窗：编辑用户名（`userName`）、编辑时区（`SelectWithSearch`）、编辑密码（`currPasswd/newPasswd/confirmPasswd`）。
- 钩子：`src/pages/user-setting/profile/hooks/use-profile.ts`：`useFetchUserInfo()` 取 `/api/bff/auth/me`；保存走 `useSaveSetting` → `userService.setting` → `PATCH /api/bff/proxy/v1/users/me`（rag-go）。
- 时区：`src/constants/setting.ts` `TimezoneList`（`id`=IANA，`name`=展示串）；`normalizeTimezoneId` 归一化为 IANA id。
- 企业模式判定：`useAuthMode()`（`authMode === 'intellect-enterprise'`），资料页已用于密码区提示。

## 2. 后端路由与管线（现状）

### 2.1 agentui BFF（`bff/src/routes/auth.ts`）

- `GET /auth/me`（公开路径 + `authSessionMiddleware`，`bff/src/index.ts:395`）：
  - 社区模式：透传 rag `/api/v1/users/me`（Authorization 头）。
  - 企业模式：gateway `/api/members/me` 取 `{id,display_name,role,email}`；再调 `fetchEnterpriseRagProfile()`（`auth.ts:272`）用 identity 头 + `BFF_RAG_SERVICE_TOKEN` 调 rag `${endpoint}/api/v1/users/me` 合并 `nickname/avatar/timezone/language/color_schema`；失败降级网关字段。
  - 开关：无（硬编码 rag 来源）。
- 写路径：无 BFF 原生 profile 写路由；前端 `useSaveSetting` 走 `bff/src/routes/proxy.ts` 透传 `/proxy/v1/users/me` → `RAG_GO_RULES` → 门面 → rag-go。
- `bff/src/routes/platform.ts` / `admin-users.ts` 展示了 `KB_PLATFORM_URL`（生产=`.../intellect-kb/kb/admin`）+ `X-Intellect-Service-Token=BFF_RAG_SERVICE_TOKEN` 调 kb-platform 的既有方式（`bff/src/utils/kb-platform-base-url.ts`）。

### 2.2 kb-app（`intellect-kb-app`）

- 无 `/api/v1/users/me` 路由、无 profile/preferences 表或包（全仓 grep 零命中）。
- 身份解析设施已就位：
  - `internal/identity/resolve.go` `Resolver.Resolve(externalID)`：`mem_*`→去前缀→identity_link(source uid)→`pullMember`→`TeamAliasLookup`（team 成员 id→person_no→identity_link→local id）→`LocalUserIDByID` 兜底（裸 id→identity_user.id）。
  - `internal/userauth/middleware.go`：`RequireUser` 双通道（断言通道 `UserID`=本地 id；header 通道 `UserID`=原始 `X-Intellect-User` 如 `mem_<hex>`；token 通道=legacy user id）；`HeaderTrustToken` 伴签校验；返回值 getter `UserID/TenantID/Channel`。
  - `internal/server/server.go`：`identityStore`（`*identity.Store`，含 `GetUser(ctx,id)` `identity_user_effective`）、`resolver` 在 line 635 构造并设置 `TeamAliasLookup`；`memUserAuth` 在 line 481 的块内构造（需提升作用域以复用）。
  - `internal/dao/db.go`：嵌入 SQL + `splitStatements` + `withMigrationLock` 的迁移范式（`MigrateSystemSettings`/`MigrateSharedUser`）；测试用 `modernc.org/sqlite`（`internal/memory/handler_test.go`、`internal/tenantapi/handler_test.go`）。
  - 业务信封：`{code:0,message:"success",data:...}`，错误 `code:101/102/...` HTTP 200（`tenantapi/handler.go:280-295`）；鉴权失败 HTTP 401（userauth 中间件）。

## 3. 数据路径与真实运行库

- 生产 kb-platform：`KB_PLATFORM_DB_DSN=postgres://...@intellect-rag-postgres.../intellect_rag`（PID environ 实测），`identity_*` 表与 rag `user` 表同在 `public` schema；`KB_IDENTITY_MODE=uid`；`KB_PLATFORM_URL` 对 BFF 指向门面 `/kb/admin` 腿。
- 生产成员 id：gateway `members.id = mem_<16hex>`；kb-app `identity_user` 含 `source=uid`（32hex）与 `source=local`（如 `a4e3d7e16e2ad0cb`）；`identity_link(source=uid, entity=member, external_id=person_no/local_id)`。`TeamAliasLookup` 负责 `mem_*`→person_no→local uid 用户映射。
- 本地开发环境（2027-01-01 实测进程）：kb-platform `127.0.0.1:9381`（`go run ./cmd/kb-platform`，`KB_IDENTITY_MODE=team`，PG `intellect_rag`）、BFF `127.0.0.1:9390`、vite `[::1]:9391`、rag-go `127.0.0.1:9382`、mem `9383`、dsl `8099`。本地可重启 kb-platform 验证新路由。
- 生产发布：kb-app 走 multi-arch 列车（`kb-app-release`）出 combined 镜像；agentui 走 `agentui-release`；本轮不直接操作生产，部署/开关翻转列入 R6。

## 4. 关键缺口/缺陷候选（进入 spec）

- F-KBP-01：企业 profile 偏好字段仍从 rag `user` 表读取（BFF 二次合并），与 uid=身份权威、kb-app=平台归属目标不符，且依赖 `mem_*` 行/合成昵称。
- F-KBP-02：企业资料页保留用户名编辑入口（改的是 rag 合成昵称而非 uid 身份），形成“可编辑但非权威”假入口。
- F-KBP-03：BFF 无企业 profile 写路由/来源开关，profile 写入仍经通用 proxy 打 rag 引擎。
- F-KBP-04：kb-app 缺 `kb_user_preferences` 表、profile API 与回填/幂等写入；无偏好隔离存储。
- F-KBP-05：缺少 `BFF_PROFILE_SOURCE/WRITE` 灰度开关与降级/回滚路径验证。

## 5. 环境基线

- agentui 工作区已有上一轮 profile 修复未提交（`bff/src/routes/auth.ts` 等 9 文件 + 新测试）；本轮在其之上继续。
- kb-app 工作树干净（branch `simon`，HEAD `408a245`，另有 2 个无关 untracked results）；本轮新增改动。
- 测试命令：kb-app `CGO_ENABLED=0 go test ./internal/profile ./internal/dao`；agentui BFF `cd bff && npx vitest run`；前端 `npx jest ...` / `npm run type-check`。
