# Phase 3–4 实施细化方案（P3-a–d + Phase 4 U18–U22，v1.0，2027-01-01）

- 依据：`docs/kb-app-management-consolidation-plan-2027-01-01.md` v1.5 §3.5 / §4 / §6.3（D1–D10）/ §7.6.6；`docs/ADR-D5-model-source-2027-01-01.md`（模型真源 ADR）。
- 目标：把「其余业务管理面迁 kb-app」（Phase 3）与「收口与加固」（Phase 4）细化为可执行工作包（WP）：每项含目标接口、实现形态（A=kb-app 自持数据 / B=kb-app 管理 API 适配器指向引擎）、开关、验收、依赖、工期与回滚。
- 状态标记：✅ 本批已落地并推送；📋 下一批实施（明细已冻结）；🧭 设计/运营项。

## 1. 原则与硬约束

1. **不造第四套源**：模型配置唯一管理真源 = RAG DB 模型中心 4 表（ADR-D5）；其余域按域迁移时也遵循「kb-app 拥有管理 API 与配置存储/编排，引擎保留执行/数据面」。
2. **每域独立灰度**：开关在 BFF 路由层（`RAG_GO_RULES`）或 kb-app 配置；旧端点关闭前必须先对拍（返回形状/错误码）。
3. **审计**：管理写操作统一走 kb-app adminaudit（`/api/v1/admin/*` 组已挂 audit tee）或域内审计日志。
4. **回滚**：默认保持旧路径；每域「关闭开关/回退镜像」即可回滚，数据不破坏。
5. **范围边界（D1）**：数据面（datasets/documents/chunks/retrieval/chats/files/workspace/folders/searchbots/chat）不迁，仅管理/配置面。

## 2. 现状基线（2027-01-01）

- kb-app 已有：admin 域（services/configs/environments/variables/sandbox/log_levels）、platform（ping/models/capabilities/queue/reports）、adminkb 执行面（`/api/v1/admin/kb/{types,executions}`，Bearer-only）、adminuser（/users*、KB 入口 key）、adminfileshare、adminservice、memory 用户面（20 路由）+ 部分 admin 路由、searchapp、agentflow、tenantapi、profile、offboard、identity。
- rag-go 仍持有管理面：`/api/v1/admin/*`（users 级联/变量/配置/环境/服务/sandbox）、`/api/v1/providers*`、`/api/v1/models*`、`/api/v1/connectors*`、`/api/v1/chat-channels*`、`/api/v1/langfuse/api-key`、`/api/v1/system/*`（config/status/stats/log/storage-config/oceanbase/app-permissions）、`/api/v1/tasks/{id}/cancel`。
- BFF：`RAG_GO_RULES` 27 前缀把绝大多数 `/api/v1/*` 指向 rag-go 或 kb-platform 门面；管理面（`/api/v1/admin/*`）由 BFF `admin-users.ts` 分流（kb-app / rag / Flask）。
- uid：`appContractRegistry` 内置 `ai-devops`/`aistack` 契约；`kb-app` 契约本批已登记（U18 前置）。

## 3. 工作包（WP）明细

### P3-a 低耦合（kb-app，估算 2–3 天）

