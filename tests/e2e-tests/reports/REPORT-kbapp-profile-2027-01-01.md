# 九步交付报告：kbapp-profile（Phase 1 个人资料/偏好收口）

- 日期：2027-01-01
- 模块：`kbapp-profile`（kb-app 用户偏好域 + AgentUI BFF/前端接线）
- 范围：intellect-kb-app（`internal/profile`、`internal/dao` 迁移、`internal/server` 挂载、`internal/identity/resolve.go` 小修）+ agentui（BFF `/auth/me` 合并源/写路由、资料页、hook、i18n、测试）
- 依据：`docs/kb-app-management-consolidation-plan-2027-01-01.md` v1.2 §3.4/§7.5.1；`tests/e2e-tests/spec/kbapp-profile-spec.md`；`docs/kbapp-profile-manual.md`；`tests/e2e-tests/outline/kbapp-profile*.md`；`tests/e2e-tests/cases/kbapp-profile/TC-KBPROF.md`

## 1. 结论摘要（缺陷×修复×验收证据）

| 缺陷 | 级别 | 修复 | 验收证据 |
|---|---|---|---|
| F-KBP-01 企业偏好仍从 rag `user` 读取/BFF 二次合并 | P1 | kb-app 新表 `kb_user_preferences` + `internal/profile` `GET/PATCH /api/v1/users/me`；BFF `BFF_PROFILE_SOURCE=kbapp` 调 kb-app | kb-app `go test ./internal/profile ./internal/dao ./internal/server` 全绿；BFF `auth.test.ts` `kbapp-profile: BFF_PROFILE_SOURCE=kbapp ...` PASS；本地冒烟 `g6-get-before.json` |
| F-KBP-02 企业资料页用户名可编辑（假入口） | P1 | 前端企业模式隐藏用户名编辑 + 提示「用户名由统一身份认证管理」；kb-app PATCH 白名单拒绝身份字段 | 前端 `profile/__tests__` PASS（企业仅 1 个编辑按钮+提示）；kb-app `TestPatchProfileRejectsIdentityAndPasswordFields` PASS；冒烟 `g6-patch-identity-rejected.json` code=101 |
| F-KBP-03 BFF 无 profile 写路由/开关，保存走 rag 引擎 | P1 | BFF 新增 `PATCH /auth/me`（企业白名单→kbapp/rag 开关；社区透传 rag）；前端 `useUpdateProfile` 改走 BFF `/auth/me` | BFF 新增 9 例 PASS（企业 kbapp/rag、拒绝身份字段、错误码透传、社区透传）；前端 hook 单测 PASS |
| F-KBP-04 kb-app 缺偏好表/迁移/解析/校验/审计 | P1 | `dao.MigrateProfilePreferences`（MySQL/PG）+ `internal/profile` Store/Handler（解析链/白名单/IANA 时区/大小限制/审计/停用拒绝/未知降级 102） | `internal/profile` 15 例 PASS、`internal/dao` 迁移 2 例 PASS；本地 PG 表 `kb_user_preferences` 迁移成功（`\d` 实证） |
| F-KBP-05 合并源无开关/无 kb-app 降级验证 | P2 | `BFF_PROFILE_SOURCE/WRITE` 开关（默认 `rag` 回滚）；kb-app 3s 超时/失败降级 gateway 字段 + 单测 | BFF `kbapp-profile: 默认回退 rag`、`kb-app profile 失败降级` PASS |

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---:|---|---|
| G1 kb-app profile handler | 11 | 全 PASS | `go test ./internal/profile`（TestGetProfile*/TestPatchProfile*/TestProfile* 共 11 例） |
| G2 kb-app store/迁移 | 4+2 | 全 PASS | `go test ./internal/profile`（TestStore* 4 例）+ `go test ./internal/dao`（TestMigrateProfilePreferences* 2 例） |
| G3 BFF GET `/auth/me` 合并源 | 3（新增）+2（既有 rag 合并） | 全 PASS | `bff/src/routes/auth.test.ts`（kbapp 合并、kb-app 降级、默认 rag 回滚；既有 rag 合并 2 例保持） |
| G4 BFF PATCH `/auth/me` | 6 | 全 PASS | `bff/src/routes/auth.test.ts`（企业 kbapp/rag、拒绝身份字段、401/400、业务码透传、社区透传） |
| G5 AgentUI 资料页/hook | 6 | 全 PASS | `npx jest src/pages/user-setting/profile/__tests__`（14 个测试：只读用户名+提示、时区/密码弹窗标题、社区三入口、保存/回滚/时区归一化） |
| G6 本地 kb-platform 冒烟 | 3 | 全 PASS | 重启本地 kb-platform（新代码）后 curl：GET/PATCH/拒绝身份字段；测试行已清理（详见 `results/kbapp-profile/g6-smoke-summary.md`） |
| 全量回归 | — | PASS | kb-app `CGO_ENABLED=0 go test ./...` rc=0；agentui `npx jest --runInBand` 172 套件/1473 测试 PASS；BFF `npm test` 115 文件/1888 测试 PASS；`tsc --noEmit`（BFF/前端）+ `npm run type-check` + `eslint` 变更文件 + `npm run build`（1m1s）均 rc=0；kb-app `go vet`/`gofmt` 清洁（评审两轮后复跑） |

