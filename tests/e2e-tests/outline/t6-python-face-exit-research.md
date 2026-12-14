# 调研笔记：T6 生产切流——Python 交付层退役 + kb-platform 上 prod（2026-12-14）

> 模块：`t6-python-face-exit`。用户指令：迁移 python 面 /api/v1/* 16 模块 196 条到 Go。
> 调研结论：**该迁移是既有既定战略（go-migration 收官计划），本地已由 pyexit-final（12-13）完成退场；
> 剩余 = 生产 T6 切流**，本波次即 T6 交付。上游真源：`docs/pyexit-final-t6-checklist.md`、
> kb-app `docs/go-migration-kbapp-python-closeout-plan-2026-12-10.md`（§8 已按 12-11 口径修正）、
> kb-app `tests/e2e-tests/outline/e5-deletion-batches.md`（删除就绪矩阵）。

## 1. 决定性事实（2026-12-14 生产探针 + 本地代码）

| # | 事实 | 证据 |
|---|---|---|
| F1 | 生产 v0.42.2 已上线：combined 0.42.2（含 75fc426 恢复的 65 文件 python RESTful 面 + 2491a7a 死路由删除）、rag-go v0.42.2-arm64（server+worker 1/1）、agentui 0.8.2 | `kubectl --context ai-prod -n intellect get deploy`（本日直连，无需隧道） |
| F2 | live RAG_GO_RULES = **11 条**，与 git `deploy/k8s/agentui.yaml:131` 逐条一致，全部→rag-go:9382；**kb-platform（9381）零条目** | 同上 jsonpath 探针 |
| F3 | 生产 combined pod **无 kb-platform 容器**（容器=combined 9380 + rag-server/worker 9382 + sync×6/infinity/minio/postgres）；9381 未暴露、KB_RAG_API_BASE/KB_PLATFORM_* env 全缺 | pod jsonpath + deploy json env 扫描 |
| F4 | Python 面（9380）在生产仍活着且**必须活着**：RULES 未切的域（agents/memories/messages/searches/mcp/tenants/auth/chat completions/system 余部/files/tasks/thumbnails/agentbots）全靠它 | F2 前缀清单反推 + v0.42.0 事故教训（92786de/75fc426） |
| F5 | 本地（pyexit-final 后）python 交付层已删净并停机演练全绿；**但删码基线已被 75fc426 恢复改变**——「simon 删码已就绪 46+3 文件」（checklist §2）口径过期，删码镜像门需按恢复后的库重估 | kb-app git log 12-12~14 |
| F6 | tenants 切流解锁项=membership 投影修复（uid 同步 users=9 teams=4 **memberships=0**→200+code:500），未修复 | agentui.yaml:108-112 注释（r33 期口径，仍有效） |
| F7 | 模型目录前置大头已被 models-recutover（12-13/14）完成：39 providers 活体、base_url 尾斜杠修复（542a312）、/models 契约重写后复切（v0.41.12→v0.42.x）；T6 §0 第 4 项基本满足，残余=tenant.llm_id 同步核对 | agentui EXEC-2026-12-14、REPORT-models-recutover |
| F8 | 本地 dev-loop `bff/.env` 不存在（checklist §0 说「以 .env:90 为准」的本地终态文件缺失）——扩面清单以 pyexit-final REPORT 的 +6 前缀 + remaining-faces WS-A（files→9382）+ retrieval→9382 重构 | ls bff/.env |

## 2. 用户 16 模块 × 生产现状矩阵

| python 模块（条数） | 现载体 | 目标 | 生产状态 | 切流前置 |
|---|---|---|---|---|
| datasets 25 | rag-go | — | ✅ 已切（RULES#5） | 无 |
| chunks 9 | rag-go | — | ✅（datasets 最长前缀覆盖） | 无 |
| documents 19 | rag-go | — | ✅（同上，BFF 实证 data.docs 形状） | 无 |
| chats 19 | rag-go | — | ✅（#6；/api/v1/chat/completions 单看§4 残留） | 无 |
| chat-channels 6 | rag-go | — | ✅（#9） | 无 |
| chatbots(bot 9 主体) | rag-go | — | ✅（#10） | 无 |
| connectors | rag-go | — | ✅（#7，python 面外域） | 无 |
| system 14（version/ping/config 3 条） | rag-go | — | ✅（#1-3） | 无 |
| users 14（users/me 主体） | rag-go | — | ✅（#8） | 无 |
| models+providers 16 | rag-go | — | ✅（#4/#11，models-recutover 复切） | 无 |
| **searches 7** | python:9380 | **kb-platform:9381** | ✗ 未切 | kb-platform 上 prod |
| **mcp 7** | python:9380 | **kb-platform:9381** | ✗ | 同上 |
| **memories+messages 20** | python:9380 | **kb-platform:9381** | ✗ | 同上 + MEM_SERVICE_TOKEN 守卫两脸齐 |
| **agents 30（agentbots）** | python:9380 | **kb-platform:9381** | ✗ | 同上 |
| **tenants 5** | python:9380 | **kb-platform:9381** | ✗ | kb-platform 上 prod **+ membership 投影修复（F6）** |
| auth（user_api 内 5 条） | python:9380 | rag-go:9382 | ✗（本地已切 D-PYF-07） | 仅 RULES 行 |
| files 9 + file2document 1 | python:9380 | rag-go:9382 | ✗（WS-A） | 仅 RULES 行 + 文件柜 bucket 已同源（调研实证零迁移） |
| tasks 2 | python:9380 | rag-go:9382 | ✗ | 仅 RULES 行 |
| searchbots 9/searches 间态 | python | rag-go:9382 | ✗ | 仅 RULES 行 |
| thumbnails/system 余部（healthz/status/stats/storage-config 等 11 条） | python | rag-go:9382 | ✗ | 仅 RULES 行（逐条核对挂载） |

## 3. T6 执行切序（对 checklist 的落地化）

1. **WS-P1 kb-platform 上 prod**（chart 使能 + env 接线 KB_RAG_API_BASE/KB_PLATFORM_*/MEM_SERVICE_TOKEN + combined 重启）→ 健康验证（9381 healthz/catalog）
2. **WS-P2 RULES 扩面**：低风险先切 9382 组（searchbots/tasks/auth/thumbnails/files/retrieval + system 余部逐条）→ 浏览器走查；再切 9381 组（searches/mcp/memories/messages/agents/agentbots）；**tenants 维持 python**（F6 未解锁）
3. **WS-P3 浏览器走查**：搜索页/分享页问答/MCP 设置/任务取消/记忆页/文件柜/缩略图/登录链（TC-PYF-2 清单 + auth RSA 全链=R6-1 补课）
4. **WS-P4 双跑观察 ≥1 周**（endgame 判据）：BFF 日志零 9380 命中、kb-platform/rag-go 5xx 无激增
5. **WS-P5（观察窗后，另批）**：entrypoint 收尾停 9380 空壳 + 删码镜像门**按 75fc426 后基线重估**（只删已切净域——v0.42.0 事故教训）+ webui 切 9382 + catalog 9380 旧实例行退役