| WP | 内容 | 形态 | 接口/实现 | 开关/灰度 | 验收 | 状态 |
|---|---|---|---|---|---|---|
| **P3-a1** 记忆管理缺口 | kb-app `internal/memory` 补 3 条 mem admin 缺口路由（转发 mem-server） | B | `DELETE /api/v1/admin/messages/{memory_id}/forgotten?tenant_id=`（→ mem `PurgeForgotten`，返回 `{purged}`）；`GET /api/v1/admin/tasks?tenant_id=&memory_id=&state=&limit=&offset=`（items/total + X-Total-Count）；`GET /api/v1/admin/tasks/{task_id}`（404→404 业务码）；沿用 `memAdminAuth` | 无新开关；mem-server 侧保留同路由（内网/服务令牌） | 单测 3 例（转发路径/查询参数/信封与 404 映射）PASS | ✅ 本批（`internal/memory/{routes,handler}.go` + `admin_tasks_test.go`） |
| **P3-a2** `MEM_ADMIN_KEY` 接线 | `MemAdminKey()` 链 `KB_MEM_ADMIN_KEY` → `MEM_ADMIN_KEY`（与 mem-server 同名可单配）；kb-app 入站 admin 门控接受独立管理钥匙（`AdminAPIKey` 或 `MemAdminKey` 任一）；两者皆空维持 Python parity / `KB_PLATFORM_MEM_ADMIN_STRICT=1` 503 | B | `internal/memory/client.go`、`handler.go` | `MEM_ADMIN_KEY`（或 `KB_MEM_ADMIN_KEY`）两侧同值；启用后 mem admin 面可收内网 | 单测：专用钥匙入站 401→200、优先级 `KB_MEM_ADMIN_KEY` 胜出、回落 `MEM_ADMIN_KEY`；既有 `TestAdminPathUsesDedicatedKey`/`TestAdminGateCoversEveryOutboundKey` 保持绿 | ✅ 本批 |
| **P3-a3** 任务取消接 adminkb | `adminkb` 增 `cancel` 操作（rag）：`POST /api/v1/admin/kb/executions {"type":"rag","operation":"cancel","params":{"task_id","tenant_id","user_id"}}` → rag `POST /api/v1/tasks/{task_id}/cancel`（代租户身份头）→ Execution `state=canceled`；404→ErrNotFound(40401)、4xx→ErrRejected、5xx→ErrUnavailable | B | `internal/adminkb/{handler,rag_adapter}.go` | 无新开关（`allowedOperations["rag"]` 增 cancel） | 单测：取消成功 202/canceled + 请求路径断言；缺 task_id 400；上游 404→404/40401 | ✅ 本批 |
| **P3-a4** 系统运行配置补齐 | kb-app admin 域扩展：`GET/PUT /api/v1/admin/system/storage/config`、`GET /api/v1/admin/system/stats`、`GET /api/v1/admin/system/status`、`GET /api/v1/admin/system/oceanbase/status`、`GET /api/v1/admin/system/app/permissions`（读写 service_conf / 调 rag 内部只读） | A/B | kb-app 新 handler（`internal/admin` 扩展）；rag 旧路由 `/api/v1/system/config/log|storage/config|oceanbase/status|stats|status` 管理端退役或内部化；进程探针（/live /readyz /healthz /status）保留在引擎 | 灰度开关：`RAG_GO_RULES` 管理端前缀切 kb-app；回滚=改回 rag | 管理页全部走 kb-app；rag 旧管理端点 404/内部化；配置保存生效回归 | ✅ 本批（实现挂既有 `/api/v1/system/*` 路径；R6-P3R-07） |
| **P3-a5** mem admin 面收内网 | 部署/网络策略：kb-app 为唯一管理入口；mem-server `/api/v1/admin/*` 仅内网可达 + `MEM_ADMIN_KEY` 服务令牌 | 运营 | NetworkPolicy/Service 收敛 + Secret 同值 | 无 | 外网探测 mem admin 不可达；kb-app 代理链正常 | 🧭 手册已成文（`docs/2027-01-01-mem-admin-internalization-runbook.md`；部署执行待窗口） |

### P3-b 中等（kb-app 新域，估算 3–5 天）

| WP | 内容 | 形态 | 接口/实现 | 开关/灰度 | 验收 | 状态 |
|---|---|---|---|---|---|---|
| **P3-b1** 聊天渠道 | kb-app `internal/chatchannel`：配置表（kb_chat_channel）+ CRUD + `/runtime` 运行时适配（调 rag-go 内部运行时接口） | A（配置）/B（运行时） | `GET/POST/PUT/DELETE /api/v1/chat-channels*`、`GET /api/v1/chat-channels/{id}/runtime`；rag-go 保留 chat-channel 运行时执行 | BFF 前缀 `RAG_GO_RULES` `/api/v1/chat-channels` 由 rag-go 切 kb-platform；回滚=切回 | 渠道页 CRUD + runtime 200 全链回归；对拍新旧返回 | ✅ 本批（直写共享 `chat_channel` 表；runtime 对拍） |
| **P3-b2** 数据源连接器 | kb-app `internal/connectors`：配置/调度/日志表 + CRUD + logs + test/rebuild/sync；OAuth start/result/callback 公共路由（门面白名单）；rag worker 执行同步（内部接口） | A（配置/调度）/B（执行） | `/api/v1/connectors*` 17 条；cron `sync-due` 改指 kb-app 内部端点（消费方盘点 R-P1-08：K8s CronJob、BFF 前缀、前端、文档） | 灰度：connectors 前缀切 kb-platform；cron 双跑窗口；回滚=前缀改回 rag | CRUD/同步/OAuth 全链回归；cron 无停摆；旧端点对拍 | ✅ 本批（6 配置面直写共享表 + 11 执行腿代理回 rag-go；cron 仍直打 rag-go） |
| **P3-b3** Langfuse 凭据 | kb-app `internal/langfuse`：租户集成配置（表或共享配置）+ 凭据保存/删除/读取（不返回明文）；rag 任务上报读取 | A | `GET/POST/DELETE /api/v1/langfuse/api-key`（kb-app） | 前缀切 kb-app | 凭据保存/删除/生效回归；日志脱敏 | ✅ 本批（共享 `tenant_langfuse`；SSRF 守卫；secret 不回显 R6-P3R-05） |

### P3-c 模型配置（高耦合，D5 ADR 门控已解，估算 3–5 天）

