# 九步交付报告：Phase 3 其余工作包（P3-a4–d3 + U22，2027-01-01）

- 模块：`kbapp-phase3-remaining`（Phase 3 其余 12 个 WP：P3-a4/a5/b1/b2/b3/c1/c2/c3/d1/d2/d3 + U22）
- 依据：`docs/phase3-4-implementation-plan-2027-01-01.md` §3（细化方案 v1.0）；`docs/ADR-D5-model-source-2027-01-01.md`；用户指令「调用九步交付技能细化方案并实施：Phase 3 其余工作包（细化方案 §3）」
- 范围：kb-app（P3-a4/b1/b2/b3/c1/c2/c3/d3 删码对象在 agentui）、rag-go（P3-d2、P3-d1 盘点）、agentui（P3-d3、文档/资产）
- 形态总则：kb-app 与 rag-go 共用同一 PostgreSQL 元数据库（`user`/`tenant`/`api_token`/`system_settings` 已同库；`internal/modelgateway/registry.go` 已直读模型中心表），故 P3-b/c 各域采用「**kb-app 管理面直写共享表（不建新表）+ 引擎保留执行/验证腿（代理回 rag-go）**」——无迁移、无第四套模型源（ADR-D5）、灰度窗口两侧读同一份数据。

## 1. WP 状态总表

| 批次 | WP | 内容 | 状态 |
|---|---|---|---|
| P3-a | a4 系统运行配置补齐 | kb-app `internal/adminsystem` 6 路由（`/api/v1/system/{storage/config,stats,status,oceanbase/status,app/permissions}`） | ✅ 本批（代码；切流待窗口） |
| P3-a | a5 mem admin 面收内网 | 运维手册 `docs/2027-01-01-mem-admin-internalization-runbook.md`（同值 `MEM_ADMIN_KEY` 两侧注入/严格态/验收/回滚） | 🧭 部署项成文（执行待窗口） |
| P3-b | b1 聊天渠道 | kb-app `internal/chatchannel` 6 路由（共享 `chat_channel`） | ✅ 本批 |
| P3-b | b2 数据源连接器 | kb-app `internal/connectors` 6 配置面直写 `connector`/`sync_logs` + 11 执行腿代理回 rag-go | ✅ 本批 |
| P3-b | b3 Langfuse 凭据 | kb-app `internal/langfuse` 4 路由（共享 `tenant_langfuse`；SSRF 守卫；不回显明文） | ✅ 本批 |
| P3-c | c1 模型中心适配层 | kb-app `internal/modelcenter`：providers 16 条中 11 条直写共享 4 表 + models/models-default/users-me 5 条；执行验证类 4 条代理 | ✅ 本批 |
| P3-c | c2 连接测试 | `POST /api/v1/providers/{name}/connection` kb-app 代理至 rag-go（同一身份+服务令牌通道） | ✅ 本批 |
| P3-c | c3 modelGateway 值块对齐 | helm `env.yaml` 由 `modelGateway.{chat,embedding,rerank}.model` 派生 `KB_PLATFORM_DEFAULT_*_MDL`；assert 增 MGW-23（三模式全 PASS） | ✅ 本批 |
| P3-d | d1 rag `/api/v1/admin/*` 退役 | 消费方盘点 + 生产 `RAG_GO_ADMIN_ROUTES=minimal` 即退役态；full 实现删除待前置（U6 上产+对拍） | 📋 盘点完成，删码留批（R6-P3R-04） |
| P3-d | d2 插件工具列表退役 | rag-go 删 `plugin_routes.go` + 注册 + 测试改 404 | ✅ 本批 |
| P3-d | d3 legacy 死代码清理 | agentui 删 `pages/admin/{users,user-detail,teams,projects}.tsx` + `pages/user-setting/setting-team/*`（+历史用例 g13-join-project）；color-token 基线 prune | ✅ 本批 |
| Phase 4 | U22 观测与告警 | kb-app `GET /internal/v1/offboard/queue`（服务令牌）+ Drain 日志指标 + 告警规则文档 | ✅ 本批 |

