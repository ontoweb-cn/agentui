# kbapp-phase3-remaining 调研笔记（Phase 3 其余工作包，2027-01-01）

- 主题：Phase 3 其余工作包实施（细化方案 §3）：P3-a4 系统运行配置、P3-a5 mem admin 内网、P3-b1 聊天渠道、P3-b2 连接器、P3-b3 Langfuse、P3-c1 模型中心适配层、P3-c2 连接测试、P3-c3 modelGateway 值块对齐、P3-d1 rag admin 退役、P3-d2 插件工具退役、P3-d3 legacy 死代码清理、U22 观测与告警。
- 依据：`docs/phase3-4-implementation-plan-2027-01-01.md` §3/§4；ADR-D5；用户指令「调用九步交付技能细化方案并实施：Phase 3 其余工作包（细化方案 §3）」（= 本批 Spec 批准门）。
- 仓库：kb-app `/tmp/kbapp-profile-wt`（branch `profile-merge`，与 rag-go 同库共享表）；rag-go `/Users/simon/workspace/intellect-rag`（main）；agentui `/Users/simon/workspace/agentui`（simon）。

## 1. 现状基线（文件/行）

| 域 | rag-go 现状（本批前） | kb-app 现状（本批前） | 缺口 |
|---|---|---|---|
| 系统运行配置 | `internal/httpapi/batch3.go:102-117` 系 `/api/v1/system/{storage/config,stats,status,oceanbase/status,app/permissions}`（withIdentity，共 6 条管理端点；另有 ping/version/healthz/config 进程探针）；`system_stats.go` stats+langfuse DELETE；`handlePutStorageConfig` 写 `local.service_conf.yaml` 的 `minio` 块 | `internal/admin` 有 version/log_levels、`adminservice` services、`adminconfig` configs/environments/variables、`adminsandbox`；**无** storage/config、stats、status、oceanbase、app permissions | P3-a4：kb-app `/api/v1/system/*` 6 条（同一 userauth 通道，BFF `RAG_GO_RULES` 直切） |
| mem admin 内外 | mem-server 独立部署（9383）；NP 已限 combined/rag-go/mem；`MEM_ADMIN_KEY` 与业务钥匙分离（mem-server 侧） | P3-a1/a2 已落：kb-app memory 3 条 admin 路由 + `MemAdminKey()` 链 | P3-a5：部署/运营项（同值密钥注入 + 验收 + 回滚手册） |
| 聊天渠道 | `chat_channel_routes.go` 6 路由 over `chat_channel`（共享表；Python pyJSON 信封；runtime 恒「WhatsApp runtime is unavailable.」） | 无 | P3-b1：kb-app `internal/chatchannel` 6 路由 |
| 连接器 | `connector_routes.go` 3 读 + `connector_write_routes.go` 3 写（共享 `connector`/`sync_logs`，[REDACTED] 合并与对象级归属 4.4.21）；`connector_ops_routes.go` test/rebuild/sync/sync-due；`oauth_connector_routes.go` 7 条 OAuth | 无 | P3-b2：kb-app `internal/connectors` 6 条配置面 + 11 条执行腿代理回 rag-go（svctoken 通道） |
| Langfuse | `langfuse_routes.go` GET/POST/PUT（Basic auth 校验 `GET {host}/api/public/projects`）；`system_stats.go` DELETE；DB `tenant_langfuse` | 无 | P3-b3：kb-app `internal/langfuse` 4 路由 + SSRF 守卫 + 不回显明文 |
| 模型中心 | `providers.go` 16 条 + `providers_write.go` B 组 + `batch3.go` models/default + `user_routes.go` users/me/models；共享表 `tenant_model_provider/tenant_model_instance/tenant_model/tenant_llm`；工厂目录 `conf/llm_factories.json`（`internal/factorycatalog`） | `internal/modelgateway/registry.go` 已直读模型中心 3 表（embedded 模式）；`internal/config/modeldefaults.go` 取 `KB_PLATFORM_DEFAULT_*` → service_conf `user_default_llm.default_models` | P3-c1/c2：kb-app `internal/modelcenter`（A 组直写共享表 + models/default + users/me/models；连接测试/验证类执行腿代理回 rag-go） |
| 模型网关值块 | — | helm `modelGateway` 值块（team/embedded/external）派生 mem/dsl/rag-go/model-gateway；kb-platform 默认模型未接值块 | P3-c3：helm `env.yaml` 派生 `KB_PLATFORM_DEFAULT_{CHAT,EMBEDDING,RERANK}_MDL` + assert 断言 |
| rag admin | `admin.go:102` `RAG_GO_ADMIN_ROUTES=minimal` 生产已收敛（仅 login/auth/logout + DELETE users）；full 模式含 users/variables/configs/environments/services/sandbox 旧实现 | kb-app 已承接（adminuser/adminconfig/adminservice/adminsandbox） | P3-d1：消费方盘点 + 生产 minimal 姿态即为退役态；full 实现删除待 U6 上产+对拍（R6） |
| 插件工具 | `plugin_routes.go` GET `/api/v1/plugin/tools` 恒空 | — | P3-d2：删除 + 回归测试改 404 |
| legacy 死代码 | — | — | P3-d3：agentui 旧页面组件 4 文件 + setting-team 6 文件（+历史用例 g13-join-project）已无路由/引用 → 删除；color-token 基线 prune |
| 观测 | — | P3 已落 offboard 队列 `kb_offboard_queue`（attempts/last_error）、reconcile 端点 | U22：`GET /internal/v1/offboard/queue` 只读快照 + Drain 日志指标 + 告警文档 |