| WP | 内容 | 实现（按 ADR-D5） | 开关/灰度 | 验收 | 状态 |
|---|---|---|---|---|---|
| **P3-c1** kb-app 模型中心管理适配层 | 新增 `internal/modelcenter`：读写 **RAG DB 模型中心 4 表**（`tenant_model_provider`/`tenant_model_instance`/`tenant_model`/`tenant_llm`）｜**不建新表**；提供 `GET/POST/PUT/DELETE /api/v1/providers*`、`GET /api/v1/models`、`GET/PATCH /api/v1/models/default`、`GET/PATCH /api/v1/users/me/models`；模型名/维度默认值取 `modelGateway.*` 值块（`internal/config/modeldefaults`），与 kb-model-gateway 同源 | 形态 B 先行（适配层读 RAG DB/内部接口）→ 形态 A 收数据（表本就在 RAG DB，共享连接） | 开关：BFF 前缀 `/api/v1/providers`、`/api/v1/models`（…/users/me/models 用户面）切 kb-platform；回滚=切回 rag-go | 对拍：`/providers*`、`/models*`、`/models/default`、`/users/me/models` 返回形状/错误码一致；模型页/默认模型/连接测试回归；rag-go embedding/rerank/chat 实调不回归；**无第四套模型源** | ✅ 本批（共享 4 表直写直读；验证类 4 腿代理回 rag-go，R6-P3R-06） |
| **P3-c2** 连接测试 | `/providers/{name}/connection` 探活经 kb-app 适配器 → rag-go 内部探活或直连供应商（SSRF 守卫/超时） | B | 同上前缀 | 连接测试成功/失败/超时三态回归 | ✅ 本批（kb-app 代理至 rag-go 探活） |
| **P3-c3** 模型网关值块对齐 | 确认 `modelGateway`（team/embedded/external）与 `modeldefaults` 取值单点派生；文档化切换手册（kb-model-gateway 手册已有） | 配置 | — | 三模式 chart 渲染断言既有测试保持绿 | ✅ 本批（helm `env.yaml` 派生 `KB_PLATFORM_DEFAULT_*_MDL`；assert 增 MGW-23 全 PASS） |

### P3-d 退役（清理，估算 1–2 天）

| WP | 内容 | 前置/验收 | 状态 |
|---|---|---|---|
| **P3-d1** rag `/api/v1/admin/*` 旧面退役 | 删除/内部化：users 级联（已由 U6 offboard 内部端点替代，控制台 DELETE 亦可保留内部化）、variables/configs/environments/services/sandbox 旧实现；`/api/v1/admin/version|log_levels` rag 本就不存在 | 前置：U6 offboarding 已上产 + 各域对拍通过 + BFF/前端/cron 零引用 grep 清单；验收：旧端点 404，管理面功能全走 kb-app；回滚=镜像版本 | 📋 盘点完成；生产 `RAG_GO_ADMIN_ROUTES=minimal` 即退役态；full 实现删除待前置（R6-P3R-04） |
| **P3-d2** 插件工具列表退役 | 恒空且无消费者，直接删除，不迁 | grep 零引用；测试/文档更新 | ✅ 本批（删 `plugin_routes.go` + 测试改 404 + parity 文档 §15） |
| **P3-d3** legacy 死代码清理 | agentui 旧页面组件（`pages/admin/{users,user-detail,teams,projects}`、`pages/user-setting/setting-team/*`，U11 后已不挂路由）；kb-app/rag 旧适配器与注释清理 | `tsc`/jest/`go test` 全绿；路由台账更新 | ✅ 本批（删 10 源文件 + 1 历史用例；color-token 基线 prune） |

### Phase 4 收口与加固（U18–U22）

| WP | 内容 | 实现/依赖 | 验收 | 状态 |
|---|---|---|---|---|
| **U18-a** uid 登记 kb-app 应用契约与平台档权限点（R-P2-05） | uid `appContractRegistry` 增 `kb-app` 契约：`platform-admin`（平台管理员，platform 档不可直授，IdP Role 壳 `kb-app-platform-admin`）、`ops-read`（运维只读，platform 档） | `intellect-uid/internal/app/preflight_app.go` + 测试 | `GET /api/app-contracts` 返回 kb-app 契约（3 契约排序 ai-devops/aistack/kb-app）；`TestListAppContracts`/`TestAppContractRegistry_AllContractsValid` 通过 | ✅ 本批 |
| **U18-b** kb-app 运维管理身份接 UID 应用权限（D7） | kb-app admin 中间件双通道：legacy 超管会话 ∨ (uid 断言通道 + 权限点 `kb-app:platform-admin` / `ops-read`)；门户运维页按权限点门控；`KB_LEGACY_ADMIN_SESSION` 开关（默认 true=保留 break-glass，生产改 false 后仅断言通道） | kb-app `internal/admin`/`internal/userauth` + agentui 门户；依赖 U18-a | 断言通道调用 `/api/v1/admin/*` 200（持权限点）/403（无）；legacy 会话开关关闭后会话 401；审计 actor 统一 | ✅ 2027-01-01（§13） |
| **U19** 退役 `KB_IDENTITY_MODE=local` sync-back 路径 | `KB_IDENTITY_UID_SYNC_BACK` 默认 false、代码标 deprecated；uid 成为唯一组织写源；保留 break-glass 本地管理员（`KB_BREAK_GLASS_ADMIN` 文档与开关） | kb-app `internal/identity`/`syncback` + 文档 | 默认路径零 sync-back；文档更新；现存 local 模式部署迁移说明 | ✅ 2027-01-01（§13） |
| **U20** UID 门户 API-only 页面补齐 | 人员状态（left/suspended）、claim-idp、external-identity、项目关闭、黑名单、转移负责人、outbox 批量重试等页面（后端 API 已有） | agentui `src/pages/portal/*`（复用 uid api 服务） | 每页真实 UI + 单测/走查；权限门控正确 | ✅ 2027-01-01（§13） |
| **U21** 文档与台账更新 | `kbplatform-cutover-manual-2026-12-11.md`（`/api/v1/users` 归属）、`e5-route-equivalence-ledger`、`admin` 路由表、AgentUI 路由表、i18n 文案、`docs/` 索引；本方案 v1.6 收口 | 各仓 docs | 文档间口径一致、链接可达 | ✅ 2027-01-01（§13） |
| **U22** 观测与告警 | 迁移域错误率/延迟面板；offboarding 清理成功/失败告警（`kb_offboard_queue.attempts/last_error` 暴露状态端点/日志指标）；reconcile 报告周期留痕 | kb-app（新增 `GET /internal/v1/offboard/queue?status=pending` 只读状态端点 + 日志指标）+ Grafana/告警规则（部署侧） | 队列积压/pending attempts 可观测；告警规则文档化；24h 无积压 | ✅ 端点+日志指标（前批）+ ✅ 2027-01-01 部署侧（§13：metrics 端点 + Grafana/PrometheusRule/README + reconcile 周期留痕） |