## 4. 风险与开放项

- R-T6-01：kb-platform 上 prod 使生产 pod 首次含 9381 容器——chart 渲染与现网差异要按「渲染 vs live 逐项对照」规程（16492a9 先例）。
- R-T6-02：memories/messages 切流依赖 mem 伴签链（MEM_SERVICE_TOKEN 两脸齐，WS-D 12-12 spec 口径）——生产 mem-go 守卫状态待核。
- R-T6-03：tenants membership 投影=0 是产品级修复（uid 同步域），本轮不修不切。
- R-T6-04：auth 切流后 python 会话令牌兼容已实证（itsdangerous 同钥同列）但 RSA 全链走查留 T6（R6-1）。
- R-T6-05：删码镜像门基线过期（F5）——本轮不删码，重估另批。

## 5. 执行记录（2026-12-14，九步步5）

| 时间 | 动作 | 结果 |
|---|---|---|
| 上午 | 生产探针：kb-platform 已在 combined pod 内（今晨 08:38 随 v0.42.2 上线）、joined 路由 5/5 全 200、identity_user=8/membership=16（D-KC-01 自然解除） | ✅ |
| — | **W1 env 接线**：集群 Secret 补 KB_IDENTITY_SERVICE_TOKEN/KB_PLATFORM_RAG_SERVICE_TOKEN（=RAG_SERVICE_TOKEN 值）；values-aiwust 加 KB_RAG_API_BASE→rag-go:9382；提交 53a5e47→ArgoCD sync→rollout→env 三键入 pod、9381 live ok | ✅ |
| — | **W3 RULES 扩面**：挂载活体逐条核对（9382 组 system 余部/auth/tasks/searchbots 全挂载；app/permissions=500、thumbnails/files=404 不切）→ agentui.yaml 11→24 条（9381 组带 /intellect-kb 基路径）→ 84d64ea→sync→live 24 条 | ✅ |
| — | **W2 mem-go**：tenant_model 表空实证（模型在 Gateway）→ LLM/嵌入端点指网关 /intellect-gateway/v1（Qwen3-30B-A3B-Instruct-2507 + text-embedding-3-small，key=intellect-secrets/API_SERVER_TOKEN）；建独立库 intellect_mem（首次误建旧实例 intellect-postgres-0，纠正至 intellect-rag-postgres-0）；intellect-mem-secrets 12→13 键（凭据全管道直传）；chart envFromSecretRefs 支持+overlay 启用；守卫两轮修复（env.yaml MEM_API_KEY 豁免路径→根级 envFromSecretRefs；worker.tenants=uid 租户）→ 0f9e8a1 渲染 exit 0 → sync | 🔄 |

