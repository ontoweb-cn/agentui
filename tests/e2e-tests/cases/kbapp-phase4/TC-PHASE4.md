# 用例：kbapp-phase4（U18-b / U19 / U20 / U21 / U22 部署侧，2027-01-01）

- 隔离声明（R3/R5）：全部为单元/组件测试与只读构建门禁；不触碰生产数据；无生产写操作。
- 截图目录：无（本批为后端中间件/前端组件单测；九步资产无浏览器走查）。
- R6 声明：生产部署/上线观察不在本批（未发版）。

## G1 U18-b kb-app 双通道管理身份

| 编号 | 场景 | 套件 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-01 | legacy 超管会话（enabled）→ GET/POST 管理面 | `internal/admin` `TestDualLegacySessionAllowed` | 200，`AuthChannel=legacy-session`；无凭证 → legacy 200+code 401 | PASS |
| TC-P4-02 | `KB_LEGACY_ADMIN_SESSION=false` 时 legacy token 被拒 | `TestDualLegacySessionDisabled` | legacy 信封 200+401；v2 信封 401 | PASS |
| TC-P4-03 | uid 断言 + `platform-admin` → 读写均 200；actor=映射邮箱 | `TestDualUIDAssertionChannel` | 200 + channel=uid-assertion + actor=uid-admin@example.com | PASS |
| TC-P4-04 | uid 断言 + `ops-read` → GET 200 / POST 拒（legacy 400+100；v2 403） | `TestDualUIDAssertionChannel` | 只读放行、写拒绝 | PASS |
| TC-P4-05 | 无权限点 / 权限查询失败 → fail-closed | `TestDualUIDAssertionChannel` | legacy 100；v2 403 | PASS |
| TC-P4-06 | 过期断言 → 401（不降级） | `TestDualUIDAssertionChannel` | legacy 401；v2 401 | PASS |
| TC-P4-07 | 权限点前缀形式 / `*` | `TestUIDAdminPermissionForms` | `app/kb-app:platform-admin` 可写；`*` 可写；`app/kb-app:ops-read` 仅读 | PASS |
| TC-P4-08 | uid M2M 权限查询客户端（token 缓存/权限缓存/401 重试/输入校验） | `internal/uidperm` `TestNewValidation` `TestAppPermissionsFetchAndCache` `TestAppPermissionsRetriesOnceOn401` | 缓存命中不重复请求；TTL 过期刷新；401 重试一次；http 非回环拒绝 | PASS |
| TC-P4-09 | uid 服务层 `AppPermissionsForSubject` | `internal/app` `TestAppPermissionsForSubject` | owner/admin 返回平台档 perm；unified_id 同结果；他应用空；未知主体 ErrNotFound；缺参 ErrInvalidCode；目录行 revoked 后剔除 | PASS |
| TC-P4-10 | uid M2M 端点 `GET /api/sync/app-permissions` | `internal/api` `TestSyncAppPermissions` | 200 返回 `permissions:[platform-admin]`；跨应用 403；缺参 400；未知主体 404；无令牌 401 | PASS |
| TC-P4-11 | 配置开关默认/显式 | `internal/config` `TestLoadAdminDualAndBreakGlassSwitches` | 默认 LegacyAdminSessionDisabled=false、BreakGlassAdminDisabled=false、ReconcileReportInterval=0；`=false` 置 disabled；`24h` 解析 | PASS |
| TC-P4-12 | BFF 管理代理附带 `X-UID-Assertion`（aud kb-app；无会话不带头；AUD 覆盖） | `bff` `admin-users.test.ts` 2 例 | 有 IdP 会话→带头；无会话→不解析不带头；`BFF_UID_ASSERTION_AUD_RAG` 覆盖 | PASS |
| TC-P4-13 | 门户 kb-app 运维 TAB 权限点门控 | `src/pages/portal` `kb-app-access.test.ts` + `group-page.test.tsx` | `app/kb-app:ops-read`/`platform-admin` 可见并渲染 pane；无权限不可见且深链回落；`*` 视为全量 | PASS |
| TC-P4-14 | 审计 actor 统一（/admin/v1 tee 在认证之后） | `internal/server` 全量套件 | 既有 identity 路由/审计测试全绿；顺序调整无回归 | PASS |

## G2 U19 sync-back 退役 / break-glass

