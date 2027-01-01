# 代码评审：Phase 3 首批（P3-a1/a2/a3 + U18-a）并附 Phase 2 未发版代码抽查（质量与安全，2027-01-01）

- 评审对象：
  - **主对象（Phase 3 首批，本轮新增）**：kb-app `cb086b5` 的 `internal/memory/{client,handler,routes}.go`、`internal/adminkb/{handler,rag_adapter}.go` 及测试；intellect-uid `5b26ecb` 的 `internal/app/preflight_app.go` 及测试；agentui 文档批 `0dc29748`。
  - **附：Phase 2 未发版代码抽查**（同批未单独评审）：kb-app `c63f10a` 的 `internal/offboard/*`、`internal/identity/{sync,reconcile,uid_reconcile,sync_internal,store,store_sync}.go`、`internal/server` gate；rag-go `e513f3b2b` 的 `internal/httpapi/user_offboard_routes.go`、`internal/adminusers/offboard.go`；agentui `0c6f6750` 的路由跳转。
- 评审视角：安全（鉴权/越权/注入/信息泄露/审计/并发/可靠性）、质量（边界/错误处理/一致性/可维护性/测试覆盖）。
- 方法：逐文件 diff 阅读 + 两个动态探针验证（kb-app 双钥匙门控、路径参数 query 注入），并复跑相关单测/门禁（kb-app `go-gate.sh` 全绿；uid `internal/app`/`internal/api` 套件全绿）。
- 结论：**有条件通过（P0=0；P1=2；P2=13；P3=6）**。发版前需修 P1×2（SEC-P3A-01、SEC-P2-01）；其余 P2 建议随整改批处理。

## 1. 安全评审（主对象：Phase 3 首批）

### 1.1 发现