## 2. 本批结论摘要（缺口 → 实现 → 验收证据）

| 项 | 缺口 | 实现 | 验收证据 |
|---|---|---|---|
| P3-a4 | kb-app 无系统运行配置端点 | `internal/adminsystem`：`handler.go`（6 路由，v2 信封）、`store.go`（stats SQL over `api_4_conversation`/`dialog` + identity 首成员租户 + app permissions）、`storage.go`（读/写 `local.service_conf.yaml` 的 minio 块，`(set)` 不落盘）；`server.go` 以 `userauth` 挂 `/api/v1/system/*`；config 增 `LLMFactoriesPath`/`LangfuseAllowPrivateHosts` | `internal/adminsystem/handler_test.go` 7 例（TC-01..05 + 两例补充）PASS |
| P3-a5 | mem admin 未收内网 | 运维手册（两侧同值 `MEM_ADMIN_KEY`、可选 `KB_PLATFORM_MEM_ADMIN_STRICT=1`、5 步验收/回滚、告警） | 手册 `docs/2027-01-01-mem-admin-internalization-runbook.md`（部署项，无代码） |
| P3-b1 | 聊天渠道管理面在 rag-go | `internal/chatchannel/{store,handler}.go`：6 路由（共享 `chat_channel` + dialog 归属校验；pyJSON 信封 0/101/102/109；runtime 两种固定答复） | `internal/chatchannel/handler_test.go` 4 例（TC-09..12）PASS |
| P3-b2 | 连接器管理面在 rag-go | `internal/connectors/{store,handler,proxy,redact}.go`：CRUD/logs 直写共享表（4.4.21 `[REDACTED]` 脱敏+合并、对象级归属、删除事务取消未完成 sync_logs）；test/rebuild/sync/sync-due/OAuth 路径原样代理（svctoken+KB_RAG_API_BASE） | `internal/connectors/handler_test.go` 5 例（TC-16..20）PASS |
| P3-b3 | Langfuse 凭据点 | `internal/langfuse/{store,client,handler}.go`：4 路由（共享 `tenant_langfuse` upsert/delete）、`GET {host}/api/public/projects` 校验、SSRF dial-time 守卫、secret 不回显、错误文案固定 | `internal/langfuse/handler_test.go` 3 例（TC-13..15）PASS |
| P3-c1 | 模型中心管理面在 rag-go | `internal/modelcenter/{catalog,store,handler,proxy}.go`：工厂目录加载（`conf/llm_factories.json`）、租户 provider/instance/model 表直读直写、models 列表合并（目录∪手工、状态过滤、rank 排序）、默认模型/用户模型读写（owner 门控）、连接校验类 4 路由代理 | `internal/modelcenter/handler_test.go` 6 例（TC-21..26）PASS |
| P3-c2 | 连接测试 | 同上前缀 `POST /providers/{name}/connection` 代理至 rag-go | TC-26 PASS |
| P3-c3 | 默认模型名未接 modelGateway | `helm/templates/env.yaml` 派生 `KB_PLATFORM_DEFAULT_{CHAT,EMBEDDING,RERANK}_MDL`（显式 env 优先）；`tests/e2e-tests/scripts/model-gateway-helm-assert.sh` 增 MGW-23 | helm assert 22+4 断言全 PASS（含新增 MGW-23） |
| P3-d1 | rag admin 旧面 | 消费方盘点：BFF `admin-users.ts` 三张归属表（`PLATFORM_OWNED`/`KB_APP_OWNED`/`RAG_SERVER_OWNED`）已把业务域指向 kb-app；生产 `ragGo.adminRoutes=minimal`（仅 login/auth/logout + DELETE users）；rag full 实现删除待 U6 上产+对拍 | 盘点见 §6；R6-P3R-04 |
| P3-d2 | 插件工具恒空 | 删 `internal/httpapi/plugin_routes.go`、`g3_remaining_deps.go` 注册、测试改 `TestPluginToolsRetired`（404）；`docs/go-python-parity-differences.md` §15 登记 | `go test ./internal/httpapi -run 'TestPluginToolsRetired\|TestConnectorTestRejectsNonRestAPI'` PASS |
| P3-d3 | legacy 死页面 | 删除 10 个源文件 + 历史用例 1 个；`scripts/color-token-baseline.json` prune（252 处/54 文件） | `npm run type-check` rc=0（含 color-token/skins/locale/tsc）；jest portal 套件 PASS |
| U22 | 队列不可观测 | `internal/offboard/status.go`（`QueueSnapshot` + `RegisterQueueStatusRoute` 服务令牌常量时间比对）；`service.go` Drain 末尾结构化日志（results/ok/failed/pending/dead_letter）；`server.go` 挂 `/internal/v1/offboard/queue`（DB 存在即挂，开关关后仍可观测存量队列） | `internal/offboard/status_test.go` 3 例（TC-06..08）PASS |

