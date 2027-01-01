# Spec：kbapp-profile（Phase 1 个人资料/偏好收口，2027-01-01）

> 九步交付步骤 5/6 之间的批准门。批准依据：用户 2027-01-01 指令「根据评审意见完善方案，调用九步交付技能开始实施」——视为批准门通过，批准后连续执行至完成。
> 方案依据：`docs/kbapp-management-consolidation-plan-2027-01-01.md` v1.2 §3.4 / §7.5.1。
> 范围：intellect-kb-app（新 profile 域）+ agentui（BFF 开关/写路由 + 资料页/hook）。

## 0. 缺陷清单（步骤 5 执行发现 / 调研取证）

| ID | 级别 | 缺陷 | 证据 | 修复 |
|---|---|---|---|---|
| F-KBP-01 | P1 | 企业版 profile 偏好（avatar/timezone/language/color_schema）仍从 rag-go `user` 表读取并在 BFF 二次合并；归属错位，依赖 rag 引擎与 `mem_*` 合成行 | `bff/src/routes/auth.ts:272`（`fetchEnterpriseRagProfile` 调 rag `/api/v1/users/me`）；kb-app 无 profile 表/路由 | kb-app 新增 `kb_user_preferences` + `internal/profile` `GET/PATCH /api/v1/users/me`；BFF `BFF_PROFILE_SOURCE=kbapp` 调 kb-app |
| F-KBP-02 | P1 | 企业/SSO 资料页仍展示用户名编辑按钮，改的是 rag 合成昵称而不是 uid 身份（假入口） | `src/pages/user-setting/profile/index.tsx` 用户名编辑按钮无条件渲染 | 企业模式隐藏编辑按钮 + 提示「用户名由统一身份认证管理」；kb-app PATCH 白名单拒绝身份字段 |
| F-KBP-03 | P1 | BFF 无企业 profile 写路由与来源开关；资料保存走通用 proxy 打 rag 引擎，无法灰度/回滚 | `src/pages/user-setting/profile/hooks/use-profile.ts` → `useSaveSetting` → `/proxy/v1/users/me`；BFF 无 `PATCH /auth/me` | 新增 BFF `PATCH /auth/me`（企业白名单→kbapp/rag 开关；社区透传 rag）；前端 `useUpdateProfile` 调用之 |
| F-KBP-04 | P1 | kb-app 缺偏好持久化表与迁移、解析/校验/审计逻辑；时区/头像无服务端校验 | 全仓无 `kb_user_preferences`/`users/me`；`src/constants/setting.ts` 仅前端校验 | `dao.MigrateProfilePreferences`（MySQL/PG）+ `internal/profile` Store/Handler（解析链/白名单/IANA 时区/大小限制/审计/停用拒绝） |
| F-KBP-05 | P2 | BFF 企业 `/auth/me` 合并源无开关、无 kb-app 降级测试；kb-app 不可用时的行为未验证 | `auth.ts` 硬编码 rag；测试仅覆盖 rag 合并 | `BFF_PROFILE_SOURCE/WRITE` 开关（默认 `rag` 回滚）；kb-app 3s 超时/失败降级网关字段 + 单测 |

## 1. 修复方案

### 1.1 kb-app（intellect-kb-app）

1. 迁移：`internal/dao/migrate_profile_preferences{,_postgres}.sql` + `dao.MigrateProfilePreferences`（启动 `server.New` 时执行，幂等 `CREATE TABLE IF NOT EXISTS kb_user_preferences(user_id PK, avatar, timezone, language, color_schema, nickname_override, updated_at, updated_by)`）。
2. `internal/profile`：
   - `Store`：`Get`（无行 nil）、`Upsert`（UPDATE→INSERT→冲突重试 UPDATE；支持部分字段更新与清空）。
   - `Handler`：`GET/PATCH /api/v1/users/me`，挂 `userauth.RequireUser`；身份解析顺序：本地 id 直查 `identity.Store.GetUser` → `identity.Resolver.Resolve(raw)`（`mem_*`→team alias→`identity_link`→local；含 overrides）→ 去 `mem_` 直查兜底；`GET` 未解析回 `{code:102}`（BFF 降级）；`PATCH` 未解析 fail-closed 102、停用用户 403。
   - `GET` 返回：`id/member_id/display_name/nickname/email/avatar/timezone/language/color_schema/identity_source/password_editable/preferences(+updated_at)`；`password_editable = (source == local)`。
   - `PATCH`：仅接受 `avatar/timezone/language/color_schema`；拒绝任何身份/密码字段（101）；时区归一化（兼容 `UTC+8\tAsia/Shanghai`/`GMT+08:00 ...`/IANA）并用 `time.LoadLocation` 校验；avatar 允许空、`data:image/...;base64,`（≤256KiB）或 `http(s)://`（≤2048）；language/color_schema 长度/字符集校验；空对象/非字符串/超限 body 拒绝；更新写结构化审计日志（`updated_by`=self + log.Printf）。
