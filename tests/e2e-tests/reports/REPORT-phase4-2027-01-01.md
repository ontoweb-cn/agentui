# 九步交付报告：Phase 4 收口与加固（U18-b / U19 / U20 / U21 / U22 部署侧，2027-01-01）

模块：`kbapp-phase4`　依据：用户指令「调用九步交付技能实施：二、Phase 4（未开工 4 项 + 1 部署侧）」；
`docs/phase3-4-implementation-plan-2027-01-01.md` §3 Phase 4；`docs/kb-app-management-consolidation-plan-2027-01-01.md` §7.8（D7 规划）。
手册：`docs/kbapp-phase4-manual.md`；调研：`tests/e2e-tests/outline/kbapp-phase4-recon.md`；
用例：`tests/e2e-tests/cases/kbapp-phase4/TC-PHASE4.md`；规格：`tests/e2e-tests/spec/kbapp-phase4-spec.md`。

## 1. 结论摘要（缺口 → 实现 → 验收证据）

| WP | 原缺口 | 实现 | 验收证据 |
|---|---|---|---|
| **U18-b** 运维管理身份接 UID 应用权限（D7） | kb-app 管理面只有 legacy 超管会话（`RequireLegacyAdminSession`/`RequireAdminSession`）；uid 断言不带权限点；BFF 管理代理不带 `X-UID-Assertion`；门户无 kb-app 应用权限点门控；`/admin/v1` 审计 tee 在认证前（actor 恒空） | kb-app：`internal/admin/dual.go` 双通道中间件（legacy ∨ uid 断言 + 权限点：`platform-admin` 全量 / `ops-read` 只读；`KB_LEGACY_ADMIN_SESSION` 开关）；`internal/userauth.AuthenticateUIDAssertion` 导出；`internal/uidperm` M2M 权限查询客户端（token/权限缓存、401 重试）；`admin_dual_wiring.go` 装配与 `EnsureDefaultAdmin`/登录门；`/admin/v1` 审计顺序修正 + uid 通道 actor=identity_user.email。uid：`GET /api/sync/app-permissions`（M2M `sync:read`，aud=调用应用；`AppPermissionsForSubject` 复用 loadPrincipal 平台档判定）。agentui：`admin-users.ts` 附带 `X-UID-Assertion`（IdP 会话存在时）；`kb-app-access.ts` + `kb-app-ops.tsx` + 运行维护 `kbApp` TAB（anyOf 门控） | kb-app `internal/admin` 4 个 Test 函数（9 例 assert 场景）+ `internal/uidperm` 3 例 + `internal/config` 开关测试；uid `internal/app` + `internal/api` 新增 2 例全绿；BFF vitest 1863（+2）；portal jest 243（18 套件）；type-check rc=0 |
| **U19** 退役 local sync-back 路径 | `KB_IDENTITY_UID_SYNC_BACK` 未标 deprecated；无 `KB_BREAK_GLASS_ADMIN`；ops checklist 陈旧文案；无 local→uid 迁移说明 | config 注释标记 deprecated；启动日志 `WARNING KB_IDENTITY_UID_SYNC_BACK=true is deprecated (U19)`；`BreakGlassAdminDisabled`（`KB_BREAK_GLASS_ADMIN`，默认启用）：false → 跳过 `EnsureDefaultAdmin` + 拒绝 `POST /api/v1/admin/login`（401）；`KB_LEGACY_ADMIN_SESSION` 与之一并组成 legacy 通道开关；docs `tenant-identity-ops-checklist` §1 订正 + §9 迁移步骤；`env-vars-inventory` 新增三键 | config `TestLoadAdminDualAndBreakGlassSwitches`；`internal/server` 全量（含 `TestAdminSessionRoutesRemainMounted` 501 语义保持）；文档检视 |
| **U20** UID 门户 API-only 页面补齐 | 7 项操作仅 API：人员状态、claim-idp、external-identity、项目关闭、项目负责人转移、黑名单、outbox 批量重试 | `services/uid/shared/{contract,resources}.ts` 新增 8 类型 + 10 方法（`setPersonStatus`/`claimPersonIDP`/`externalIdentities`/`bindExternalIdentity`/`unbindExternalIdentity`/`closeProject`/`transferProjectOwner`/`addProjectBlacklist`/`removeProjectBlacklist`/`retryOutboxBatch`）；`person-detail.tsx`：状态/claim-idp 按钮 + 外部身份面板 + 3 弹窗；`project-detail.tsx`：关闭/转移负责人/加入·移出黑名单 + 4 弹窗；`jobs.tsx`：人工队列「批量重试全部」按钮 + 结果提示（role:admin+校级显示）；i18n zh/en 全量词条 | `person-detail-u20.test.tsx` 6 例 + 既有 `person-detail-reset` 6 例全绿；portal jest 18 套件 243 例；type-check rc=0（含 locale 检查） |
| **U21** 文档与台账 | cutover manual 仍 v1；rag ledger 无 Phase 3/4 注记；AgentUI 路由表停在旧 Admin 树、文档索引缺 Phase 3–4 | `kb-app docs/kbplatform-cutover-manual-2026-12-11.md` 重写 v2（nginx 静态分流/BFF 单上游/门面 5 类 location 归属表/`/api/v1/users` 归属订正/门面与 kb-platform 拓扑/运维口令含 metrics）；`intellect-rag docs/e5-route-equivalence-ledger-2026-12-03.md` 顶部指针注记（冻结快照，现行权威=v2 manual）；`agentui docs/frontend-architecture.md` 新增 §5.5 UID 门户路由（三分组 TAB 表含 kbApp anyOf / U20 入口 / 重定向清单）+ §20 索引 7 行 | 文档检视 |
| **U22 部署侧** 观测与告警 | 无 Prometheus 指标端点；无 Grafana/告警资产；reconcile 无留痕/无周期报告 | kb-app `internal/obs`：`GET /internal/v1/metrics`（服务令牌门：501/401/200 text）；HTTP 计数+时长按 surface（admin/api/internal/other）；`kb_offboard_queue_items{status}` 抓取时查库；`kb_reconcile_live/missing/orphans{object}` gauges。`KB_RECONCILE_REPORT_INTERVAL` 周期只读报告（默认 0=关）+ `ReconcileSummary` 日志（手动/周期均记）；`deploy/observability/kb-app-ops/{prometheus-rules.yaml(5 告警), grafana-dashboard.json(9 面板), README.md}` | `internal/obs` 3 例（渲染/鉴权/抓取）；`internal/identity` 套件；dashboard JSON `python3 -m json.tool` 校验；go-gate rc=0 |