## 3. 用例执行结果

| 组 | 套件 | 结果 | 说明 |
|---|---|---|---|
| G1 | kb-app 新域单测（adminsystem/chatchannel/langfuse/connectors/modelcenter/offboard） | 全绿 | TC-01..26 |
| G2 | kb-app `scripts/go-gate.sh` | 全绿 | gofmt/build/vet/全量 test/契约/分层/基线（os_getenv 114/77 未增长）/golangci-lint/race |
| G3 | rag-go lint + `go test ./internal/httpapi` | 绿 | 含 `TestPluginToolsRetired`（404） |
| G4 | agentui `npm run type-check` + jest（migrated/redirects） | 绿 | type-check rc=0；jest 2 套件 14 用例 PASS |
| G5 | helm 渲染断言 `model-gateway-helm-assert.sh` | 全 PASS | MGW-01..23 + 4 例渲染期 fail-fast |
| G6 | 文档 | 完成 | 细化方案状态更新 + 本报告 + outline/cases/spec |

> 详细执行记录（最终 rc）见 §8 「门禁复跑记录」。

## 4. 交付物清单

### intellect-kb-app（`/tmp/kbapp-profile-wt`，branch `profile-merge`）
- 新增：`internal/adminsystem/{handler,store,storage,handler_test}.go`；`internal/chatchannel/{store,handler,handler_test}.go`；`internal/connectors/{store,handler,proxy,redact,handler_test}.go`；`internal/langfuse/{store,client,handler,handler_test}.go`；`internal/modelcenter/{catalog,store,handler,proxy,handler_test}.go`；`internal/offboard/status.go`、`status_test.go`；`docs/2027-01-01-mem-admin-internalization-runbook.md`
- 修改：`internal/server/server.go`（挂载 5 个新域 + offboard 队列状态路由 + hoist `KB_RAG_API_BASE`）；`internal/config/config.go`（`LLMFactoriesPath`/`LangfuseAllowPrivateHosts`）；`internal/offboard/service.go`（Drain 日志指标 + `queueCounters`）；`internal/identity/schema_guard_test.go`（allowlist 增 2 个 SQLite 夹具文件）；`helm/templates/env.yaml`（modelGateway → KB_PLATFORM_DEFAULT_*_MDL）；`tests/e2e-tests/scripts/model-gateway-helm-assert.sh`（+MGW-23）

### intellect-rag
- 删除：`internal/httpapi/plugin_routes.go`
- 修改：`internal/httpapi/g3_remaining_deps.go`（去掉注册与注释行）；`internal/httpapi/g3_remaining_small_routes_test.go`（`TestPluginToolsIsAnEmptyList` → `TestPluginToolsRetired`；删 `TestPluginToolsNeedsNoRemainingDeps`）；`docs/go-python-parity-differences.md`（§15 Phase 3 迁移登记：P3-d2 已退役、P3-d1 待前置、P3-b/c 管理面迁 kb-app）

