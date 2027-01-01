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

## 7. 生产上线执行记录（A1–A8，2027-01-01 补齐）

| 步骤 | 结论 | 证据 |
|---|---|---|
| A1 提交推送 | 完成 | agentui `08a1ccfd`→`0840f107`→`ddd87c56`→`328181a2`→`6fa4391d`（main=simon）；kb-app `462e3b3`→`012c853`→`a23ae3b`（origin/main；origin/simon 保留并行会话 `c5ee23d` 未覆盖） |
| A2 kb-app 发版 | 完成 | 四仓 tag v0.42.47 → 列车 #203 SUCCESS → bump `ee1dd65`/`074be6d` → argocd sync：combined 0.42.47 / rag-go v0.42.47-arm64 / mem v0.42.47-arm64 Running；`GET/PATCH /api/v1/users/me` 注册日志 + `kb_user_preferences` 表 9 列已建 |
| A3 agentui 发版 | 完成 | tag v0.8.26 → agentui-release #1 SUCCESS → kustomization 0.8.26 → argocd sync：agentui:0.8.26 Running |
| A5 令牌核对 | 同值 | 四处 sha256 前 16 位均 `07e35bc3808ff89f` |
| A6 回填 | 完成（含映射修正） | 首跑错配 `mem_a4e3…`→停用 local 行；修脚本（`a23ae3b`：team 别名/identity_link 优先、去前缀 local 兜底最后）并清错行重跑：终态 2 行 `f818a3a8…`(Simon Gu) / `02a06f3e…`(何中凯)，language=zh-Hans、updated_by=backfill；UNMATCHED 2 行（`mem_2195dd817a4832fa` Resolver identity_not_found→code102；`2b0cdab…` admin local 非 uid）留人工核对 |
| A4 开关灰度 | 完成 | 读 `BFF_PROFILE_SOURCE=kbapp`（`328181a2`）→ 验证 → 写 `BFF_PROFILE_WRITE=kbapp`（`6fa4391d`）→ sync；pod env 两键 kbapp，rollout 成功，BFF 无 profile 错误，站点 200 |
| A7 生产实测 | API 级通过 | `X-Intellect-User: mem_a4e3d7e16e2ad0cb` + 服务令牌直连门面：GET code0（f818a3a8…，language=zh-Hans，password_editable=false）；PATCH nickname→code101 拒绝；PATCH timezone=Asia/Shanghai→回读一致→还原 ""（终态 null）；GET mem_495c…→02a06f3e 何中凯 zh-Hans；GET mem_2195…→code102。浏览器 UI 走查仍受生产 SSO 挡自动化（R6-KBPROF-02） |
| A8 审计核查 | 通过 | `/tmp/intellect-kb-app/admin-audit.log` 3 条 JSONL：`request_id=a7-kbprof-verify-1`、`actor=f818a3a8…`、`method=PATCH`、`path=/api/v1/users/me`、`status=200`、`code=0` |

回滚：`BFF_PROFILE_SOURCE`/`BFF_PROFILE_WRITE` 改 `rag`（或删键）并 argocd sync agentui。R6 状态更新：R6-KBPROF-01（生产部署）→ 已执行；R6-KBPROF-03（回填脚本）→ 已实现并执行（`scripts/backfill-profile-preferences.sql`）；R6-KBPROF-07（上线检查单）→ 已执行；R6-KBPROF-05（rag 修复）→ 已由并行会话合入 rag main `febb8790b` 随 v0.42.47 上线。

## 8. 收尾批执行记录（U1–U5 + 一至六，2027-01-01）

| 项 | 结论 | 证据 / 提交 |
|---|---|---|
| U1 UNMATCHED 核对 | ✅ | `mem_2195dd817a4832fa` → 郑策 `2df558a1…`（unified_id=1390901，team 别名桥回落 `ResolveUserID` 三键，kb-app `7c23155` + 单测）；回填脚本加 unified_id 分支重跑 → 3 行偏好（+2df558a1）；`2b0cdab…`=rag legacy superuser 登记不回填 |
| U2 分支收敛 | ✅ | kb-app `main=simon=7c23155`（merge `9e8f7f1` + U1 fix，fast-forward 双推） |
| U3 回滚演练 | ✅ | `rag` 开关（`b4da67b7`）→ sync/env/rollout/rag leg 200 → 翻回 `kbapp`（`75820a97`）→ sync/验证 |
| U4 浏览器走查 | ✅（用户登录后完成） | 生产 `/setting/profile`（Simon Gu）9 项走查全通过：用户名只读+提示、框宽对齐、时区弹窗「编辑时区」、Tokyo 保存→DB Asia/Tokyo、头像夹具直传→裁剪→顶栏/侧栏同步→DB data URL 2142 字符、密码 SSO 提示、语言切 English（本地化正确）→DB en、时区/语言/头像还原+刷新持久、审计 JSONL +6 条 PATCH。证据 `tests/e2e-tests/results/kbapp-profile/u4-prod/`（README+01..08.png） |
| U5 登录语言同步 | ✅ | `use-login-request.ts` → `useUpdateProfile(true)` `PATCH /api/bff/auth/me`；`tsc` 0；相关 jest 16 例通过；commit `a288be96` |
| 二 D1–D10 | ✅ | 方案 §6.3 决策记录 + `docs/ADR-D5-model-source-2027-01-01.md` |
| 六 SEC-KBP-05 | ✅ | `PATCH /auth/me` Origin/Referer 允许来源校验（跨站 403）；auth.test 89 例全绿；commit `42ae24b6` |
| 六 其余 | 登记关闭 | SEC-KBP-07/09/10、QA-KBP-08（见方案 §7.6.5） |

状态台账（Phase 2 勘察结论 + 下一批清单 + 待发版）见方案 `docs/kb-app-management-consolidation-plan-2027-01-01.md` §7.6.5。