| 编号 | 级别 | 发现 | 证据 | 修复建议 |
|---|---|---|---|---|
| SEC-P3A-01 | **P1** | **`memAdminAuth` 在钥匙分离部署下仍接受业务钥匙**：当 `KB_MEM_ADMIN_KEY`/`MEM_ADMIN_KEY` 已配（mem-server 管理面只认管理钥匙）时，kb-app 入站门禁同时接受 `AdminAPIKey()`（`MEM_SERVICE_API_KEY`/`MEM_API_KEY`）与 `MemAdminKey()`；而 `Client.Call` 对 `/api/v1/admin/*` 出站路径会用 `MemAdminKey()` 覆盖为管理钥匙 → 业务钥匙持有者可借 kb-app 执行 mem 管理操作（forgotten 物理清理、batch-delete、tasks 查询），钥匙分离（HA-02）在 kb-app 边界失效 | `internal/memory/handler.go:214-240`（`ok := (key != "" && provided == "Bearer "+key) || (adminKey != "" && provided == "Bearer "+adminKey)`）；`internal/memory/client.go:218-223`（admin 路径优先 `MemAdminKey()`）。**探针实测**：`MEM_API_KEY=biz-key`+`MEM_ADMIN_KEY=admin-key`，`GET /api/v1/admin/tasks` 带 `Bearer biz-key` → HTTP 200 `code:0` | 与 mem-server `protectAdmin` 同口径：`if adminKey != "" { 仅接受 adminKey } else if key != "" { 仅接受 key } else { parity/strict }`；补三态测试（仅业务钥匙、双配时业务钥匙被拒、仅管理钥匙） |
| SEC-P3A-02 | P2 | **新转发路由未校验/转义路径参数**：`memory_id`/`task_id` 取自已解码 URL 路径（`%3F`→`?`、`%23`→`#`），直接拼接出站 URL，可注入上游 query（`adminGetTask`；`adminPurgeForgotten` 畸形 id 生成畸形上游 URL→404→500）。上游当前忽略多余 query / 无匹配路由，未证实跨租户影响，属纵深防御缺陷；既有 `adminIndexExists`/`adminDeleteIndex` 同模式 | `internal/memory/routes.go:807-813`、`881-886`。**探针实测**：`GET /api/v1/admin/tasks/abc%3Ftenant_id=evil` → 上游路径 `/api/v1/admin/tasks/abc`、query `tenant_id=evil` | 按 mem `adminIDRe` / adminkb `memIDRe` 同口径校验 `^[A-Za-z0-9_-]{1,128}$`（非法 400）+ `url.PathEscape`；补测试 |
| SEC-P3A-03 | P2 | **上游错误原文回显**：`errJSON(c, 500, err.Error())` 把 `Client.Call` 的错误（含 mem-server 地址/路径/响应片段 ≤300 字符）直接返回调用方 | `internal/memory/routes.go:823,857,899`（`adminPurgeForgotten`/`adminListTasks`/`adminGetTask`） | 通用文案（`"Internal server error"`）返回，`log.Printf` 记录详情（或复用 `internalJSON`）；与既有路由一致整改 |
| SEC-P3A-04 | P2 | **新管理写路由无审计**：`DELETE /api/v1/admin/messages/{memory_id}/forgotten` 为物理删除操作，kb-app memory admin 面没有任何 adminaudit 记录（新路由亦无）；Phase 3 验收含「审计/日志」项 | `internal/memory/handler.go:93-122`；`routes.go:807-831` | 破坏性写操作至少写一条 adminaudit JSONL（actor/action/target/tenant/result），或接入 `adminaudit.Writer` 同款 |
| SEC-P3A-05 | P2 | **钥匙比较非常量时间**：`provided == "Bearer "+key`（新增 adminKey 分支沿用旧模式） | `internal/memory/handler.go:232-233` | `crypto/subtle.ConstantTimeCompare`（与 `userauth` 同口径），可先比长度再比哈希 |
| SEC-P3A-06 | P2（设计） | **cancel 走执行提交通道语义失真**：`POST /api/v1/admin/kb/executions {type:rag, operation:cancel}` 返回 202 + 一条 `state=canceled` 的“新执行”（`Queue=parse`、`Submitted=now` 并非事实；`GET /kb/executions/{id}` 仍 501，list 不可见该“执行”）。作为 P3-a3 过渡实现可接受，但会给运维控制台造成“取消=提交了新任务”的误读 | `internal/adminkb/rag_adapter.go:262-310`；`internal/adminkb/handler.go:447-470` | 后续新增动作路由 `POST /api/v1/admin/kb/executions/{id}/cancel`（或 `/kb/tasks/{id}/cancel`）；过渡期在文档/响应字段明确 `operation=cancel` 为动作而非排队 |
| SEC-P3A-07 | P3（信息） | uid `kb-app` 契约仅登记未生效：U18-b 接线前不产生授权效果；另 `PreflightApp("kb-app")` 在应用未登记/目录为空时会报 P6 fail（契约已登记但目录未导入），上线前需确认生产 uid 无同名 `kb-app` 应用/权限冲突 | `intellect-uid/internal/app/preflight_app.go:118-130,366-375` | U18-b 接线时按契约导入目录；部署检查确认 `kb-app` app_code 唯一 |

### 1.2 已验证的安全属性（无需改动）