## 3. 交付物清单

### intellect-kb-app（branch `simon`，工作区未提交）
- `internal/dao/migrate_profile_preferences.sql`、`migrate_profile_preferences_postgres.sql`、`db.go`（`MigrateProfilePreferences` 嵌入+迁移锁）、`migrate_profile_preferences_test.go`
- `internal/profile/store.go`、`handler.go`、`store_test.go`、`handler_test.go`
- `internal/server/server.go`：迁移调用 + `memUserAuth` 作用域提升 + resolver 块挂载 profile 路由
- `internal/identity/resolve.go`：`mem_*` 原始拼写回退（team 源 identity_link 精确匹配；uid 源不受影响）

### agentui（branch `simon`，工作区未提交，含上一轮 profile 修复）
- `bff/src/routes/auth.ts`：`resolveProfileSource/resolveProfileWriteSource`、`fetchEnterpriseKbAppProfile`、`enterpriseIdentityHeaders`/`enterpriseRagProfileBase` 复用、`PATCH /auth/me`；`bff/src/routes/auth.test.ts` 新增 10 例
- `src/services/user-service.ts`（`profile` PATCH 方法）、`src/hooks/use-user-setting-request.tsx`（`useUpdateProfile`）、`src/pages/user-setting/profile/hooks/use-profile.ts`（保存改走新钩子）
- `src/pages/user-setting/profile/index.tsx`（企业模式用户名只读+提示、隐藏编辑弹窗）、`src/locales/{zh,en,zh-traditional}.ts`（`usernameSsoManaged`/`usernameEnterpriseManaged`）
- `src/pages/user-setting/profile/__tests__/{use-profile,index}.test.tsx` 更新
- 方案/手册/九步资产：`docs/kb-app-management-consolidation-plan-2027-01-01.md`（v1.2）、`docs/kbapp-profile-manual.md`、`tests/e2e-tests/{outline,cases,fixtures,spec,results,reports}/kbapp-profile*`

## 3.1 代码评审（步骤 7，质量+安全）

评审报告：[REVIEW-kbapp-profile-2027-01-01.md](../REVIEW-kbapp-profile-2027-01-01.md)。结论：通过（P0=0）。两轮整改已闭环：

**第一轮（P1×2 + P2×4）**
- SEC-KBP-01：BFF `PATCH /auth/me` 增加请求体流式上限 512KiB（413）+ 字段数上限 8 + 字段名回显截断；
- SEC-KBP-02：kb-app avatar 校验改白名单（仅 png/jpeg/webp/gif data URL、https URL），拒绝 `image/svg+xml` 与 `http://`；
- SEC-KBP-03 字段数/字段名边界（kb-app）；SEC-KBP-04 非 NotFound 错误日志；QA-KBP-01 BFF 双 fetch 合并复用；QA-KBP-02 `meResp.json()` 异常处理；QA-KBP-04 开关跟随/边界测试。

**第二轮（P2×5，按评审建议落地）**
- SEC-KBP-06：profile 更新写 adminaudit JSONL（`adminaudit.Writer.WriteProfileUpdate` + `server.go` 接线），本地冒烟已产出 `PATCH /api/v1/users/me code=0` 审计行；
- SEC-KBP-08：BFF PATCH kbapp 上游 401 → 日志 + 502「Profile service unavailable」（不再触发前端会话复验），新增回归例；
- QA-KBP-05：新增 `TestGetProfileResolveSubjectPath`（断言 sub→本地用户路径）；
- QA-KBP-06：`ProfileUpdatePayload` 类型收窄（hook 与 `use-profile.ts`）；
- QA-KBP-07：`useChangeLanguage` 改走 BFF `PATCH /auth/me`（统一偏好写入口），新增 `use-change-language.test.tsx` 2 例。