### agentui
- 删除（P3-d3）：`src/pages/admin/{users,user-detail,teams,projects}.tsx`、`src/pages/user-setting/setting-team/{add-user-modal,join-project-dialog,tenant-table,user-table}.tsx` + `{hooks,index}.ts`（+ 历史用例 `tests/e2e-tests/cases/b6d-g12-g13/g13-join-project.test.tsx`）
- 修改：`scripts/color-token-baseline.json`（prune 到 252/54）
- 文档：`docs/phase3-4-implementation-plan-2027-01-01.md`（§3 状态、§8 状态、§9 本批落地）；`tests/e2e-tests/{outline/kbapp-phase3-remaining-recon.md,cases/kbapp-phase3-remaining/TC-PHASE3R.md,spec/kbapp-phase3-remaining-spec.md,reports/REPORT-phase3-remaining-2027-01-01.md}`；方案 v1.6 §7.7 增补

## 5. 接口/契约要点（对拍口径）

- **providers 域**：`{code:0,data}`（无 message 键）或 `{code:101|102,message}`（HTTP 200）——沿用 rag-go `providerOK/providerError/providerArgError` 信封。
- **chat-channels / connectors / langfuse**：`{code,message,data}`（HTTP 200，0/101/102/109）；connectors 404 用 v2 `{code:40401}`（rag-go `writeConnectorNotFound` 同形）。
- **system/stats/models models-default**：v2 信封（`apierr.Write`：0/40001/40401/50001）。
- **users/me/models**：pyJSON（0/101/102）。
- **代理腿**：请求方法/路径/查询/正文原样转发；`X-Intellect-Service-Token` + `X-Intellect-User/Tenant`（`svctoken.Apply`）+ 可选 `Authorization: Bearer KB_PLATFORM_RAG_API_KEY`；响应状态/Content-Type/正文原样回传。

## 6. P3-d1 消费方盘点（grep）

- BFF `admin-users.ts`：`KB_APP_OWNED` 覆盖 `/api/v1/admin/{users,services,configs,environments,variables,sandbox*}`（生产 platform 态走 kb-app）；`RAG_SERVER_OWNED` 仅在 `rag-server` 态使用；`PLATFORM_OWNED` = `version`/`log_levels`（kb-app）。
- 前端：`grep -rn "api/v1/admin" src/` 仅经 BFF/admin 服务封装；`/admin/users|teams|projects` 页面在 U11 已改 `PortalMigrated` 重定向（P3-d3 已删旧页面）。
- cron：`connector-sync` 仅调用 rag-go `POST /api/v1/connectors/sync-due`（不属于 `/api/v1/admin/*`）。
- 结论：生产 `RAG_GO_ADMIN_ROUTES=minimal`（`helm/values.yaml` 默认，`values-aiwust` 未覆盖）下 rag-go `/api/v1/admin/*` 仅剩 login/auth/logout + `DELETE /users/{email}`；`full` 实现（users 写/variables/configs/environments/services/旧 sandbox）仍在代码中但未挂载，删除前置 = U6 offboarding 上产 + 各域对拍通过（**未达成**）→ R6-P3R-04。

## 7. 切流开关矩阵（发版窗口操作；本批未切流）

`deploy/k8s/agentui.yaml` `RAG_GO_RULES`：把下列条目的上游从 `http://intellect-rag.intellect.svc.cluster.local/intellect-kb` 改为 `http://intellect-rag.intellect.svc.cluster.local/intellect-kb/kb/admin`（门面 `/kb/admin/` 服务令牌腿 → kb-platform，`INTELLECT_BASE_PATH` 剥前缀；BFF 已注入 `X-Intellect-User/Tenant/Role/Team/Project` + `BFF_RAG_SERVICE_TOKEN`）：