## 2. 用例执行结果

| 组 | 套件 | 结果 | 说明 |
|---|---|---|---|
| G1 U18-b | kb-app `internal/admin`（dual 4 个 Test 函数）、`internal/userauth`、`internal/uidperm`（3 例）、`internal/config`、`internal/server` 全量 | 全绿 | TC-P4-01..14 |
| G1 U18-b | uid `go test ./internal/app ./internal/api` | 全绿（app 6.113s / api 2.313s） | TC-P4-09/10 |
| G1 U18-b | BFF vitest 全量 | **115 files / 1863 tests PASS**（rc=0） | TC-P4-12（+2 新增） |
| G1 U18-b | agentui portal jest（portal/locales/features uid） | **18 suites / 243 tests PASS**（rc=0） | TC-P4-13/19..21/24 |
| G2 U19 | `internal/config` `TestLoadAdminDualAndBreakGlassSwitches` | PASS | TC-P4-15..18 |
| G3 U20 | `person-detail-u20.test.tsx`（6 例）+ 既有 portal 套件 | 全绿 | TC-P4-19..25 |
| G4 U21 | 文档检视（3 份） | PASS | TC-P4-26..28 |
| G5 U22 | `internal/obs`（3 例）+ `internal/identity` + JSON 校验 | 全绿 | TC-P4-29..32 |
| 门禁 | kb-app `scripts/go-gate.sh` | **rc=0 全绿**：gofmt / go mod tidy / build / vet / `go test ./...` / admin-v2+platform-v2 契约对拍 / 分层与结构（无新增违规、大文件未增长、server.go 1424 行）/ 存量计数 os_getenv 117/79（≤118/80）/ golangci-lint **0 issues** / race 9 包 | 见 §3 |
| 门禁 | agentui `npm run type-check` | rc=0（首跑发现 `canManageExternal` 在 `load` 后声明 → 前置修正后复跑 rc=0） | — |
| 门禁 | agentui BFF vitest 全量 / portal jest | 1863 PASS / 243 PASS | — |