| 项 | 结论 | 依据 |
|---|---|---|
| 新 mem admin 路由鉴权 | 全部挂 `memAdminAuth`（`handler.go:96-122` 均 append(admin, …)）；未配任何钥匙时保持 Python parity（或 strict 503），配钥匙后 Bearer 必需 | `handler.go:116-122,214-240`；`TestMemAdminKeyGateAcceptsDedicatedKey` |
| 独立管理钥匙生效面 | 仅接受配置值的精确 Bearer；`KB_MEM_ADMIN_KEY` 优先于 `MEM_ADMIN_KEY`；入站与出站钥匙语义一致（出站 admin 路径用 `MemAdminKey()`） | `client.go:93-96,218-223`；`TestMemAdminKeySharedSpellingFallback` |
| adminkb cancel 输入校验 | `ValidateParams` 校验 `task_id` `^[A-Za-z0-9_-]{1,128}$` + `tenant_id`/`user_id` 非空；`url.PathEscape(taskID)` 后再拼上游 URL；`allowedOperations` 白名单扩 cancel 仅限 `rag` 类型（dsl/mem/kg/md 仍拒绝） | `rag_adapter.go:60-73,269-280`；`handler.go:59-66`；`TestRagAdapterCancel` |
| adminkb cancel 错误映射 | 404→404/40401、4xx→ErrRejected(400/40001)、5xx→ErrUnavailable(503/50301)；不泄露后端 body（仅 message 摘要） | `rag_adapter.go:282-300`；`TestRagAdapterCancelNotFound` |
| 代租户身份 | cancel 与 index 同姿态：`applyServiceCredential` 以 params 的 tenant/user 注入身份头（管理面显式代租户，非调用者身份），与既有语义一致 | `rag_adapter.go:274-277` |
| uid 契约平台档 | `platform-admin`/`ops-read` 均 `Kind=platform` 且 `assignable=false`（投影层还会强制 platform 非直授）；无 seeds；权限码符合 `^[a-z0-9][a-z0-9-]{1,30}$` | `preflight_app.go:122-130,164-169`；`TestListAppContracts`/`TestAppContractRegistry_AllContractsValid/kb-app` |
| 管理写面冻结豁免范围 | 仅 `/users/.../keys*`（KB 入口 key，D8）豁免；不覆盖 `/api/v1/admin/users` 身份 CRUD 与 `/admin/v1/*` 写路由 | `internal/server/server.go` `legacyIdentityAdminGate`；`legacy_identity_gate_test.go` |

## 2. 安全/可靠性评审（附：Phase 2 未发版代码抽查）

