# kbapp-phase3-remaining Spec（Phase 3 其余工作包，2027-01-01）

- 依据：`docs/phase3-4-implementation-plan-2027-01-01.md` §3/§4；`docs/ADR-D5-model-source-2027-01-01.md`；用户指令「调用九步交付技能细化方案并实施：Phase 3 其余工作包（细化方案 §3）」（作为本批 Spec 批准门通过）。
- 缺口清单与处置（详见 REPORT §2）：

| 编号 | WP | 缺口 | 处置 | 开关/默认 |
|---|---|---|---|---|
| F-P3R-01 | P3-a4 | kb-app 无系统运行配置端点（storage/config、stats、status、oceanbase、app permissions） | `internal/adminsystem` 6 路由挂 `/api/v1/system/*`（userauth 同通道；写本地覆盖 `local.service_conf.yaml`）；rag `/api/v1/system/{ping,version,healthz,config}` 保留为引擎探针 | 切流=`RAG_GO_RULES` `/api/v1/system/storage/config`、`/stats`、`/status`、`/oceanbase/status`、`/app/permissions` → kb-admin 腿 |
| F-P3R-02 | P3-a5 | mem admin 面未收内网（独立管理钥匙未入集群 Secret） | 部署/运营项：运维手册（同值 `MEM_ADMIN_KEY` 两侧注入/严格态/验收/回滚）`docs/2027-01-01-mem-admin-internalization-runbook.md` | `MEM_ADMIN_KEY`（两侧同名同值）；`KB_PLATFORM_MEM_ADMIN_STRICT` 可选 |
| F-P3R-03 | P3-b1 | 聊天渠道管理面仍在 rag-go | `internal/chatchannel` 6 路由（共享 `chat_channel` 表 + dialog 归属校验；runtime 对拍） | `RAG_GO_RULES` `/api/v1/chat-channels` 切 kb-app |
| F-P3R-04 | P3-b2 | 连接器管理面仍在 rag-go | `internal/connectors` CRUD/logs 直写共享 `connector`/`sync_logs`；执行腿（test/rebuild/sync/sync-due/OAuth）透明代理回 rag-go | `RAG_GO_RULES` `/api/v1/connectors` 切 kb-app（回滚=改回） |
| F-P3R-05 | P3-b3 | Langfuse 凭据点仍在 rag-go | `internal/langfuse` 4 路由（共享 `tenant_langfuse` 表；Basic auth 校验；SSRF 守卫；不回显 secret） | `RAG_GO_RULES` `/api/v1/langfuse` 切 kb-app；`KB_PLATFORM_LANGFUSE_ALLOW_PRIVATE`（默认关） |
| F-P3R-06 | P3-c1 | 模型中心管理面仍在 rag-go（ADR-D5 要求归 kb-app 适配层） | `internal/modelcenter`：providers/instances/models CRUD、models 列表、models/default、users/me/models 直读直写 RAG DB 模型中心表（无新表）；执行验证类腿代理回 rag-go | `RAG_GO_RULES` `/api/v1/providers`、`/api/v1/models`、`/api/v1/users/me/models` 切 kb-app |
| F-P3R-07 | P3-c2 | 连接测试仍在 rag-go | `POST /api/v1/providers/{name}/connection` kb-app 透明代理至 rag-go（同一身份 + 服务令牌通道） | 同 P3-c1 前缀 |
| F-P3R-08 | P3-c3 | kb-platform 默认模型名未接 modelGateway 值块 | helm `env.yaml` 由 `modelGateway.{chat,embedding,rerank}.model` 派生 `KB_PLATFORM_DEFAULT_*_MDL`（显式 env 优先）；assert 增 MGW-23 | 三模式同源；无新开关 |
| F-P3R-09 | P3-d1 | rag `/api/v1/admin/*` full 实现未删 | 消费方盘点 + 生产 `RAG_GO_ADMIN_ROUTES=minimal` 已为退役态；full 实现删除待前置（U6 上产+对拍）→ R6-P3R-04 | 生产 minimal（已有） |
| F-P3R-10 | P3-d2 | `GET /api/v1/plugin/tools` 恒空无消费 | rag-go 删除 `plugin_routes.go` + 注册 + 测试改 404（`TestPluginToolsRetired`）；文档登记 §15 | — |
| F-P3R-11 | P3-d3 | agentui legacy 死页面（`pages/admin/{users,user-detail,teams,projects}`、`pages/user-setting/setting-team/*`）+ 历史用例 | 删除 10 个源文件 + 1 个历史用例；`color-token-baseline.json` prune（252/54） | — |
| F-P3R-12 | U22 | offboard 队列不可观测 | kb-app `GET /internal/v1/offboard/queue`（服务令牌；counts+items）；Drain 日志指标行；告警规则文档化 | 挂载即有（无开关）；令牌=`KB_IDENTITY_SERVICE_TOKEN` |

## 验收与取舍

- 验收 = 单测（TC-PHASE3R-01..26）+ kb-app `scripts/go-gate.sh` 全绿 + rag lint/定向测试 + agentui type-check/定向 jest + helm 渲染断言 MGW-01..23（TC-PHASE3R-27..30）。
- 取舍/偏差：① P3-a4 路径按 rag-go 既有消费路径 `/api/v1/system/*` 挂载（细化方案 `admin/system/*` 无消费者，同路径才对拍）；② P3-c1/B 组执行腿与 P3-b2 执行腿为代理（执行/验证能力留引擎）；③ Langfuse `secret_key` 不回显（安全偏离 rag-go 回显明文）；④ P3-d1 仅登记不删 full 实现（前置未达成）；⑤ 本批不切流不发版（R6）。
- 归档：`tests/e2e-tests/reports/REPORT-phase3-remaining-2027-01-01.md`、`outline/kbapp-phase3-remaining-recon.md`、`cases/kbapp-phase3-remaining/TC-PHASE3R.md`。