## 4. 实施顺序与依赖

```
(本批已完成) P3-a1 → P3-a2 → P3-a3 → U18-a
                 │
下一批波次 1：P3-a4（系统运行配置）→ P3-a5（mem admin 内网）→ U22（队列状态端点/告警）
下一批波次 2：P3-b1（聊天渠道）→ P3-b3（Langfuse）→ P3-b2（连接器，含 cron 消费方盘点）
下一批波次 3：P3-c1/c2（模型中心适配层 + 连接测试）→ P3-c3
下一批波次 4：P3-d1/d2/d3（退役 + 死代码清理，前置=U6 上产 + 各域对拍）
并行：U18-b（kb-app admin 双通道）→ U19 → U20 → U21 收口
```

- 硬依赖：P3-d1 必须在 U6 offboarding 上线 + **所有域对拍通过**后；P3-c 必须遵循 ADR-D5（无第四套源）；U18-b 依赖 U18-a（本批已落）。
- 每波次发布窗口：四仓同 tag 列车（kb-app/rag/dsl/mem）+ agentui 发版；每域自带开关与回滚。

## 5. 开关与回滚矩阵

> 2027-01-01 追加：`RAG_GO_RULES` 已于本日退役（BFF/Vite/nginx 静态化，管理面路由改由 kb-app 门面 `facade.kbManagementPathRegex` 承担）；`KB_RAG_API_BASE` 退役（出站 rag-go 基址由既有 `KB_RAG_SHELL_URL` 导入）。下表“RAG_GO_RULES 前缀”各行按同义改读为「门面 `kbManagementPathRegex` 管理面前缀」（回滚=从 regex 删前缀并滚动 combined）。详见 §10。

| 域 | 开关 | 默认 | 回滚方式 |
|---|---|---|---|
| 模型配置（P3-c） | BFF `RAG_GO_RULES` prefix `/api/v1/providers`、`/api/v1/models` → kb-platform | 现网 rag-go | 改回 rag-go 前缀 + 滚动 Pod |
| 聊天渠道（P3-b1） | `RAG_GO_RULES` `/api/v1/chat-channels` | rag-go | 同上 |
| 连接器（P3-b2） | `RAG_GO_RULES` `/api/v1/connectors` + CronJob 目标 | rag-go | 同上 + CronJob 改回 |
| Langfuse（P3-b3） | `RAG_GO_RULES` `/api/v1/langfuse` | rag-go | 同上 |
| 系统运行配置（P3-a4） | `RAG_GO_RULES` 管理端前缀 + kb-app 开关 | rag-go | 同上 |
| mem admin 钥匙（P3-a2） | `MEM_ADMIN_KEY`/`KB_MEM_ADMIN_KEY`（两侧同值） | 旧姿态（业务钥匙） | 清空钥匙恢复旧姿态 |
| 运维管理身份（U18-b） | kb-app `KB_LEGACY_ADMIN_SESSION`（默认 true） | legacy 会话 | 置 true 恢复 |
| offboarding（Phase 2） | `KB_OFFBOARD_ENABLED`（默认 false） | off | 置 false / 队列保留 |
| 身份写面冻结（Phase 2） | `KB_LEGACY_IDENTITY_ADMIN`（默认 true） | 不冻结 | 置 true |

## 6. 验收用例矩阵（每域统一 + 专属）