剩余登记（不阻塞）：CSRF 平台级统一、header 通道裸头姿态、`nickname_override` 只读列、头像 https 外链仅本人可见、`updated_at` 兼容、上线核对三处服务令牌同值（详见方案 §7.6.3 检查单）。

## 4. 受限注记（R6）

| # | 注记 |
|---|---|
| R6-KBPROF-01 | **生产部署未执行**：本轮未提交/未推远端、未走 kb-app 发版列车/agentui-release、未做生产 UI 实测。上线顺序：kb-app 新镜像（含迁移+profile API）→ 置 `BFF_PROFILE_SOURCE=kbapp`（可选 `BFF_PROFILE_WRITE=kbapp`）→ agentui 新镜像 → 验证；回滚=开关切回 `rag`。 |
| R6-KBPROF-02 | **浏览器产线 UI 实测未执行**：本地自动化不驱动生产 SSO 登录（既有环境事实：生产 IdP 挡自动化登录）；UI 证据以 jest/RTL 渲染断言 + 类型检查 + 构建 + 本地 kb-platform curl 冒烟为准；产线浏览器走查留上线窗口。 |
| R6-KBPROF-03 | **回填脚本未实现**：`kb_user_preferences` 从 rag `user` 偏好的幂等回填工具与核对报告列入 Phase 1 运营收尾（本批先交付表/API/开关，避免阻塞代码验收）；上线前需执行回填并核对未匹配清单。 |
| R6-KBPROF-04 | **语言菜单写路径**：已随评审第二轮统一——`useChangeLanguage` 改走 BFF `PATCH /auth/me`（`language` 在白名单；企业按开关、社区透传 rag）。仅剩登录成功后的一次性 `saveSetting({language})` 同步仍走 rag 兼容路径（非用户交互主链）。 |
| R6-KBPROF-05 | **上一轮 rag-go profile 修复**（`PATCH /users/me` 行定位/`requireSelf`）仍在 rag 工作区未提交；本批 kbapp 来源不依赖它，但 `BFF_PROFILE_SOURCE=rag` 回滚/社区路径仍依赖 rag 修复上线。 |
| R6-KBPROF-06 | 聊天/搜索等其他消费方读取 `userInfo.nickname/avatar` 沿用 `/auth/me` 响应形状，未逐一做组件级回归（jest 全量通过；字段形状保持兼容）。 |
| R6-KBPROF-07 | **Phase 1 上线检查单已写入方案 §7.6.3**：三处服务令牌同值核对（BFF_RAG_SERVICE_TOKEN = 门面 `_legacy_auth` 比对值 = kb-platform `KB_PLATFORM_HEADER_TRUST_TOKEN`）、部署顺序（kb-app 先上→读开关→agentui→写开关）、回填、审计 JSONL 验证、回滚演练。本轮未执行（见 R6-01）。 |

## 5. 遗留建议（不阻塞）

1. 按 R6-01 顺序完成两仓提交/发版与开关灰度；发版前先执行 R6-03 回填工具（可基于 `identity.Resolver` 逐行映射 rag `user` → 本地 id → upsert）。
2. 将语言菜单保存也切到 BFF `/auth/me`（kbapp 来源时写入 `kb_user_preferences`），统一偏好写入口。
3. Phase 2 前置（offboarding 级联、旧共享表读取迁移、uid 全量对账补洞）按方案 §7.5 放行门启动。

## 6. 九步闭环声明

步骤 1-4 产物已落盘（调研/手册/双向检视差异清单/大纲+用例+夹具）；步骤 5 缺陷编号化并出 spec（用户 2027-01-01 指令作为批准门通过）；步骤 6 全部必修项代码落地并自测；步骤 7 编译/vet/format/lint/类型检查/构建通过并部署到本地 kb-platform 冒烟；步骤 8 全量回归（kb-app `go test ./...`、agentui jest 全量、BFF vitest 全量、type-check）全绿；步骤 9 手册↔用例↔实测一致性与本报告/证据归档完成（生产部署与浏览器实测见 R6 注记，留待发版窗口）。