| 编号 | 场景 | 套件 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-15 | `KB_IDENTITY_UID_SYNC_BACK` 默认 false（零 sync-back） | `internal/config`（既有 `parseBoolEnv` 行为 + 本批开关测试） | 空 env→false；local 模式默认 `LocalProvider`（无 sync-back worker） | PASS |
| TC-P4-16 | 显式 true → deprecated 告警仍可运行 | `internal/server`（构造路径）+ 人工检视 | 日志 `WARNING KB_IDENTITY_UID_SYNC_BACK=true is deprecated (U19)` | PASS（代码路径；无集成断言） |
| TC-P4-17 | `KB_BREAK_GLASS_ADMIN=false` → 跳过默认超管引导 + 禁本地登录 | `internal/config` `TestLoadAdminDualAndBreakGlassSwitches` + `admin-dual` 门（`legacyAdminLoginGate`） | config disabled=true；POST `/api/v1/admin/login` → 401（v2） | PASS |
| TC-P4-18 | 文档：ops checklist 陈旧错误文案修正 + §9 迁移步骤；env-vars inventory 新增三键 | 文档检视 | `must be team, uid or local` + §9 章节 + 三行新增 | PASS |

## G3 U20 UID 门户 API-only 页面

| 编号 | 场景 | 套件 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-19 | 人员详情：状态变更按钮门控与提交 | `person-detail-u20.test.tsx` | active+person:write 显示；提交 `setPersonStatus(2,{status:'left'})`；无 person:write 不显示 | PASS |
| TC-P4-20 | 人员详情：claim-idp 门控与提交 | 同上 | pending_account 且 idp_user_uuid 空 + role:admin+校级 显示；提交 `claimPersonIDP(2,{idp_name:'wust-idp',write_cas:false,confirm_merge:false})`；已绑定不显示 | PASS |
| TC-P4-21 | 人员详情：外部身份列表按人员过滤 + 解绑/绑定 | 同上 | 只显示 person_id=2 的行；解绑确认后 `unbindExternalIdentity(7)`；绑定提交 `bindExternalIdentity({person_id:2,provider:'intellect',external_id:'ext-new'})` | PASS |
| TC-P4-22 | 项目详情：关闭/转移负责人/黑名单 服务方法与弹窗接线 | 服务层 `resources.ts` + 组件（type-check） | 方法路径/方法体与 uid 路由一致（POST close、POST transfer-owner `{owner_person_id}`、POST/DELETE blacklist、POST /api/outbox/retry） | PASS（type-check + 代码检视） |
| TC-P4-23 | 同步任务：outbox 批量重试按钮（role:admin+校级）与方法 | `jobs.tsx` + `resources.ts` | `retryOutboxBatch({})` → POST `/api/outbox/retry`；按钮仅 role:admin+校级显示；结果/truncated 提示 | PASS（type-check + 代码检视） |
| TC-P4-24 | 既有门户测试回归（group-page/nav-groups/reset/migrated） | jest portal 套件 | 全绿（见报告执行结果） | PASS |
| TC-P4-25 | i18n：新增词条 zh/en 同步 | locale 检查（type-check/jest locales） | 新增 key 两侧齐备 | PASS |

## G4 U21 文档与台账

| 编号 | 场景 | 检查 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-26 | kb-app cutover manual v2 | 文档检视 | 单上游/门面表/kb internal legs/`/api/v1/users` 订正/运维口令/metrics | PASS |
| TC-P4-27 | rag ledger 指针注记 | 文档检视 | 冻结快照顶部注明现行权威=v2 manual | PASS |
| TC-P4-28 | AgentUI 路由表 §5.5 + 文档索引 §20 | 文档检视 | 三分组 TAB 表（含 kbApp anyOf）、U20 入口、Phase 3–4 文档索引行 | PASS |

## G5 U22 部署侧观测

| 编号 | 场景 | 套件 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-29 | 指标渲染/中间件/表面分类 | `internal/obs` `TestSurfaceClassification` `TestMetricsRender` | admin/api/internal 分类；请求计数、时长 sum/count、queue gauges（nil→0 三序列）、reconcile gauges | PASS |
| TC-P4-30 | `/internal/v1/metrics` 鉴权与抓取 | `internal/obs` `TestHandlerAuthAndScrape` | 未配 token 501；错 token 401；头/Bearer 正确 → 200 text + queue 值 | PASS |
| TC-P4-31 | reconcile 摘要日志格式 | 代码检视 + `internal/identity` 套件 | `reconcile: applied=… persons(live=… local=… orphans=… missing=… unlinked=…) …` | PASS |
| TC-P4-32 | 部署资产（PrometheusRule/Grafana JSON/README） | JSON 校验 + YAML 检视 | dashboard JSON 合法、9 面板；5 条告警表达式与指标名一致；README 抓取配置 | PASS |