| 编号 | 级别 | 发现 | 证据 | 修复建议 |
|---|---|---|---|---|
| SEC-P2-01 | **P1** | **rag offboard 端点未脱离请求上下文/未延长写超时**：`handleUserOffboard` 直接把 `r.Context()` 传给 `OffboardUser`→`DeleteUser`（级联可达 5 分钟）；而 server `WriteTimeout=15s`，客户端断开/超时即取消级联，可能半完成且无结果；对照 console `handleAdminUserDelete` 已明确 `context.WithoutCancel`+5min+`SetWriteDeadline`+request_id 日志 | `intellect-rag/internal/httpapi/user_offboard_routes.go:43-100`（`OffboardUser(r.Context(), …)`）；`internal/httpapi/admin_users.go:274-314`；`cmd/rag-server/main.go:342` | 照抄 console 模式：`ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), userDeleteTimeout)`、`http.NewResponseController(w).SetWriteDeadline(...)`、info 日志带 request_id；`OffboardUser` 内部也应用 detach（避免被其它调用方复用踩坑） |
| SEC-P2-02 | P2 | rag 内部 offboard 无管理审计（console DELETE 有 `auditMiddleware`），仅 `logger.Info("offboard target", …)`；kb-app 队列 last_error 只在失败时记录 | `user_offboard_routes.go:93-100` | 写 admin 审计（或与 kb-app 队列对账的持久审计行），记录 actor(service)/target/result |
| SEC-P2-03 | P2 | kb-app `offboard.Service.Drain` 无并发互斥：同步 hook 的 Drain（`OnSyncEvents`）与 ticker Drain 可并发处理同一 pending 行（重复级联；rag in-flight 冲突→失败 attempts++）；另 `Enqueue` 对已有 `done` 行永久跳过（用户 offboard→复活→再 offboard 不会再次级联），`queueExists` 未区分 status | `internal/offboard/service.go:196-240`（Drain 无锁、SELECT 后逐条 UPDATE）；`service.go:150-175`（Enqueue/queueExists） | Drain 加互斥（进程内 mutex 或 `SELECT … FOR UPDATE SKIP LOCKED`/状态抢占）；`done` 行在检测到新迁移时重置为 `pending`（attempts=0，保留历史另表或 attempts 累计）；补并发/重复事件测试 |
| SEC-P2-04 | P2（liveness） | offboard hook 在 `Syncer.mu` 持有期间同步执行 `OnSyncEvents`（Enqueue + Drain，最长 2 分钟下游级联），阻塞同步轮与 `/sync/*` 接口 | `internal/identity/sync.go:135-161`（`defer s.mu.Unlock()` 后调用 hook）；`server.go` hook 调 `offboardSvc.OnSyncEvents`（内含 Drain） | hook 只 Enqueue（或在独立 goroutine 中 Drain），Drain 统一由 ticker 承担；补「hook 快速返回」测试 |
| SEC-P2-05 | P2（正确性/安全） | `GET /internal/v1/identity/reconcile?apply=true` 用 GET 改变状态（停用用户/归档团队/触发 offboard）；且 apply 基于冻结快照直接停用 orphan，与并发 sync 竞态（新投影用户不在快照→被误停）；同时依赖 uid 变更日志从 seq 0 完整可重放（若日志被裁剪会误判大量 orphan） | `internal/identity/reconcile.go:325-336`（handler GET+apply 解析）、`:157-220`（apply）、`uid_reconcile.go`（allChanges seq0 全量重放） | apply 改 POST（`/internal/v1/identity/reconcile/apply`），GET 只读；apply 前逐条复核上游 live 或与 syncer 互斥；加安全阈值（live=0 或 orphan 占比过高/超过本地活跃数比例时拒绝 apply 并要求人工确认）；补竞态/阈值测试 |
| SEC-P2-06 | P3 | 手写 `constantTimeEqual`（长度短路）：`reconcile.go:314-323`、`sync_internal.go` 复用 | 同上 | 统一 `crypto/subtle.ConstantTimeCompare` |
| QA-P2-01 | P2 | `offboard.Service.Offboard` 用 `SELECT email, …` 覆盖传入 `ev.Email`：`identity_user.email` 为 NOT NULL DEFAULT '' 时会把已有邮箱覆盖为空，影响 legacy 邮箱匹配；`ExtDisabled=true` 在 `kb_user_ext` 无行（0 行更新）时仍误报 | `internal/offboard/service.go:251-261,273-280` | `COALESCE(NULLIF(email,''), ?)` 或空值保留传入值；`ExtDisabled` 按 RowsAffected 判定 |
| QA-P2-02 | P2 | `MemoryCleaner` 只取一页（`page_size=200`）`ListMemoryIDsByTenant`，>200 条 per-user 记忆只清一部分 | `internal/memory/offboard.go`（page=1 单页）；`offboard/memcleaner.go` | 循环分页（按 total/next）或按 page 遍历至空；补 >200 条用例 |
| QA-P2-03 | P3 | `offboard.Service.Offboard` 中 `scanErr` 变量冗余（赋值后 `_ = scanErr`）；`attempts` 无上限/无死信，队列无积压告警（U22 观测项） | `internal/offboard/service.go:253-261,225-240` | 清理冗余；加 attempts 阈值/死信标记与状态端点（U22） |

**Phase 2 已验证的安全属性（抽查）**：rag offboard 机器门控 fail-closed（无钥匙 503/错令牌 401，`TestOffboardGateMatrix`）；超管拒绝与活跃账号先停用（`OffboardUser` 单测）；kb-app 队列持久重试幂等；reconcile 默认只报告（`apply=false`，单测断言 DB 未变）；写面冻结 12 路径矩阵与 keys 例外；U8 参数化 SQL 无注入面；U11 仅客户端跳转无服务端状态变更。

## 3. 质量评审（主对象）