| 域 | RAG_GO_RULES 前缀 | 备注 |
|---|---|---|
| 系统运行配置 | `/api/v1/system/storage/config`、`/api/v1/system/stats`、`/api/v1/system/status`、`/api/v1/system/oceanbase/status`、`/api/v1/system/app/permissions` | `/api/v1/system/{ping,version,healthz,config}` 保持 rag-go（引擎探针） |
| 聊天渠道 | `/api/v1/chat-channels` | |
| 连接器 | `/api/v1/connectors` | OAuth 回调（facade 白名单 regex 直指 rag-go）不受影响；`connectors/sync-due` 的 K8s CronJob 仍直打 rag-go |
| Langfuse | `/api/v1/langfuse` | 需 `KB_PLATFORM_LANGFUSE_ALLOW_PRIVATE` 只在自建私网 Langfuse 时开 |
| 模型中心 | `/api/v1/providers`、`/api/v1/models`、`/api/v1/users/me/models`（新增更长前缀规则覆盖 `/api/v1/users` 到 rag-go 的分配） | 执行验证类路由由 kb-app 代理回 rag-go；共享表读写同一份 |

回滚：把对应前缀改回原值并滚动 agentui Pod（数据无迁移、无破坏）。观测：先灰度单域（建议顺序 b1→b3→a4→c→b2），逐域对拍（形态/错误码/列表头）+ 24h 观察后再切下一域；`KB_PLATFORM_MEM_ADMIN_STRICT` / `MEM_ADMIN_KEY` 按 P3-a5 手册同窗执行。

## 8. 门禁复跑记录

- kb-app：`bash scripts/go-gate.sh` → **rc=0 全绿**（gofmt / go mod tidy / go build / go vet / go test ./... / admin-v2+platform-v2 契约对拍 / 分层与结构 / 存量计数 114/77 未增长 / golangci-lint 0 issues / race 9 包）
- rag-go：`CGO_ENABLED=0 go test ./internal/httpapi` → **ok 23.5s（rc=0）**；`golangci-lint ./internal/httpapi` → **0 issues**
- agentui：`npm run type-check` → rc=0；`npx jest src/pages/portal/__tests__/{migrated,portal-route-redirects}.test.tsx` → 2 套件 14 用例 PASS
- helm：`bash tests/e2e-tests/scripts/model-gateway-helm-assert.sh` → SUMMARY pass=22 fail=0 + 4 例 fail-fast PASS

## 9. 受限注记（R6）