3. `server.go`：提升 `memUserAuth` 到外层作用域；`identityStore != nil` 块内（resolver 构造后）挂载 profile 路由（`db` 为 `KB_PLATFORM_DB_DSN` 平台连接，迁移同连接）。
4. 单测：`internal/profile/handler_test.go` + `store_test.go`（sqlite 内存库 + fake identity/resolver；覆盖 TC-KBPROF-G1/G2）。

### 1.2 agentui BFF（`bff/src/routes/auth.ts`）

1. 导出/读取开关：`BFF_PROFILE_SOURCE`（默认 `rag`；`kbapp` 启用新来源）；`BFF_PROFILE_WRITE`（未设时跟随 `BFF_PROFILE_SOURCE`）。
2. 新增 `fetchEnterpriseKbAppProfile(c, tenantId, memberId, role)`：`${getKbPlatformBaseUrl()}/api/v1/users/me` + `X-Intellect-User/Tenant/Role` + `X-Intellect-Service-Token=getKbPlatformServiceToken()`（BFF_RAG_SERVICE_TOKEN）；3s 超时；失败/非 0 返回 null（降级）。
3. `GET /auth/me` 企业分支按开关选择 kbapp/rag 合并源；行为/响应形状保持兼容（`nickname/avatar/timezone/language/color_schema` 等）。
4. 新增 `PATCH /auth/me`：
   - 社区模式：`Authorization` 头存在则透传 rag `/api/v1/users/me`（PATCH，JSON 体原样）；缺头 401；透传上游状态与 body。
   - 企业模式：`session` 必须存在（否则 401）；校验 body 为对象（非法/空 400）；白名单仅 `avatar/timezone/language/color_schema`，其他字段（含 `nickname/display_name/email/password/new_password/role`）→ 400 `fail`；经 gateway `/api/members/me` 校验会话并取 `id/role`（失败 401/502 同 GET 口径）；按 `BFF_PROFILE_WRITE` 调 kbapp（`KB_PLATFORM_URL` + 身份头 + 服务令牌）或 rag（`resolveRagBaseUrl` + rag backend endpoint + 身份头 + 服务令牌）；上游返回 code 0 则返回 `ok(...)`/透传，非 0 透传业务码，HTTP 非 2xx/网络错误 → 502。
5. 测试：`bff/src/routes/auth.test.ts` 新增 G3/G4 用例；env 清理（BFF_PROFILE_SOURCE/WRITE、KB_PLATFORM_URL、BFF_RAG_SERVICE_TOKEN）。

### 1.3 agentui 前端

1. `src/pages/user-setting/profile/index.tsx`：企业模式用户名行不渲染编辑按钮，显示 `<span>` 提示 `t('usernameSsoManaged')` 或 `t('usernameEnterpriseManaged')`；社区模式保持编辑。
2. `src/services/user-service.ts` + `src/hooks/use-user-setting-request.tsx`：新增 `updateProfile`（PATCH `/api/bff/auth/me`）与 `useUpdateProfile`（成功后 `message.success` + invalidate `['userInfo']`）。
3. `src/pages/user-setting/profile/hooks/use-profile.ts`：`persist` 改用 `useUpdateProfile`（相同 code===0 成功语义/失败回滚）。
4. i18n：`zh/en/zh-traditional` 新增 `usernameSsoManaged`、`usernameEnterpriseManaged`。
5. 测试：更新 `profile/__tests__/index.test.tsx`（企业只读/提示/按钮数）与 `use-profile.test.tsx`（mock `useUpdateProfile`）。

### 1.4 回填与部署（运营项，本轮记录）

- 回填脚本：读取 rag `user` 偏好 → 解析本地 id → upsert `kb_user_preferences`（幂等、未匹配清单）。本轮代码先落 API/表；回填工具与生产灰度翻转列 Phase 1 运营收尾（R6 注记），不阻塞 Phase 1 代码验收。
- 部署顺序：kb-app 新镜像先上（含 profile API + 迁移）→ 置 `BFF_PROFILE_SOURCE=kbapp`（及可选 `BFF_PROFILE_WRITE=kbapp`）→ agentui 新镜像上线 → 验证 → 回填 → 观察；回滚=切回 `rag` 开关。

## 2. 验证计划

- kb-app：`CGO_ENABLED=0 go test ./internal/profile ./internal/dao ./internal/server`（新增 profile 单测；全量 httpapi 不适用本仓）。
- agentui BFF：`cd bff && npx vitest run src/routes/auth.test.ts` + `npm test` + `tsc --noEmit`。
- agentui 前端：`npx jest src/pages/user-setting/profile/__tests__ --runInBand` + `npm run type-check`。
- 本地冒烟：重启本地 kb-platform（`go run ./cmd/kb-platform` 或重新编译）后 curl 验证新路由（e2e 测试身份，清理测试行）。
- R6 注记（预登记）：产线浏览器实测受 SSO 登录限制；生产部署/开关翻转/回填不在本轮直接执行，随发版列车与运维窗口。

## 3. 报告与归档

- 报告：`tests/e2e-tests/reports/REPORT-kbapp-profile-2027-01-01.md`
- 结果/证据：`tests/e2e-tests/results/kbapp-profile/`
- 手册：`docs/kbapp-profile-manual.md`；方案：`docs/kb-app-management-consolidation-plan-2027-01-01.md`
