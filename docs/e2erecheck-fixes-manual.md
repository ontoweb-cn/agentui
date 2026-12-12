# KB 检索与记忆链路运维手册（e2erecheck-fixes 批，2026-12-12）

> 面向运维/开发的三链路口径：KB 聊天检索、网关记忆代理、run 工具面（MCP 桥）。修复前现状见 REPORT 同批 §受限注记。

## 1. KB 聊天检索（AgentUI 聊天绑知识库）

**用户口径**：在聊天页给会话绑定知识库后提问，回答应引用知识库内容。

**链路**：聊天输入 → BFF `/agents/chat/completions` → 网关 `POST /v1/runs` → run 装配 RAG manager（HttpRAGProvider→`RAG_SERVICE_URL`）→ run 内 `search_knowledge` 工具 → rag-server `POST /api/v1/retrieval`。

**开关与优先级**（/v1/runs 路径，修复后）：
1. body 显式 `rag` 块最高优先：`{enabled:true|false, scope, knowledge_base_ids}`。
2. 无 rag 块时读会话行：**会话绑定了 kb_ids → 自动启用检索**（本轮修复，此前会话 kb_ids 只进配置不进开关，检索永不触发）。
3. 未绑 KB 的会话：不启用（与修复前一致，无行为变化）。
4. 检索范围 scope：`auto|tenant|team|project`，缺省 auto。

**判定检索是否生效**（口令）：网关日志 grep `RAG manager initialized`（出现=启用）+ `search_knowledge`；rag-server(:9382) access log 出现 `POST /api/v1/retrieval`。工具计数佐证：KB 会话 tool defs ≥21（无检索=20）。

**相关 env**（网关侧）：`RAG_SERVICE_URL`（rag-server 基座，本地 :9382）、`INTELLECT_RAG_API_KEY`（api-token 表行绑定）。

## 2. 网关记忆代理（/v1/mem/*）

**用户口径**：经网关 `/v1/mem/*` 的记忆读写，与经 BFF→kb-platform(:9381)→mem 的记忆读写同权同源。

**伴签规则（GAP-11）**：mem-server(:9383) 配了 `MEM_SERVICE_TOKEN` 时，带 `X-Intellect-*` 身份头的请求**必须**同时带 `X-Intellect-Service-Token`（同值），否则 401 `identity_service_token_invalid`。守卫关（未配 token）时不要求。

**接线口径**：
- 网关：读 `MEM_SERVICE_TOKEN`（alias `INTELLECT_MEM_SERVICE_TOKEN`），配置后在 MEM 代理请求上自动伴签（本轮修复）。未配置=fail-open（守卫关部署不受影响）；`MEM_API_KEY` 缺失仍 fail-closed 503（H-2 原语义）。
- kb-platform：`KB_PLATFORM_MEM_SERVICE_TOKEN` → MEM_SERVICE_TOKEN（既有，F-M1 成对伴签）。
- mem-server：`MEM_SERVICE_TOKEN`（守卫开关+期望值）。

**判定**：`GET {8642}/v1/mem/memories` 带成员身份头 → 200。

## 3. run 工具面（MCP 桥）

**口径**：run 的 Python 侧工具（dsl_run/file 类工具等）由网关拉起的 `python3 -m python_tool_server --expose-all` 子进程经 stdio MCP 执行。发现顺序：`INTELLECT_PYTHON_SRC_ROOT` → INTELLECT_HOME → exe 祖先 → cwd → config 键。

**接线**：启动网关的环境必须可解析到含 `python_tool_server/` 的目录；本地=dev-loop start-team.sh 导出 `INTELLECT_PYTHON_SRC_ROOT=$HOME/workspace/intellect-team-python`（本轮修复）。

**判定**：网关日志无 `No module named python_tool_server`/`MCP bridge not available`；run 的 tool defs 数高于纯 Rust 工具基线。桥不可用时 run **不失败**（WARN 降级无工具），勿误判为网关故障。

## 4. 上游指向速查（修复后默认值）

| 变量 | 语义 | 缺省 |
|---|---|---|
| BFF teams/projects admin client | intellect-team 网关 | env `INTELLECT_ENTERPRISE_BASE_URL` → harness store → `http://127.0.0.1:8642` |
| BFF 未认领 admin 回落（"Flask"） | kb-app Python :9380 | env `INTELLECT_ADMIN_URL` → `INTELLECT_RAG_URL` → `http://127.0.0.1:9380` |
| agentui 容器 admin 上游端口 | kb-platform :9381 | `KB_PLATFORM_ADMIN_PORT`（兼容旧名 PYTHON_ADMIN_PORT） |
| vite dev `/api`、`/v1` | RAG_GO_RULES 前缀分流（同 BFF/docker gen-go-split 同源） | 未设 RULES → INTELLECT_RAG_URL 旧行为 |