| # | 注记 |
|---|---|
| R6-P3R-01 | **未发版/未切流**：本批代码未发版（kb-app/rag 镜像随下一列车；agentui 改动随下次发版）；切流按 §7 开关矩阵在窗口执行。 |
| R6-P3R-02 | **P3-a5 为部署/运营项**：手册已写，`MEM_ADMIN_KEY` 集群注入与 mem admin 严格态未在真实集群执行（`R4` 无集群写）。 |
| R6-P3R-03 | **代理腿依赖 `KB_RAG_API_BASE`**：连接器执行腿/模型验证腿走 `KB_RAG_API_BASE`（生产已配 `http://intellect-rag-rag-go...:9382`）；未配时这些路由回 503 + code 102（诚实失败），CRUD 不受影响。 |
| R6-P3R-04 | **P3-d1 未删 full 实现**：前置（U6 offboarding 上产 + 各域对拍通过）未达成；生产 `RAG_GO_ADMIN_ROUTES=minimal` 已使旧端点 404。 |
| R6-P3R-05 | **Langfuse `secret_key` 不回显**：偏离 rag-go（其 GET/POST/PUT 回显明文），按计划 P3-b3「不返回明文」执行；`public_key/host/project_*` 照常返回。 |
| R6-P3R-06 | **P3-c1 部分执行腿为代理**：`POST /providers/{name}/connection`、`POST /providers/{name}/instances`（凭据校验型创建）、`POST …/models/*`（chat 探针）、`POST /providers/{name}/models`（远端模型列表）由 kb-app 代理至 rag-go；A 组 CRUD 与 models/default/users-me 为直写共享表。 |
| R6-P3R-07 | **P3-a4 路径命名**：细化方案写作 `admin/system/*`，实现挂 `/api/v1/system/*`（与 rag-go 既有消费路径一致，对拍/切流所需）；无 `admin/system/*` 别名。 |
| R6-P3R-08 | **P3-c3 默认模型为裸模型名**：helm 派生值为 `modelGateway.*.model` 原文（如 `Qwen3-14B`），不含 `@factory` 后缀；旧 `service_conf user_default_llm.default_models` 里的 `@factory` 形态仍可被显式 `KB_PLATFORM_DEFAULT_*` 覆盖；发版前须确认新建用户默认模型解析在 rag-go 侧可用（`splitModelID` 支持裸名）。 |
| R6-P3R-09 | **P3-d3 删历史用例**：`tests/e2e-tests/cases/b6d-g12-g13/g13-join-project.test.tsx` 随其被测页面（setting-team）一并删除；该资产属于已下线路由的旧用例。 |
| R6-P3R-10 | **连接器 `connectors` POST 远端列表与 `providers` POST 远端列表**：kb-app 侧 GET 列表为静态目录（不含 rag-go 的 live remote leg）；需要 live 列表的调用走 POST（代理）。 |

## 10. 九步闭环声明

步骤 1 调研（`outline/kbapp-phase3-remaining-recon.md`，现状/缺口/设计/偏差）；步骤 2/3 手册↔代码检视并入 outline §2/§3 与细化方案；步骤 4 用例 `cases/kbapp-phase3-remaining/TC-PHASE3R.md`（31 条）；步骤 5 缺口编号 F-P3R-01..12 见 spec；步骤 6 实现落地（kb-app/rag-go/agentui/helm）；步骤 7 构建/vet/gofmt/门禁；步骤 8 回归（见 §3/§8）；步骤 9 文档/报告/记忆更新。未发版、切流与 P3-d1 前置见 R6-P3R-01/02/04。

## 11. 提交位（2027-01-01）

- kb-app：`1497c28`（main=simon，含合并 origin/main 503ee2e；功能提交 `c171163`）
- rag-go：`87fe2555d`（main；补齐 `5503e8a19` 已删 `plugin_routes.go` 的注册清理，修复该提交的编译断裂）
- agentui：`a9032e9a`（main=simon；P3-d3 删码 + 九步资产 + 细化方案状态）
- 注：rag 仓库的 `git rm plugin_routes.go` 在共享工作区被并行会话提交 `5503e8a19` 一并带入（未带注册清理）；本批 `87fe2555d` 补全并验证 `CGO_ENABLED=0 go build ./...` 与 httpapi 测试全绿（记录在案，避免后续误判）。

## 12. 追加（2027-01-01）：§7 开关矩阵被环境变量收口取代

- 依据用户指令「根据上面的分析，完善代码，删除这两个环境变量」，`RAG_GO_RULES` 与 `KB_RAG_API_BASE` 已退役：
  - §7 里的 BFF `RAG_GO_RULES` 管理面切流开关 → 改由 kb-app 门面 `facade.kbManagementPathRegex` 承担（`helm/values-aiwust.yaml` + `helm/templates/facade-configmap.yaml`）；回滚=从该 regex 删前缀/回滚镜像。
  - kb-app 出站 rag-go 基址 `KB_RAG_API_BASE` → 改由既有 `KB_RAG_SHELL_URL` 导入（values 同值替换；`config.RagAPIBase` 回落链 `KB_RAG_SHELL_URL` → `KB_OFFBOARD_RAG_URL` → catalog rag 实例）。
- 详见 `tests/e2e-tests/reports/REPORT-rag-env-consolidation-2027-01-01.md`。