| 编号 | 域 | 场景 | 期望 |
|---|---|---|---|
| AC-MIG-01 | 通用 | 新旧返回对拍（成功/错误码/分页头） | 形状一致（允许新增字段向后兼容） |
| AC-MIG-02 | 通用 | 前端回归（页面 CRUD + 权限门控） | 全链通过 |
| AC-MIG-03 | 通用 | 旧端点关闭 | 404/内部化；零外部调用方 |
| AC-MIG-04 | 通用 | 回滚开关 | 切回旧路后功能恢复，数据无损 |
| AC-MIG-05 | 通用 | 审计/日志 | 写操作有审计行；日志脱敏 |
| AC-P3A-01 | P3-a | mem forgotten purge / tasks list/get 代理 | 转发路径/查询/信封/404 映射对拍 |
| AC-P3A-02 | P3-a | MEM_ADMIN_KEY 两侧同值/单配 | 入站 401→200；未配保持旧态 |
| AC-P3A-03 | P3-a | rag 任务取消 | Execution state=canceled；404/4xx 映射 |
| AC-P3C-01 | P3-c | 模型配置管理 API | 读写同一组 RAG DB 表；无新表；模型页回归 |
| AC-P4-01 | U18 | uid 应用目录含 kb-app 契约（platform-admin/ops-read） | `GET /api/app-contracts` 返回；platform 档不可直授 |
| AC-P4-02 | U18 | 断言通道 + 权限点访问 kb-app admin | 持点 200 / 无点 403；legacy 开关关闭后会话 401 |
| AC-P4-03 | U22 | offboard 队列状态可观测 | pending/attempts/last_error 可查/告警 |

## 7. 风险登记

| 风险 | 影响 | 缓解 |
|---|---|---|
| 模型域产生第四套源 | 模型选择/默认模型不一致 | ADR-D5 硬约束：只读写 RAG DB 模型中心表；模型默认值取 modelGateway 值块；评审门禁 |
| 连接器 cron 消费方遗漏 | 同步停摆/404 | 每域先做消费方盘点（R-P1-08），双跑窗口，灰度前缀 |
| rag `/api/v1/admin/*` 退役过早 | 管理面断链 | 前置=U6 上产 + 各域对拍 + 零引用 grep；回滚=镜像 |
| legacy 会话关闭导致运维不可登录 | 运维锁死 | `KB_LEGACY_ADMIN_SESSION` 保留 break-glass；先双通道验证再关 |
| 断言通道权限点命名分歧 | 授权错配 | 契约单一源（uid `appContractRegistry`）；`kb-app:<perm>` 约定写入文档 |
| mem admin 面内网收敛遗漏调用方 | 管理功能 500 | 先接线 MEM_ADMIN_KEY + kb-app 代理，再收内网；探测矩阵验证 |

## 8. 本批落地状态（2027-01-01）

- ✅ **P3-a1**：kb-app `internal/memory` 3 条 mem admin 缺口路由（forgotten/tasks list/tasks get）+ 测试（`admin_tasks_test.go`）。
- ✅ **P3-a2**：`MemAdminKey` 链 `KB_MEM_ADMIN_KEY`→`MEM_ADMIN_KEY`；入站 admin 门控接受独立管理钥匙 + 测试。
- ✅ **P3-a3**：`adminkb` rag `cancel` 操作 + `RagAdapter.submitCancel` + 测试（202/canceled、缺 task_id 400、上游 404→404/40401）。
- ✅ **U18-a**：uid `appContractRegistry` `kb-app` 契约（platform-admin / ops-read，platform 档非直授）+ 测试更新（3 契约）。
- ✅ 其余 WP 已按本文件 §4 波次在 2027-01-01「Phase 3 其余工作包」批落地（除 P3-a5 部署执行、P3-d1 full 删码前置；见 §9 与 REPORT-phase3-remaining-2027-01-01.md）。

## 9. Phase 3 其余工作包落地（2027-01-01，本批）

- 依据：用户指令「调用九步交付技能细化方案并实施：Phase 3 其余工作包（细化方案 §3）」；九步资产 `tests/e2e-tests/{outline/kbapp-phase3-remaining-recon.md,cases/kbapp-phase3-remaining/TC-PHASE3R.md,spec/kbapp-phase3-remaining-spec.md,reports/REPORT-phase3-remaining-2027-01-01.md}`。
- 形态：**kb-app 管理面直写共享表（chat_channel / connector+sync_logs / tenant_langfuse / tenant_model_*，不建新表）+ 引擎保留执行验证腿（kb-app 以 `KB_RAG_API_BASE` + `svctoken` 通道代理回 rag-go）**；切流开关 = BFF `RAG_GO_RULES` 前缀指到门面 `/kb/admin` 腿（回滚=改回）。
- 已落地（代码）：P3-a4 `internal/adminsystem`（6 路由挂 `/api/v1/system/*`）；P3-b1 `internal/chatchannel`（6 路由）；P3-b2 `internal/connectors`（6 配置面 + 11 执行腿代理）；P3-b3 `internal/langfuse`（4 路由 + SSRF 守卫 + 不回显）；P3-c1/c2 `internal/modelcenter`（providers/instances/models CRUD + models/default + users/me/models 直写共享表；connection/instances POST/chat probe/remote models 代理）；P3-c3 helm `env.yaml` 派生 `KB_PLATFORM_DEFAULT_{CHAT,EMBEDDING,RERANK}_MDL` + MGW-23；P3-d2 rag 删 `plugin_routes.go`（测试改 404）；P3-d3 agentui 删 10 个 legacy 源文件 + 历史用例 + color-token 基线 prune；U22 `GET /internal/v1/offboard/queue` + Drain 日志指标。
- 部署项/待前置：P3-a5 运维手册已成文（`kb-app docs/2027-01-01-mem-admin-internalization-runbook.md`，`MEM_ADMIN_KEY` 两侧注入待窗口）；P3-d1 生产 `RAG_GO_ADMIN_ROUTES=minimal` 即退役态，full 实现删除待 U6 上产+对拍。
- 开关矩阵（发版窗口）：见 `REPORT-phase3-remaining-2027-01-01.md` §7（逐域前缀 → `/intellect-kb/kb/admin`；先 b1→b3→a4→c→b2 单域灰度；`/api/v1/system/{ping,version,healthz,config}` 保留 rag-go；OAuth 回调仍由门面白名单直指 rag-go）。
- 本批偏差/R6：`REPORT-phase3-remaining-2027-01-01.md` §9（R6-P3R-01..10；未发版未切流、代理腿依赖 `KB_RAG_API_BASE`、P3-c3 裸模型名形态、Langfuse 不回显等）。