| 编号 | 级别 | 发现 | 证据 | 建议 |
|---|---|---|---|---|
| QA-P3A-01 | P3 | 注释日期/错字：`// Phase 3 P3-a（2026-01-01）: …（forms B：转发 mem-server）`（年份应为 2027-01-01，「形态 B」） | `internal/memory/handler.go:119` | 修正注释 |
| QA-P3A-02 | P2 | 转发 handler 重复 5 处：`adminPurgeForgotten`/`adminListTasks`/`adminGetTask` 与既有 `adminIndexExists`/`adminDeleteIndex` 均为「Call → status/err 映射 → 信封」样板（本批实现时已因 err/status 判定顺序出过 404 映射 bug 并修一次） | `internal/memory/routes.go:745-905` | 抽 `forwardAdmin(c, method, path, query)` helper：统一 status→code 映射、错误日志、信封；可顺带统一路径参数校验（SEC-P3A-02） |
| QA-P3A-03 | P2 | `adminGetTask` 忽略 `env.Decode(&payload)` 错误；`adminListTasks` 仅当 `total` 为 float64 才写 `X-Total-Count`（类型异常静默缺头） | `routes.go:867-871,893-901` | 解码失败返回 500 通用文案；`total` 做数值判断/缺失显式处理 |
| QA-P3A-04 | P2（测试） | 测试缺口：①双钥匙优先级矩阵（业务钥匙在 adminKey 已配时应被拒——与 SEC-P3A-01 修复配套）；②handler 级 `type=dsl operation=cancel` 应 400/40001；③uid `/api/app-contracts` HTTP 级断言（现仅包级函数）；④`adminPurgeForgotten` 上游 400→400 映射 | `internal/memory/admin_tasks_test.go`；`internal/adminkb/*_test.go`；`intellect-uid/internal/app/preflight_app_test.go` | 补 4 类用例 |
| QA-P3A-05 | P3 | `TestListAppContracts` 用数组下标 `contracts[2]` 断言 kb-app，未来新增契约会碎 | `intellect-uid/internal/app/preflight_app_test.go:739-800` | 按 app_code 查找后断言 |
| QA-P3A-06 | P3 | `MemAdminKey` 的 doc comment 未更新（未写 `MEM_ADMIN_KEY` 回落与「两侧同名可单配」）；`TestAdminGateCoversEveryOutboundKey` 顶部注释「mem-server accepts exactly one env name (MEM_API_KEY) as its admin key」与现状（`MEM_ADMIN_KEY` 优先）不符，矩阵未覆盖新钥匙 | `internal/memory/client.go:86-96`；`internal/memory/admin_key_matrix_test.go:1-60` | 更新注释与矩阵（与 SEC-P3A-01 同批） |
| QA-P3A-07 | P3 | `adminkb` cancel 的 `tenant_id`/`user_id` 仅校验非空（与 index 路径一致），未做 `memIDRe` 值域校验；`Execution.Queue=parse`/`Submitted=now` 对 cancel 语义失真（见 SEC-P3A-06） | `rag_adapter.go:65-72,304-310` | 统一值域校验；cancel 响应字段按动作语义简化/标注 |

## 4. 测试与门禁（评审时复跑）

| 门禁 | 结果 |
|---|---|
| kb-app `scripts/go-gate.sh` | 全绿：gofmt / build / vet / go test ./... / 契约对拍 / 分层 / 存量计数（os_getenv 114/77 未增长）/ golangci-lint / race |
| kb-app `go test ./internal/memory ./internal/adminkb` | 新 5 + 2 例全绿（`admin_tasks_test.go`、`rag_dsl_adapter_test.go`） |
| uid `go test ./internal/app ./internal/api -count=1` | 全绿（3 契约断言 + 通用校验） |
| 动态探针（评审临时，已删除） | ①业务钥匙+管理钥匙同配 → 业务钥匙 200（SEC-P3A-01 实证）②`%3F` 注入上游 query（SEC-P3A-02 实证） |

## 5. 结论与整改建议

- **P0 = 0**（无未授权直通/越权数据面/注入提权）。
- **P1 × 2**：SEC-P3A-01（双钥匙门控口径，须与 mem-server `protectAdmin` 对齐）、SEC-P2-01（rag offboard 上下文脱离+写超时，对照 console 既有实现）。
- **P2 × 13**：SEC-P3A-02/03/04/05/06；QA-P3A-02/03/04；SEC-P2-02/03/04/05；QA-P2-01/02。
- **P3 × 6**：SEC-P3A-07；QA-P3A-01/05/06/07；SEC-P2-06；QA-P2-03。
- 建议整改批：①修 P1 两项（含测试）；②集中处理安全 P2（路径校验、错误脱敏、审计、常量时间、Drain 互斥/重新入队、hook 异步、reconcile POST+阈值）；③质量 P2/P3 清理（helper 抽取、注释、测试补全）。整改后复跑 kb-app go-gate + uid 套件 + rag 定向测试再发版。