## 汇总

- 用例 32 条：PASS 32 / FAIL 0 / 受限 0（生产部署与浏览器走查不在本批，见 R6）。
- 缺陷：本节无功能缺陷（实现即验收）；评审遗留登记见 spec §4。

## 整改补充（2027-01-01，按 REVIEW-phase4-2027-01-01）

| 编号 | 场景 | 套件 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-33 | ops-read 封闭只读白名单（SEC-P4-01） | `internal/admin` `TestUIDAdminPermissionForms`/`TestDualUIDAssertionChannel` | 仅 version/log_levels/configs/services/services/{id} 的 GET/HEAD 放行；users、keys、variables、environments、sandbox/*、kb/executions、files/shares、/admin/v1/*、路径穿越、OPTIONS 均拒绝 | PASS |
| TC-P4-34 | 合成凭证非 legacy 超管（SEC-P4-05） | `TestDualUIDAssertionChannel` | `superuser=false`、`channel=uid-assertion`、`actor=email` | PASS |
| TC-P4-35 | uidperm 不跟随重定向（SEC-P4-02） | `internal/uidperm` `TestAppPermissionsRejectsRedirects` | 3xx 报错，重定向目标 0 次命中 | PASS |
| TC-P4-36 | uidperm 负缓存（SEC-P4-03） | `TestAppPermissionsFetchAndCache` | 未知主体 5s 内不重复请求；过期后重查 | PASS |
| TC-P4-37 | obs 队列抓取失败可见（QA-P4-05） | `internal/obs` `TestHandlerQueueErrorFlagged` | `kb_offboard_queue_scrape_failed 1` | PASS |
| TC-P4-38 | 登录门单测（QA-P4-03） | `internal/server` `TestLegacyAdminLoginGate` | enabled 200 / disabled 401 / 非登录路由 200 | PASS |
| TC-P4-39 | uid 端点 `subject` 通用参数（QA-P4-06） | uid `internal/api` `TestSyncAppPermissions` | subject=principal_uuid 与 subject=unified_id 均 200 | PASS |
| TC-P4-40 | 门户 U20 项目/批量重试/控制台双会话（QA-P4-01/02/08/09） | `project-detail-u20.test.tsx`（4）、`jobs-batch-retry.test.tsx`（1）、`authorized-layout.test.tsx`（3） | 8 例 PASS | PASS |

> 更正（QA-P4-03）：`internal/admin/dual_test.go` 为 4 个 Test 函数（`TestDualLegacySessionAllowed`/`TestDualLegacySessionDisabled`/`TestDualUIDAssertionChannel`/`TestUIDAdminPermissionForms`），原 TC-P4-01..07 中「5 例」计数有误；TC-P4-17 的「登录门」断言由 `TestLegacyAdminLoginGate` 补测后成立。

## 第二轮整改补充（2027-01-01，REVIEW-phase4 §6）

| 编号 | 场景 | 套件 | 期望 | 结果 |
|---|---|---|---|---|
| TC-P4-41 | 断言 jti 重放拒绝（SEC-P4-04） | `internal/admin` `TestDualUIDAssertionReplayRejected`；`internal/userauth` `TestAuthenticateUIDAssertionReplayCache` | 同断言第二次→401（legacy/v2 双信封）；新 jti 放行；缺 jti 且开缓存→401；无缓存保持旧行为 | PASS |
| TC-P4-42 | 重放缓存边界（SEC-P4-04） | `userauth` `TestMemoryReplayCacheExpiryAndBounds` | 空 jti=重放；TTL（90s）后过期可再用 | PASS |
| TC-P4-43 | 未认证写日志（SEC-P4-06） | `internal/admin`/`server` 套件 + 代码检视 | 仅写方法记 `admin auth: <reason> ...` stdout；读不记；不进 JSONL | PASS |
| TC-P4-44 | 延迟直方图（QA-P4-07） | `internal/obs` `TestMetricsRender` | `# TYPE ... histogram`；桶累计 0.005→1 / 0.025→2 / 0.05→3 / +Inf→3；sum/count 同前 | PASS |
| TC-P4-45 | netutil 去重（QA-P4-10） | `internal/netutil` `TestIsLoopbackHost` | localhost/127.0.0.0/8/::1 为真，其余为假 | PASS |
| TC-P4-46 | 文件拆分行为回归（QA-P4-08） | jest person-detail-u20 / project-detail-u20 / jobs-batch-retry / person-detail-reset | 4 suites 17 例全绿；person-detail 1494 行、project-detail 895 行 | PASS |