## 10. 环境变量收口（`RAG_GO_RULES` + `KB_RAG_API_BASE` 退役，2027-01-01）

- 分析结论（代码+生产核对）：`RAG_GO_RULES` 生产 32 条规则上游全部同一门面 origin（= `INTELLECT_RAG_URL` = 租户 rag endpoint）→ 路由 no-op，域级路由在 kb-app 门面 location；`KB_RAG_API_BASE` 为 kb-app 出站直连 rag-go 基址且无回落链。
- agentui：`bff/src/utils/rag-base-url.ts` 单上游化；`vite.config.ts` 去 RULES 动态代理；`nginx/default.conf`/`nginx/source.conf` 静态分流（`/api/v1/auth`、`/api/v1/system/version` 直通 `RAG_API_UPSTREAM`，其余 `/api/v1/` 回环 BFF `/proxy/v1/`）；删 `docker/gen-go-split.sh` + entrypoint/Dockerfile 清理；`deploy/k8s/agentui.yaml` 删除 `RAG_GO_RULES` env。
- kb-app：`config.RagAPIBase` = `KB_RAG_SHELL_URL` → `KB_OFFBOARD_RAG_URL`（不再读 `KB_RAG_API_BASE`），server 侧空值再回落 catalog `kind=rag` 在线实例；`helm/values-aiwust.yaml` 用 `KB_RAG_SHELL_URL` 同值替换 `KB_RAG_API_BASE`，并新增 `facade.kbManagementPathRegex`；`helm/templates/facade-configmap.yaml` 新增管理面 regex location（OAuth callback 在更前，仍直连 rag-go）。
- 新增回归：agentui BFF vitest（1861 全绿）+ nginx -t/功能路由 11/11 + type-check rc=0；kb-app go-gate rc=0 + 新 helm 断言 `kb-management-facade-helm-assert.sh` 8/8 + 既有 rag-auth 7/7 / model-gateway 22+4 / kb-legs ALL PASS。
- 报告：`tests/e2e-tests/reports/REPORT-rag-env-consolidation-2027-01-01.md`（R6-ENV-01..08）。

## 11. 二轮收口（2027-01-01，`KB_RAG_SHELL_URL` + `KB_INTERNAL_BASE` 退役）

- `KB_INTERNAL_BASE`：env 读取删除，`InternalBaseURL` 固定 `http://127.0.0.1:9380` + `INTELLECT_BASE_PATH`（`memory/client.go` `internalTransportBase` 同）。
- `KB_RAG_SHELL_URL`：kb-app 出站 rag-go 默认改走门面回环内部腿 `{InternalBaseURL}/kb/internal/rag`（`helm/templates/facade-configmap.yaml` 新增 `location /kb/internal/rag/`：loopback-only + `_legacy_auth` + rewrite 剥前缀 → `facade.ragGoUpstream`）；`helm/values-aiwust.yaml` 删除 `KB_RAG_SHELL_URL`；`config.RagAPIBase` 链 = 显式覆盖 → internal 回环腿 → `KB_OFFBOARD_RAG_URL` → catalog；rag-go 地址仅存在于 chart `facade.ragGoUpstream`。
- 设计修正：「internal 模式直接走门面默认 location」不可行（`kbManagementPathRegex` 正则会拦截 `/api/v1/connectors|providers|models` 造成自环）→ 独立 `/kb/internal/rag/` 腿。
- 验证：kb-app 定向测试全绿 + go-gate rc=0；helm 断言 `kb-management-facade-helm-assert.sh` 11/11 + 既有 4 脚本全 PASS；渲染门面 nginx -t syntax ok；门面功能路由 10/10（mock 上游）。
- 详见 `REPORT-rag-env-consolidation-2027-01-01.md` §7（R6-ENV-09..12）。