## 6. 挂起与缺陷登记（步5 编号化）

| 编号 | 内容 | 处置 |
|---|---|---|
| D-T6-01 | rag-go GET /api/v1/system/app/permissions → 500 code:50001（python 面同路径需会话 401，切流会破坏可用面） | 本轮不切，待 rag-go 修复后单条补切 |
| D-T6-02 | rag-go GET /api/v1/thumbnails → 404（生产未启用该 feature） | 本轮不切；启用 thumbnails feature 后补切 |
| D-T6-03 | rag-go /api/v1/files* → 404（文件柜 surface 未装配，依赖文件柜 bucket 配置；WS-A 前置未满足） | 本轮不切；bucket 配置+rag-go Files 装配后补切 |
| D-T6-04 | 生产集群无 dsl-service——agents 前缀切流后 run/stream 无承载（kb-platform dslclient 空 URL=ErrDSLNotConfigured；python 面 DSL_BACKEND=local 内嵌执行） | agents 维持 python:9380；dsl-service 上 prod 需单独立项（deploy/k8s 清单+sandbox-executor-manager+dind 伴生） |
| R-T6-01 | MEM_ADMIN_KEY 未设——mem admin 路由共享业务 Bearer（mem-go 启动 WARN） | 观察期后单独设 admin key |
| R-T6-02 | python mem_client（MEM_SERVICE_API_KEY）与 mem-go 的 python 时代变量名差异已在主容器 env 双名补齐；主容器 MEM_SERVICE_URL 维持 localhost:9380 内嵌面，rag mem_client 切 mem-go 另批 | 登记 |
| R-T6-03 | UI 浏览器走查（登录链 RSA 全链、搜索页/MCP/记忆/任务/缩略图）需真实账号——留给用户复核（R6 注记，先例 R6-E5DB-01） | 待用户 |
