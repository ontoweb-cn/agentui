# pyexit-final 调研笔记（2026-12-12 深夜）

> 模块=Python 交付层退场最后一役（kb-app :9380 的活跃独占域切流+删码+停机演练）。
> 本笔记继承并更新三份既有真源：`py-face-retirement-spec.md`（12-10 九步批准门，六项裁决 ①-⑥）、
> E5 删除就绪矩阵（e5-deletion-batches.md §1）、verdict `python-face-retirement-verdict-2026-12-10.md`。
> 逐路由事实来自本轮三路深挖（kb-platform/rag-go/消费方）。

## 1. 基线现状（关键修正）

1. **旧 spec 六项裁决执行状态**：①W1 dataflow 裁剪✅（execution_routes.go:232 R6-B6-A3 显式 400）②W2 files share✅（rag-go files.go:96）③W3 级联接线✅代码就绪（admin-users.ts KB_PLATFORM_RAG_URL，部署 env 侧）④W4 播种✅（server.go:94+231 user 表 DDL+EnsureDefaultAdmin）⑤MCP 进程下线→本批执行项 ⑥IM 通道随 9380 下线→本批执行项。
2. **E5 矩阵部分行已过时**：bot(9)/chat_channel(6)/tasks 的 rag-go「未装配」已被后续批次消化——rag-go 现挂 searchbots 5/5（bot_completion_routes.go:39-46+mindmap_routes）、chat_channel 6/6（chat_channel_routes.go:31-36，唯一写者）、tasks 2/2（batch3.go:98-99）、auth 9/9（user_write_routes.go:58-59+oauth_login_routes.go:128-129+auth_forgot_routes.go:64-67 **真实现**非死路由）、users 5/5、documents 19/19（含 thumbnails/images/artifact/ingest，R4 风险解除）。
3. **kb-platform 侧真实缺口（两处，切流前必修）**：
   - **D-PYF-01（P1，切流阻断）**：searchapp completion 两条路由注册**不带 userauth.RequireUser**（handler.go:69-77），rag 路径 completionOnRag 内 userauth.UserID(c) 恒 ""→accessible4deletion 永不成立→**切流后全部 completion 109**。修法=注册时补中间件（对齐其余 6 条）。
   - **D-PYF-02（P2）**：mcp test 端点 Go 返回 map（handler.go:428 toolsByName），Python 返回 list（mcp_api.py:342-359）。前端 api.ts 无 test 消费点→降级为契约对齐项（改 Go 成 list 对齐 Python）。
4. **searchapp completion 依赖链**：KB_RAG_API_BASE 优先→completionOnRag 直连 rag-server（**不依赖 :9380**）；KB_PYTHON_API_BASE 兜底反代；两者都缺→503。**本地两 env 均未配**（start-kbapp-go.sh 缺）→切流前必须接 KB_RAG_API_BASE=:9382。SSE 观感差异：Go 一次性调用后按句伪流式（vs Python 逐 token）→R6 记录。
5. **Python 面半拆状态**：api/db、common/ 树已从 kb-app 仓删除（PEP420 editable 由 intellect-rag 仓供给命名空间），9380 进程仍可跑；渠道 bootstrap.py reconcile 线程**已是死码**（惰性 import api.db.services.chat_channel_service 无解析目标，每 10s tick ImportError 被吞）→渠道运行时从未工作，无双写风险。

## 2. 最终切流清单（RAG_GO_RULES 新增前缀）

> 修正（消费方审计回填）：①BFF 社区 auth 腿**刻意绕过 RULES**（auth.ts:522 getRagBaseUrl 直取 INTELLECT_RAG_URL）——auth 切流需把社区腿改为 resolveRagBaseUrl（RULES 感知），仅加规则无效；②tasks cancel 走 BFF 原生 canvas 路由（canvas.ts:178→adapter→resolveRagBaseUrl）→加规则即切；③thumbnails 路径=/api/v1/thumbnails（顶层，非 documents 子路径）→需独立规则；④webui(:9119) 是 9380 直连方（INTELLECT_RAG_DIRECT_URL：PUT /system/storage/config、POST datasets/documents(+parse)、GET models）——document/system 域删码卡 webui 处置；⑤生产 RULES 实为 11 条（agentui.yaml:113-114）且 nginx 层无 go-split——生产切流=T6 时 helm 扩 RAG_GO_RULES。