## 3. 交付物清单

### intellect-uid（`/Users/simon/workspace/intellect-uid`，main）
- 新增：`internal/app/appperm_lookup.go`、`internal/app/appperm_lookup_test.go`、`internal/api/server_app_permissions.go`、`internal/api/server_app_permissions_test.go`
- 修改：`internal/api/server_sync_write.go`（注册 `GET /api/sync/app-permissions`，`requireM2M(scopeSyncRead)`）

### intellect-kb-app（`/tmp/kbapp-profile-wt`，branch profile-merge）
- 新增：`internal/admin/dual.go`、`internal/admin/dual_test.go`、`internal/uidperm/{client.go,client_test.go}`、`internal/server/admin_dual_wiring.go`、`internal/server/obs_wiring.go`、`internal/obs/{metrics.go,metrics_test.go}`、`internal/identity/reconcile_metrics.go`、`deploy/observability/kb-app-ops/{prometheus-rules.yaml,grafana-dashboard.json,README.md}`
- 修改：`internal/admin/middleware.go`（`RequireLegacyAdminSession` 复用 `authenticateLegacyAdmin`）、`internal/userauth/middleware.go`（导出 `AuthenticateUIDAssertion`/`UIDAssertionIdentity`）、`internal/config/config.go` + `config_test.go`（`LegacyAdminSessionDisabled`/`BreakGlassAdminDisabled`/`ReconcileReportInterval`）、`internal/server/server.go`（双通道装配、`/admin/v1` 审计顺序、bootstrap 门、metrics 路由、周期 reconcile、sync-back deprecated 告警）、`internal/identity/reconcile.go`（摘要日志）、`docs/env-vars-inventory-2026-12-27.md`、`docs/tenant-identity-ops-checklist-2026-12-01.md`、`docs/kbplatform-cutover-manual-2026-12-11.md`（v2）

### agentui（`/Users/simon/workspace/agentui`，branch simon）
- 新增：`src/pages/portal/kb-app-access.ts`、`src/pages/portal/kb-app-ops.tsx`、`src/pages/portal/__tests__/kb-app-access.test.ts`、`src/pages/portal/__tests__/person-detail-u20.test.tsx`、`docs/kbapp-phase4-manual.md`、`tests/e2e-tests/{outline/kbapp-phase4-recon.md,cases/kbapp-phase4/TC-PHASE4.md,spec/kbapp-phase4-spec.md,reports/REPORT-phase4-2027-01-01.md}`
- 修改：`bff/src/routes/admin-users.ts` + `admin-users.test.ts`（`X-UID-Assertion` 注入）、`src/pages/portal/nav-groups.ts`（`GroupTab.anyOf` + `kbApp` TAB）、`operations.tsx`、`person-detail.tsx`（+414 行）、`project-detail.tsx`（+358 行）、`jobs.tsx`、`src/services/uid/shared/{contract.ts,resources.ts}`、`src/pages/portal/locales/{zh,en}.ts`、`src/locales/{zh,en}.ts`、`src/pages/portal/__tests__/group-page.test.tsx`、`docs/frontend-architecture.md`（§5.5 + §20）

### intellect-rag（`/Users/simon/workspace/intellect-rag`，main）
- 修改：`docs/e5-route-equivalence-ledger-2026-12-03.md`（顶部 Phase 3/4 归属指针注记；无代码改动）

### 提交位

- kb-app：`0a68ccb`（Phase 4 功能提交）+ 合并 `b57ca86`（合入并行 model-gateway C 组 `c62828e`；合并后 go-gate 复跑 rc=0）→ main=simon
- uid：`1b30614`（M2M 权限点端点）+ 合并 `2495492`（合入并行 project-purge `0a8b749`；app/api 测试复跑全绿）→ main
- agentui：`ef479459` → main=simon
- rag：`83651a401`（docs 指针注记）→ main

## 4. 受限注记（R6）