## 6. 整改记录（2027-01-01，按本评审意见修复）

提交位：kb-app `14538f9`（合并远端 CI 提版后 `ebd8c51`，main=simon）；rag-go `e98aa4e3b`；uid `e4bac04`；agentui `b5cd4020`（本文档批）。复跑门禁：kb-app `scripts/go-gate.sh` rc=0（gofmt/build/vet/全量 test/契约/分层/存量计数/golangci-lint/race）；rag `scripts/lint_gate.sh` 0 问题 + `go test ./internal/httpapi ./internal/adminusers` 绿；uid `go test ./internal/app ./internal/api` 绿。

| 编号 | 级别 | 处置 | 证据 |
|---|---|---|---|
| SEC-P3A-01 | P1 | `memAdminAuth` 与 mem-server `protectAdmin` 同口径：配置独立管理钥匙（`KB_MEM_ADMIN_KEY`/`MEM_ADMIN_KEY`）后只接受该钥匙（业务钥匙 401）；未配回落业务钥匙；皆空保持 parity/strict；比较改常量时间 `bearerMatches`（sha256+subtle） | `internal/memory/handler.go`；`TestAdminGateSplitRejectsBusinessKey`（业务钥匙 401 → 管理钥匙 200 → 去掉管理钥匙后业务钥匙 200） |
| SEC-P3A-02 | P2 | 新增 `adminPathID`（`^[A-Za-z0-9_-]{1,128}$`，非法 400 且不打上游）+ `url.PathEscape`，覆盖 index-exists/index/forgotten/tasks/{id} 全部转发路径 | `internal/memory/routes.go`；`TestAdminForwardRejectsPathInjection`（`%3F`/`%23` 注入拒绝） |
| SEC-P3A-03 | P2 | `adminCall` 错误仅 `log.Printf`；`adminFail` 统一返回 `400 Invalid arguments` / `500 Internal server error`，不回显上游错误文本 | `TestAdminForwardHidesUpstreamErrorText` |
| SEC-P3A-04 | P2 | `adminaudit.Writer.WriteAdminAction` + memory `Options.AuditAdmin`（server.go 接 `auditWriter`）；forgotten / index-delete / batch-delete 写审计（route template + status） | `internal/adminaudit/audit.go`、`internal/server/server.go`、`internal/memory/{handler,routes}.go`；`TestAdminPurgeForgottenWritesAudit`（`mem-admin DELETE /api/v1/admin/messages/:memory_id/forgotten 200`） |
| SEC-P3A-05 | P2 | 钥匙比较统一 `bearerMatches`（hash + `subtle.ConstantTimeCompare`） | `internal/memory/handler.go` |
| SEC-P3A-06 | P2 | 取消改为动作路由 `POST /api/v1/admin/kb/tasks/{task_id}/cancel`（`Canceller` 接口 + `RagAdapter.Cancel`；响应 `{canceled:true,task_id}`；404→40401/4xx→ErrRejected/5xx→ErrUnavailable）；提交通道移除 `operation=cancel`（400）；成功/失败不再伪造 Execution | `internal/adminkb/{adapter,handler,rag_adapter}.go`；`TestRagAdapterCancelAction`（含旧提交 400、缺身份 400、dsl 400）/`TestRagAdapterCancelNotFound` |
| SEC-P2-01 | P1 | rag `handleUserOffboard`：级联跑在 `context.WithTimeout(context.WithoutCancel(r.Context()), userDeleteTimeout)` 上，`SetWriteDeadline` 延长写超时，request_id 贯穿日志 | `intellect-rag/internal/httpapi/user_offboard_routes.go`；`TestOffboardGateMatrix` 绿 |
| SEC-P2-02 | P2 | rag offboard 结束写 admin 审计行（`s.audit.write`，actor=`service-token`、path=路由模板、request_id、elapsed）+ 汇总日志 | 同上 |
| SEC-P2-03 | P2 | `offboard.Service`：`Drain` 加 `drainMu` 串行；`Enqueue` 对 `done` 行重新入队（pending/attempts=0，offboard→复活→再 offboard 会再次级联）；`pending` 行只补空字段；`failed`（死信）不重试 | `internal/offboard/service.go`；`TestEnqueueRearmsDoneRow`、`TestEnqueueDrainRetriesUntilSuccess` |
| SEC-P2-04 | P2 | `OnSyncEvents` 只 Enqueue，随后异步 drain（`draining` atomic 防并发堆积），不再在 syncer 互斥锁内同步级联 | `TestOnSyncEventsEnqueuesAndDrainsAsync` |
| SEC-P2-05 | P2 | Reconcile：GET 只读（忽略 `?apply`）；apply 仅 `POST /internal/v1/identity/reconcile/apply`；`checkApplySafety`（live=0 且本地有活跃→拒；orphan>半数本地→拒；`ErrApplyRefused`→409） | `internal/identity/reconcile.go`；`TestReconcileRouteGateAndApply`（GET ?apply=true 不改库 + POST 生效）、`TestReconcileApplyRefusesEmptyLiveSet` |
| SEC-P2-06 | P3 | 手写 `constantTimeEqual` 删除，reconcile/sync_internal 统一 `subtle.ConstantTimeCompare` | `internal/identity/{reconcile,sync_internal}.go` |
| QA-P2-01 | P2 | `Offboard` 投影邮箱为空时不覆盖事件邮箱；`ExtDisabled` 按 RowsAffected>0 判定 | `internal/offboard/service.go`；`TestOffboardDisablesAndCascades` |
| QA-P2-02 | P2 | `ListMemoryIDsByTenant` 按 page_size=200 分页拉全（上限 500 页），per-user 记忆 >200 条也清理完整 | `internal/memory/offboard.go` |
| QA-P2-03 | P3 | 删除冗余 `scanErr`；Drain 失败达 `maxOffboardAttempts=20` 置 `failed` 死信 | `internal/offboard/service.go` |
| QA-P3A-01 | P3 | 修正注释日期（2027-01-01）与「形态 B」 | `internal/memory/handler.go:119` |
| QA-P3A-02 | P2 | 转发样板抽 helper：`adminPathID`/`adminTenantQuery`/`adminCall`/`adminFail`/`auditAdmin`（index-exists、index-delete、forgotten、tasks list/get 共用） | `internal/memory/routes.go` |
| QA-P3A-03 | P2 | `adminGetTask`/`adminListTasks`/`adminIndexExists` 解码失败 → 500 通用文案；`total` 数值判断写 `X-Total-Count` | 同上 |
| QA-P3A-04 | P2 | 测试补齐：双钥匙矩阵（`TestAdminGateSplitRejectsBusinessKey`）、handler 级 dsl cancel 400（`TestRagAdapterCancelAction`）、uid `/api/app-contracts` HTTP 级（`TestAppContractsHTTPIncludesKBApp`）、forgotten 上游 400→400（`TestAdminPurgeForgottenUpstream400`） | 各测试文件 |
| QA-P3A-05 | P3 | uid `TestListAppContracts` 改按 app_code map 查找（不再用下标） | `intellect-uid/internal/app/preflight_app_test.go` |
| QA-P3A-06 | P3 | `MemAdminKey` 注释补 `MEM_ADMIN_KEY` 链与入站语义；`admin_key_matrix_test.go` 顶部注释更新为 HA-02 双钥匙口径 | `internal/memory/{client.go,admin_key_matrix_test.go}` |
| QA-P3A-07 | P3 | cancel 的 `tenant_id`/`user_id` 加 `memIDRe` 值域校验（与 task_id 同口径）；`Execution` 语义失真随动作路由整改消除 | `internal/adminkb/handler.go` |

**未在本次整改中关闭（登记）**：SEC-P3A-07（uid `kb-app` 契约已登记，U18-b 双通道权限点接线仍属下一 WP/Phase 4 范围，保持登记）。