## 12. 评审整改（2027-01-01，REVIEW-phase3-remaining-env）

- 用户令「根据评审意见修复代码，完善文档」；评审报告 `tests/e2e-tests/reports/REVIEW-phase3-remaining-env-2027-01-01.md` §5 为逐条权威处置（SEC-P3R-01..05 + QA-P3R-01..08 共 13 项全闭环）。
- 代码：kb-app `9b02d24`（新增 `internal/tenantrole`；adminsystem/chatchannel/langfuse/connectors/modelcenter 写面 `RequireAdmin`；connectors 去 `X-Intellect-Role` 头；门面两个正则直通 location 补 `{{ $authGate }}`；`RagAPIBaseFromInternal` + server `internalChannelReady` 回落；`confMu`/`checkWritable`/stats 102 无 data/日期校验；freq/timeout 边界；modelcenter 类型校验+`DeleteProviderCascade` 事务+拆 `handlers_models.go`/`store_tenant.go`；identity schema guard allowlist 追加 `tenantrole/role_test.go`）；agentui `3d8b2dc4`（BFF `forceServiceToken` 补身份头/服务令牌；nginx auth/wargame 段边界；新增 `tests/nginx-routes.test.sh` 28 断言 + bff workflow step）。
- 状态：§3 各 WP「权限门控」从「继承 rag-go parity（无角色门）」升级为「租户 owner/admin 门控」；`U18-b` 仍留 Phase 4（更细权限点）。
- 验证：kb-app `go-gate` rc=0（复跑）；BFF vitest 1861 PASS、type-check rc=0；helm 5 套全 PASS（管理面断言 12/12）；nginx-routes 28/0；门面 nginx -t + 功能路由 10/10。
- 未发版/未切流，随下一列车生效（R6-ENV-13..15）。


## 13. Phase 4 落地（2027-01-01，U18-b / U19 / U20 / U21 / U22 部署侧）

- 依据：用户指令「调用九步交付技能实施：二、Phase 4（未开工 4 项 + 1 部署侧）」；九步资产 `tests/e2e-tests/{outline/kbapp-phase4-recon.md,cases/kbapp-phase4/TC-PHASE4.md,spec/kbapp-phase4-spec.md,reports/REPORT-phase4-2027-01-01.md}`；手册 `docs/kbapp-phase4-manual.md`。
- **U18-b**（D7 双通道）：kb-app `internal/admin/dual.go`（`RequireLegacyAdminDual`/`RequireAdminSessionDual`/`UIDAdminPermission`：legacy 超管会话 ∨ uid 断言 + `app/kb-app:platform-admin` 全量 / `ops-read` 只读）+ `internal/uidperm`（M2M 权限点客户端：`GET /api/sync/app-permissions`，缓存 30s、401 重试、fail-closed）+ `internal/server/admin_dual_wiring.go` + `KB_LEGACY_ADMIN_SESSION`（`LegacyAdminSessionDisabled`）+ `/admin/v1` 审计 tee 移到认证之后（actor 统一=email）；uid 新端点 `GET /api/sync/app-permissions`（`AppPermissionsForSubject`，M2M `sync:read`，aud=调用应用）；agentui BFF `admin-users.ts` 附带 `X-UID-Assertion`（IdP 会话存在时）+ 门户运行维护 `kbApp` TAB（`src/pages/portal/kb-app-access.ts`，anyOf 权限点门控）；`/admin/*` 旧控制台保留 break-glass 登录。
- **U19**：`KB_IDENTITY_UID_SYNC_BACK` 标 deprecated（默认 false，显式 true 启动告警）；`KB_BREAK_GLASS_ADMIN`（`BreakGlassAdminDisabled`，默认启用；false → 跳过 `EnsureDefaultAdmin` + 拒绝 `POST /api/v1/admin/login`）；`docs/tenant-identity-ops-checklist` §1 订正 + §9 local→uid 迁移；`env-vars-inventory` 新增三键。
- **U20**：`services/uid/shared/{contract,resources}.ts` +8 类型/+10 方法；`person-detail.tsx` 状态变更 / claim-idp / 外部身份面板（3 弹窗）；`project-detail.tsx` 关闭 / 转移负责人 / 黑名单（4 弹窗）；`jobs.tsx` outbox 批量重试；i18n zh/en。
- **U21**：kb-app `docs/kbplatform-cutover-manual-2026-12-11.md` v2（路由归属权威）；rag `e5-route-equivalence-ledger` 冻结指针注记；agentui `docs/frontend-architecture.md` §5.5 UID 门户路由 + §20 文档索引。
- **U22 部署侧**：kb-app `internal/obs` + `GET /internal/v1/metrics`（服务令牌；HTTP 计数/时长 by surface；offboard queue 抓取；reconcile gauges）；`KB_RECONCILE_REPORT_INTERVAL` 周期只读报告 + `ReconcileSummary` 日志；`deploy/observability/kb-app-ops/`（PrometheusRule 5 告警 + Grafana 9 面板 + README）。
- 门禁：kb-app `go-gate` **rc=0**（lint 0、race 9 包、os_getenv 117/79 未增长、server.go 1424 行）；uid `internal/app`+`internal/api` 全绿；agentui type-check rc=0、BFF vitest 115 files/1863 PASS、portal jest 18 suites/243 PASS；Grafana JSON 校验通过。
- 提交位：kb-app `0a68ccb` + 合并 `b57ca86`（main=simon）；uid `1b30614` + 合并 `2495492`（main）；agentui `ef479459`（main=simon）；rag `83651a401`（main，docs）。
- R6：`REPORT-phase4-2027-01-01.md` §4（R6-P4-01..09：未发版、U18-b 生产前置、U20 遗留 API-only、旧控制台保留、sync-back 下版移除、U22 模板未 apply、测试边界、rag 仅 docs）。