| # | 注记 |
|---|---|
| R6-P4-01 | **未发版/未切流**：kb-app / uid / agentui 改动未发版；新行为随下一列车生效。 |
| R6-P4-02 | **U18-b 生产前置**：uid 应用管理须有 kb-app 应用的 active 平台档目录行（`platform-admin`/`ops-read`）并挂到角色/IdP Role 壳（`kb-app-platform-admin`/`kb-app-ops-read`）；kb-app 依赖 uid M2M 凭据（`KB_IDENTITY_UID_CLIENT_ID/SECRET`）与 uid 新端点 `/api/sync/app-permissions`（随 uid 发版）；BFF 注入依赖 IdP 直通交换链（`resolveUidAssertion` 返回 null 时不注入、回退 legacy 会话）；`KB_LEGACY_ADMIN_SESSION`/`KB_BREAK_GLASS_ADMIN` 默认 true，切 false 前须先验证 uid 通道。 |
| R6-P4-03 | 审计 actor：uid 通道=identity_user.email（缺失回退本地用户 id）；legacy 通道=email 原样；`/admin/v1` 审计 tee 已调到认证之后。 |
| R6-P4-04 | U20 遗留 API-only（本批不做）：黑名单无列表查询接口（UI 仅按人员选择增/删）；人员状态无恢复 active API；`PUT /api/projects/{id}`、`GET /api/memberships`、`POST /api/invitations/accept`、`GET /api/attributes/{uid}`、`POST/GET /api/students`、`GET /api/units/{id}/leader`、`POST /api/units/{id}/members` 等。 |
| R6-P4-05 | 门户 `/admin/*` 旧控制台保留 legacy 登录（break-glass），未改 uid 登录态；门户侧入口=`kbApp` TAB（权限点门控），管理面 API 双通道已就绪。 |
| R6-P4-06 | U19：`KB_IDENTITY_UID_SYNC_BACK` 显式 true 仍可运行（有 deprecated 告警），计划下版本移除；local 独立部署形态保留；local→uid `identity mode migrate --to uid --apply` 未在真实库演练。 |
| R6-P4-07 | U22：指标为进程内、无持久化；`kb_reconcile_*` 仅在有 reconcile 报告后出现（需配 `KB_RECONCILE_REPORT_INTERVAL` 或手动 reconcile）；Prometheus 抓取配置/Grafana 面板/PrometheusRule 为模板（未入 ArgoCD、未 apply）；告警阈值（5xx 5% / 均值 1s / pending 20 / dead-letter>0）为建议值。 |
| R6-P4-08 | 测试边界：U20 项目关闭/转移负责人/黑名单与 outbox 批量重试无组件级 jest（type-check + 服务层路径检视）；无浏览器走查；未触生产。 |
| R6-P4-09 | rag 仓仅 docs 注记，无代码改动。 |

## 5. 遗留建议（不阻塞）

1. 发版窗口：四仓（kb-app/uid/dsl/mem）同 tag 列车 + agentui 发版；发版后在 uid 应用管理登记 kb-app 应用权限目录行并授予 IdP Role 壳，先双通道观察再评估 `KB_LEGACY_ADMIN_SESSION=false`。
2. 生产可观测性：按 `deploy/observability/kb-app-ops/README.md` 配 Prometheus 抓取与 Grafana 导入；建议 `KB_RECONCILE_REPORT_INTERVAL=24h` 开启周期留痕。
3. 后续可清理：`project-detail` / `jobs` 新操作补组件级用例；黑名单列表接口；人员状态恢复 active；`KB_IDENTITY_UID_SYNC_BACK` 代码移除。

## 6. 九步闭环声明

步骤 1 调研（outline/kbapp-phase4-recon.md）→ 步骤 2 手册（docs/kbapp-phase4-manual.md）→ 步骤 3 手册↔代码双向检视（outline §2 差异清单 M-01..09 全部收口）→ 步骤 4 用例（cases/kbapp-phase4/TC-PHASE4.md 32 条）→ 步骤 5 执行与缺陷编号（spec §2 F-P4-01..10，全部本批修复）→ 步骤 6 修复（kb-app/uid/agentui/rag 代码与文档）→ 步骤 7 审查构建门禁（go-gate rc=0、type-check rc=0、BFF vitest 1863、portal jest 243、lint 0、race 9 包；未部署生产）→ 步骤 8 回归（全量套件复跑全绿；无 3 次失败项）→ 步骤 9 终检与归档（本报告 + 方案/细化方案/记忆更新 + 四仓提交推送）。


## 7. 评审整改记录（2027-01-01，REVIEW-phase4-2027-01-01 全闭环）