## 2. 设计决策

1. **共享表直读直写（不建新表）**：kb-app 与 rag-go 共用同一 PostgreSQL 元数据库（`user`/`tenant`/`api_token`/`system_settings` 已是同库共享；`internal/modelgateway/registry.go` 已直读 `tenant_model_*`）。Phase 3 各域（chat_channel / connector / sync_logs / tenant_langfuse / tenant_model_*）沿用同一模式：kb-app 管理面直写共享表，rag-go 保留执行/数据面并读同一份表 → 无迁移、无第四套源、灰度窗口两侧读到的数据一致；回滚=改路由。
2. **切流开关 = BFF `RAG_GO_RULES` 指到门面 `/kb/admin` 腿**：`/api/v1/<prefix>=http://intellect-rag.../intellect-kb/kb/admin` → 门面 `location /kb/admin/`（`_legacy_auth` 服务令牌）rewrite 到 `/intellect-kb/api/v1/...` → kb-platform（`INTELLECT_BASE_PATH` 剥前缀）→ 路由。kb-app 侧全部用 `userauth.RequireUser`（header-trust：X-Intellect-User/Tenant + 服务令牌；BFF 已注入），与 rag-go `withIdentity` 同一身份口径；回滚=把前缀改回原值。
3. **执行腿保留在引擎（形态 B 代理）**：连接器 test/rebuild/sync/sync-due/OAuth（worker/队列/Redis/OAuth 凭据）、模型中心 credential-verifying create / connection test / chat probe / remote model list 仍是 rag-go 的引擎能力；kb-app 以 `svctoken.Apply` + `KB_RAG_API_BASE` 透明代理（路径/方法/查询/响应原样）。数据写入仍落共享表（模型实例/模型行），不产生双写。
4. **安全**：新域全部走 userauth（header-trust + 断言）；Langfuse 校验加 SSRF 守卫（禁 proxy/redirect + dial-time 私网拦截，`KB_PLATFORM_LANGFUSE_ALLOW_PRIVATE` 显式放开）；连接器配置秘密字段 `[REDACTED]` 脱敏 + 回写合并（4.4.21）；Langfuse 响应不回显 `secret_key`（计划 P3-b3「不返回明文」；与 rag-go 回显的差异登记）；上游错误只记日志不外泄；路径参数用 gin 路由参数（无拼接注入）。
5. **契约形状**：providers 域用 `get_result` 信封 `{code:0,data}` / 101 / 102；chat-channels/connectors/langfuse 用 Python `pyJSON` 信封 `{code,message,data}`（0/101/102/109，HTTP 200）+ 404 `{code:40401}`；`/api/v1/system/*`、`/models*` 用 v2 信封（`apierr.Write` 0/40001/40401/50001）——逐域与 rag-go 对拍。

## 3. 已知偏差/限制（进入报告 R6）

- P3-a4 路径：细化方案写作 `admin/system/*`，实际以 rag-go 既有消费路径 `/api/v1/system/*` 挂载（BFF 前缀切换与对拍要求同路径；`admin/system/*` 无消费者）。
- P3-c1 B 组执行腿（connection/instances POST/chat probe/remote models POST）为代理 —— 与「管理 API 全 kb-app」相比保留引擎验证能力，属 ADR-D5 的「执行面留引擎」；A 组 CRUD 与 models/default/users-me 为直写共享表。
- P3-b2 连接器执行腿（含 OAuth）为代理；`connectors/sync-due` 的 K8s CronJob 仍直打 rag-go（`tests/e2e-tests/results/c5-02-*` 为历史证据，现网 cron 未改；kb-app 亦提供同路径代理）。
- Langfuse `secret_key` 不回显（安全性偏离，rag-go GET/POST/PUT 回显明文）。
- P3-d1 未删除 full 模式实现（前置 U6 上产 + 对拍未达成；生产 minimal 姿态下旧端点 404）；P3-d2 已删码；P3-d3 已删码（含历史用例 g13-join-project.test.tsx）。
- 尚未切流/发版（R6：随下一列车 + 窗口按报告 §7 开关矩阵切换）。