## 14. Phase 4 评审整改（2027-01-01，REVIEW-phase4-2027-01-01）

- 用户令「根据评审意见修复代码，完善方案」；逐条权威处置见 `tests/e2e-tests/reports/REVIEW-phase4-2027-01-01.md` §5（P0=0/P1=0/P2×2/P3×15 → P2 全修、P3 修复 11/接受注记 4）。
- **P2**：SEC-P4-01 `ops-read` 改封闭只读路由白名单（`internal/admin/dual.go`：`version`/`log_levels`/`configs`/`services`/`services/{id}` 的 GET/HEAD；`users`、`users/{email}/keys`、`variables`、`environments`、`sandbox/*`、`kb/executions`、`files/shares`、`/admin/v1/*`、路径穿越、OPTIONS 均拒绝）；QA-P4-01 `AdminAuthorizedLayout` 接受 uid kb-app 权限点会话（探针 `/api/bff/uid/api/me`）+ 门户 `kbApp` 入口按 `IS_ENTERPRISE` 过滤 `monitoring`。
- **P3 代码修复**：uidperm `CheckRedirect` 拒绝重定向（SEC-P4-02）；负缓存 5s + uid 端点 `syncLimiter`（SEC-P4-03）；合成凭证 `IsSuperuser=false`/`AuthProvider=uid-assertion`（SEC-P4-05）；`isReadMethod` 去 OPTIONS（SEC-P4-07）；`project-detail` 人员加载条件含 `canTransferOwner`（QA-P4-02）；`legacyAdminLoginGate` 单测 + TC/REPORT 计数更正（QA-P4-03）；`RequireAdminSession` 复用 `authenticateAdminSession`（QA-P4-04）；obs 队列读取失败日志 + `kb_offboard_queue_scrape_failed` 指标 + `KbOffboardQueueScrapeFailed` 告警（QA-P4-05）；uid 权限端点 `subject` 通用参数 + `unified_id` 回退、kb-app 改发 `?subject=`（QA-P4-06）；补 `project-detail-u20`/`jobs-batch-retry`/`authorized-layout` 测试（QA-P4-08）；批量重试加确认弹窗（QA-P4-09）。
- **接受注记**：断言 jti 重放窗口（SEC-P4-04，写入手册）、`/admin/v1` 未认证审计 stdout 行（SEC-P4-06）、均值指标 `_sum/_count` 命名（QA-P4-07，README）、`isLoopbackHost` 重复（QA-P4-10）；`person-detail`/`project-detail` 文件拆分留后续批（QA-P4-08 部分）。
- 门禁：kb-app go-gate rc=0（整改后复跑，含合并后）；uid `internal/app`+`internal/api` 全绿；agentui type-check rc=0；jest（portal+admin layout+locales）全绿；BFF vitest 1863 全绿。
- 提交位：kb-app `955c5eb` + 合并 `2c310c3`（main=simon）；uid `93bdaa8`（main）；agentui `572d9cdd`（main=simon）。

## 15. Phase 4 评审第二轮整改（2027-01-01，REVIEW-phase4 §6）

- 用户再次令「根据评审意见修复代码，完善文档」→ 第一轮接受注记 4 项 + 文件拆分遗留全部修复：
  - **SEC-P4-04**：管理面断言通道启用 jti 一次性校验（`userauth.AssertionReplayCache` / `MemoryReplayCache` 90s/8192，空 jti 拒绝；`AuthenticateUIDAssertion` 重放→401；用户面保持原行为）。
  - **SEC-P4-06**：未认证/无权限管理面写请求记 stdout 日志（`admin auth: ...`，不进 JSONL）。
  - **QA-P4-07**：`kb_platform_http_request_duration_seconds` 升级为标准 histogram（11 桶 +Inf）；Grafana p95+均值；Rule p95>2s。
  - **QA-P4-10**：`internal/netutil.IsLoopbackHost` 共享（identity/uidperm 去重）。
  - **QA-P4-08**：person-detail 1780→1494（+person-detail-u20.tsx 325、person-detail-roles-dialog.tsx 161）；project-detail 1054→895（+project-detail-modals.tsx 267）。
- 门禁：kb-app go-gate rc=0；agentui type-check rc=0；受影响 jest 4 套件 17 例全绿；BFF 未改。