- 评审结论 P0=0/P1=0/P2×2/P3×15 → 用户令「根据评审意见修复代码，完善方案」→ 逐条处置见 `REVIEW-phase4-2027-01-01.md` §5：
  - **P2 全修**：SEC-P4-01 `ops-read` 改封闭只读路由白名单（`internal/admin/dual.go`：version/log_levels/configs/services/services/{id}；密钥/PII 类 GET 拒绝）+ 路由矩阵测试；QA-P4-01 `AdminAuthorizedLayout` 接受 uid kb-app 权限点会话（探针 `/api/bff/uid/api/me`）+ 门户 `kbApp` 入口按 `IS_ENTERPRISE` 过滤 monitoring + 3 例组件测试。
  - **P3 修复 11 项**：uidperm 禁重定向（SEC-P4-02）、负缓存 5s + uid 端点限流（SEC-P4-03）、合成凭证非超管（SEC-P4-05）、去 OPTIONS（SEC-P4-07）、转移负责人人员下拉加载条件（QA-P4-02）、登录门单测 + TC/REPORT 计数更正（QA-P4-03）、`RequireAdminSession` 复用 `authenticateAdminSession`（QA-P4-04）、obs 队列抓取失败日志 + `kb_offboard_queue_scrape_failed` 指标 + 告警（QA-P4-05）、uid 端点 `subject` 通用参数与 `unified_id` 回退（QA-P4-06）、补 3 个组件测试文件（QA-P4-08）、批量重试确认弹窗（QA-P4-09）。
  - **接受注记 4 项**：断言 jti 重放窗口（SEC-P4-04，写入手册）、`/admin/v1` 未认证审计 stdout 行（SEC-P4-06）、均值指标命名（QA-P4-07，README）、`isLoopbackHost` 重复（QA-P4-10）。
- 门禁复跑：kb-app go-gate rc=0（整改后复跑，见提交位）；uid `internal/app`+`internal/api` 全绿；agentui type-check rc=0；新增 jest 3 套件 8 例 + 既有 portal/admin 套件回归全绿；BFF vitest 全绿（未改 BFF）。
- 提交位：kb-app `955c5eb` + 合并 `2c310c3`（main=simon）；uid `93bdaa8`（main）；agentui `572d9cdd`（main=simon）；rag 不变。详见 REVIEW §5.4。

## 8. 第二轮评审整改记录（2027-01-01，REVIEW-phase4 §6）

- 用户再次令「根据评审意见修复代码，完善文档」→ 第一轮「接受注记」4 项与文件拆分遗留全部修复：
  - **SEC-P4-04 断言重放**：`internal/userauth/replay.go`（`AssertionReplayCache` + `MemoryReplayCache`，有界 8192/TTL 90s/空 jti 失败闭合）；`verifyUIDAssertion` 返回 JTI/Exp；`AuthenticateUIDAssertion` 验签后查缓存（重放→401）；管理面 `UIDAuth` 装配缓存（用户面保持历史行为）。
  - **SEC-P4-06 未认证写日志**：`internal/admin/dual.go` `logAdminAuthFailure` 在两个 Dual 中间件的拒绝分支记 stdout（仅写方法，不进 JSONL）。
  - **QA-P4-07 指标直方图**：`internal/obs` 升级 `kb_platform_http_request_duration_seconds` 为标准 histogram（11 桶 +Inf）；Grafana 延迟面板 p95+均值；PrometheusRule 延迟告警 p95>2s；README/manual 同步。
  - **QA-P4-10 去重**：`internal/netutil.IsLoopbackHost` 共享叶子包（identity + uidperm 共用）。
  - **QA-P4-08 拆分**：person-detail 1780→1494 行（拆出 `person-detail-u20.tsx` 325 行、`person-detail-roles-dialog.tsx` 161 行）；project-detail 1054→895 行（拆出 `project-detail-modals.tsx` 267 行）。
- 门禁：kb-app go-gate rc=0（本轮复跑）；`userauth`/`admin`/`obs`/`netutil`/`identity`/`server`/`config` 全绿；agentui `npm run type-check` rc=0；jest（portal+admin layouts）全绿；BFF 未改（沿用 1863 全绿）。
- 提交位：kb-app `d69d936`（main=simon）；agentui `8318551e`（main=simon）；uid/rag 本轮无改动。
