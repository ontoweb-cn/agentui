# REPORT-e2erecheck-fixes-2026-12-12

> 模块：端到端链四缺陷修复+A 类活跃 Python 收口（nine-step 交付，用户预授权逐项实施）。
> 前置调研：同日端到端复核（四路审计+真机走查，记忆 e2erecheck-2026-12-12）。

## 1. 结论摘要

| 缺陷 | 修复 | 用户级验收证据 |
|---|---|---|
| F-ER-01 /v1/runs rag_enabled 缺省 false，AgentUI KB 聊天检索断路 | runs.rs None 分支补「会话 kb_ids 非空→启用」（chat.rs/agent_api 口径对齐；显式 enabled:false 仍可关；4 单测） | KB 会话免 rag 块 run → RAG manager init :9382 + 94 tool defs + 9382 retrieval 200 + 回答引 KB 原文；显式关闭=零检索；无 KB 会话行为不变 |
| F-ER-02 网关 MEM 代理无伴签（GAP-11 守卫回开后 401） | GatewayConfig/AppState 增 mem_service_token（MEM_SERVICE_TOKEN‖INTELLECT_MEM_SERVICE_TOKEN），身份头请求配对 X-Intellect-Service-Token；未配置 fail-open | /v1/mem/memories 401→200 code:0 真数据；proxy tests 17/17 |
| F-ER-03 本地 MCP 桥发现失败（run 无 Python 工具静默降级） | dev-loop start-team.sh 导出 INTELLECT_PYTHON_SRC_ROOT（环境修复，不入库） | 网关日志 No module→`Shared MCP bridge connected`；`Loaded 82 tools from MCP bridge`；run tool defs 20→94 |
| F-ER-04 P3 遗留八项 | 4a teams/projects 默认 9381→8642（收敛 resolveEnterpriseAdminBase 单源）；4b admin 回落 9381→9380（INTELLECT_RAG_URL 次级缺省）；4c 本地 .env 开 HONEST_401；4d vite RAG_GO_RULES 分流（bff/.env 同源读取）；4e api.ts 过时注释；4f KB_PLATFORM_ADMIN_PORT 兼容改名（旧名回退）；4g 网关注释 9383；4h 矩阵车口径 v2 | 6 新单测+既有 46 全绿；vite 探测 9382 形状；expansion 三态实证；矩阵 ALL PASS 17/17 |
| F-ER-05 A 类 Python 死面收口 | 删码 11 文件（死服务层 5+model_config_client+qa_migrate+llm_app+gate 孤儿 3）；矩阵车随 4h | pytest gate 385/385（修复前基线=收集期红）；/v1/llm 404 取证；五探针全 code:0 |

**提交**：intellect-team simon=821d465d / intellect-kb-app simon=76b41df / agentui（本仓，见 §3）；**均未推送**（推送待用户指令）。

## 2. 用例执行结果

TC-ER-1~5 共 19 验证点：**18 PASS + 1 环境口径**（4c HONEST_401 行为探测不可分辨，由 1705 套件+代码路径覆盖，R6-4）。全量回归：BFF vitest **1705/1705**（98 文件，含 6 新测）；kb-app pytest **385/385**；网关 api_server tests **202/202**（含 4 新测）+proxy 17/17。

## 3. 交付物清单

- 代码：intellect-team（10 文件：runs.rs/proxy.rs/config.rs/mod.rs/agent_api.rs/approval_api.rs/tenant_model_config_api.rs/tests×2/runner/run.rs）；agentui（teams/projects/admin-users/admin-upstream-defaults.test.ts/intellect-team-admin-client.ts/api.ts/vite.config.ts/docker-entrypoint×2/docker-compose/deploy/subpath×4/.env.example/RUNNING.md）；kb-app（删码 11+矩阵车）
- 文档：docs/e2erecheck-fixes-manual.md（运维口径）；outline 调研/大纲、spec、results/EXEC
- 运行库（本地）：网关重建重部署（821d465d 二进制）+kb-app Python 重启+BFF/vite 重启，产物反查全过（env 注入/404 取证/分流形状/MCP 82 工具）

## 4. 受限注记专节

- R6-1 链路层用例走 API 直打+日志取证（浏览器无法断言 SSE 工具计数；沿用 cutover 先例）。
- R6-2 暂缓删：memory_api_service/mem 适配器/document_api_service（活 import 零流量，影子收敛后删）。
- R6-3 A 类不可收口域（auth 链 9 条/searches/searchbots/mcp/tasks/thumbnails/openapi/channels 运行时/启动期职责）=后续批次（closeout plan P0-B/E5 判据）。
- R6-4 HONEST_401 本地开=环境姿态（bff/.env 不入库）；行为探测不可分辨（上游 legacy 信封 HTTP 200+code:401），改写路径由既有套件覆盖。
- R6-5 testcases 树 10 个 HTTP 级测试**未删**（复核发现非 import 孤儿，URL 字符串误中）；其中面向已删路由者已成死测，待 E5 批次统一处置。
- R6-6 pytest 需 NO_PROXY='*'（系统代理劫持；canvas_backend 502 假警报实锤）。
- R6-7 F-ER-01 取「kb_ids 非空才启用」而非 chat.rs 无条件启用——无 KB 会话零回归面；与网关全路径「缺省全启用」的最终统一留网关侧决策。
- R6-8 生产未部署：本批仅本地真机；生产发版另走发版链（kb-platform/mem 伴签值与网关 MEM_SERVICE_TOKEN 需在 helm values 对齐）。

## 5. 遗留建议（不阻塞）

1. BFF adapter 可考虑显式透传 rag 块（会话级 scope/rerank 的用户级控制面），当前缺省启用已覆盖主链。
2. 网关 `RAG_SERVICE_URL` 一个 env 承载 KB/Canvas 全部面，拓扑变更时建议拆 kb 专用 URL（审计 #3）。
3. kb-app 预存缺陷顺带修复价值：testcases 死测清理宜与 E5 批次合并执行。

## 6. 九步闭环声明

调研→手册→检视→大纲用例→执行→（spec 批准门：用户预授权）→修复→构建部署（产物反查）→回归全通→报告归档记忆，全步完成；三仓本地提交、未推送。