| 前缀 | 目标 | Go 证据 | 前置 |
|---|---|---|---|
| /api/v1/searches | 9381 | searchapp 7/7（handler.go:71-77） | D-PYF-01 修复+KB_RAG_API_BASE 接线 |
| /api/v1/searchbots | 9382 | bot_completion_routes.go:39-46（5/5） | 无 |
| /api/v1/mcp | 9381 | mcpapi 7/7（handler.go:52-58） | D-PYF-02 对齐（可选） |
| /api/v1/tasks | 9382 | batch3.go:98-99（cancel+PATCH action=stop） | 无 |
| /api/v1/auth | 9382 | rag-go 9 条真实现 | BFF 社区腿改 RULES 感知（D-PYF-07）+RSA key 同钥实测 |
| /api/v1/thumbnails | 9382 | documents_read.go:81 | 路径核实后加规则 |
| /api/v1/memories 等生产侧 | T6 | dev 已切 | 生产 helm 扩前缀 |

## 3. 删码清单（P6 物理删除）

1. **Python 路由域**（切流验证后）：search_api.py、bot_api.py、mcp_api.py、task_api.py、user_api.py 的 auth 9 条（A3 裁定关闭；OAuth 回调→kb-platform issuance RP 已实施）、system_api 的 tokens 3 条（F-S1）、openapi 2 条（/api/v1/openapi.json+根 /openapi.json）、dev_only 3 条（/docs /redocs /scalar，Quart 开发面）、api/channels/（3.2k 行，⑥ 裁定随下线）、api/openapi/endpoint.py、intellect_server.py 中对应注册与启动线程。
2. **rag-go 死路由同步**（verdict #9）：/system/tokens 3 条（若 W6 未删净）+rag-go 内无调用方残留——删码时核对。
3. **agentui 侧**：gen-api-types.ts 切离线工件（W7，OPENAPI_SPEC_URL=<file> 已支持）；前端 system tokens 页（F-S1 产品决策）。
4. **rag.flow 注册迁 dsl boot**（endgame 判据）：intellect_server.py:188-189 的 GlobalPluginManager+register_component_module("rag.flow")——9380 停后由 dsl 侧 boot 承接（dataflow Python 路径保留引擎的注册需求；方案 B/C 暂缓期间无消费方，登记处置即可）。

## 4. 停 9380 后果判定（企业姿态）

登录（网关 members）✅/数据面 16+5 前缀 ✅ 全 Go/检索 ✅/记忆 ✅/DSL ✅/searches+searchbots+mcp+tasks+auth→切流后 ✅/渠道运行时=死码（无损失）/openapi=工件化后无运行时消费/update_progress+LiteLLM+provisioner=随进程退场（Go 侧无依赖）。**结论：切流+三小项收口后，企业姿态下 9380 可停，零用户可见损失。**

## 5. 生产侧（T6，本批只备不动）

kb-platform 上 prod（combined 镜像已含）+helm RULES/nginx go-split 扩前缀+MEM_SERVICE_TOKEN 等 env 清单（继承 REPORT-e2erecheck-fixes R6-8）+D10 双跑观察 ≥1 周（endgame 判据）。

## 6. 开放裁决（spec 批准门输入）

- Q1 tokens 3 条（F-S1）：建议=删前端页+两侧路由（zero_consumer 裁定+rag-go W6 已删）——需产品确认。
- Q2 SSE 伪流式观感差异：接受 R6 or 要求真流式（成本高）——建议接受。
- Q3 mcp test 形状对齐：建议改 Go 为 list（契约对齐，低风险）。
- Q4 本批边界：本地切流+删码+停机演练；生产 T6 只交付 checklist 与 helm diff 草案。
