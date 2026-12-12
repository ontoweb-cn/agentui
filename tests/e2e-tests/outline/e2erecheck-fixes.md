# e2erecheck-fixes 测试大纲（2026-12-12）

> 模块=端到端链四缺陷修复+A 类 Python 收口。截图/证据目录：`results/e2erecheck-fixes/`。
> 前置依赖：九服务全 UP（9390/9391/8642/9380/9381/9382/9383/8099）；测试账号 ragcutover-e2e。
> 隔离：R5 全部 e2e 前缀；R3 用例末尾清理（agent/会话/成员）。R1 口径：链路级用例走 API 直打（BFF/网关）属诊断性等价操作（浏览器 GUI 不覆盖网关 SSE 断言），业务页面类用例走 UI；现状注记见 R6。

## TC-ER-1 KB 聊天检索腿（缺陷①）—— 修复后

| # | 用例 | 操作 | 预期 |
|---|---|---|---|
| 1.1 | KB 绑定会话免 rag 块触发检索 | 网关建会话带 kb_ids → POST /v1/runs（body 无 rag 块） | 日志出现 RAG manager initialized :9382 + tool defs ≥21；9382 access log 有 /api/v1/retrieval |
| 1.2 | 检索内容进入回答 | 同会话问「知识库文档主题」 | 回答含 KB 文档内容（全Go摄取链） |
| 1.3 | 显式关闭仍生效 | 同会话 POST /v1/runs `rag:{enabled:false}` | tool defs=20 无 search_knowledge（PR-2 语义保留） |
| 1.4 | 无 KB 会话不受影响 | 无 kb_ids 新会话普通问答 | 正常流式回答；行为与修复前一致（不新增检索） |
| 1.5 | BFF 全链回归 | BFF /agents/chat/completions（前端形态） | 流式回答正常（回归保证） |

## TC-ER-2 网关 MEM 代理腿（缺陷②）—— 修复后

| # | 用例 | 操作 | 预期 |
|---|---|---|---|
| 2.1 | 伴签请求通过 | GET {8642}/v1/mem/memories（API_SERVER_KEY+成员身份头） | 200 code:0/合法 mem 信封（守卫放行） |
| 2.2 | 守卫 fail-open（未配 token） | 以无 MEM_SERVICE_TOKEN 的网关实例打同一请求 | 200（守卫关部署不受影响）——单测覆盖 |
| 2.3 | 无凭据 fail-closed 不变 | 无 MEM_API_KEY 且未声明 allow-unauth | 503 mem_api_key_not_configured（原语义不动，单测覆盖） |

## TC-ER-3 MCP 桥接线（缺陷③）—— 修复后

| # | 用例 | 操作 | 预期 |
|---|---|---|---|
| 3.1 | 网关重启后桥可用 | start-team.sh（含 INTELLECT_PYTHON_SRC_ROOT）重启 | 日志无 python_tool_server 报错；桥连接成功 |
| 3.2 | run 工具面扩张 | 发起一次 run | tool defs 数>修复前（Python 工具并入） |

## TC-ER-4 P3 遗留项（逐项）

| # | 用例 | 预期 |
|---|---|---|
| 4.1 | teams/projects client 默认值 | 单测：无 env 无 store 时 baseUrl=8642 |
| 4.2 | admin Flask 回落默认 | 单测：INTELLECT_ADMIN_URL/INTELLECT_RAG_URL 均缺省时 →9380；INTELLECT_RAG_URL 覆盖生效 |
| 4.3 | vite RAG_GO_RULES 分流 | dev server 起后经 9391 直打 `/api/v1/system/version` → 9382 命中（日志）；未设 RULES → 回落 9380 旧行为 |
| 4.4 | api.ts 注释 | grep 断言新注释+无「kb_ids 非空走 chats」旧口径 |
| 4.5 | KB_PLATFORM_ADMIN_PORT 兼容改名 | entrypoint source 后变量=新名优先/旧名回退；envsubst 列表更新 |
| 4.6 | 网关注释修正 | grep config.rs 示例=9383 |
| 4.7 | 矩阵车新口径 | 复跑 ALL PASS（Go 断言全过+py=404 守卫全过） |

## TC-ER-5 A 类 Python 收口

| # | 用例 | 预期 |
|---|---|---|
| 5.1 | 死文件+llm_app 删除 | git rm 8 文件；grep 树上零残留引用 |
| 5.2 | 孤儿测试连带删除 | 删 10 个 import 死模块的测试文件 |
| 5.3 | pytest gate | `pytest test/unit_test` 全绿（删除不伤 gate） |
| 5.4 | 9380 重启取证 | /v1/llm 路由 404；mem admin 路由仍 404；业务路由（datasets 影子等）不回归 |
| 5.5 | BFF 主链回归 | 登录+users/me+datasets+memories+agents+检索 全 code:0（五探针） |

## R6 现状口径声明

- R6-1 浏览器 GUI 不在本批：缺陷①-③均为网关/BFF 链路层，浏览器无法直接断言 SSE 工具计数；API 直打+日志取证为等价口径（沿用 cutover-p1-batch 先例）。
- R6-2 暂缓删清单：memory_api_service/mem 适配器/document_api_service（活 import 零流量，影子收敛后删）。
- R6-3 A 类不可收口域（auth/searches/searchbots/mcp/tasks/channels/openapi/thumbnails/启动期职责）=后续批次，本轮只留档。
- R6-4 生产侧未部署：本批仅本地真机验证；生产网关/kb-app 发版另行走发版链。
