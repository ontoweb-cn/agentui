# 调研笔记：P2 退役批（p2-retirement-batch）

日期：2026-12-12 晚 ｜ 三工作流：dataflow/memory Go 消费 · 影子面删码 · memories 切流
前置：第三轮端到端验证 + go-ingest-cutover 批（REPORT-go-ingest-cutover-2026-12-12.md）

## 1. memory 任务：判定 (a) 灭绝，无需实现（路 2 调研定案）

- `queue_save_to_memory_task`（kb-app api/adapters/mem_rest_service.py:919-979）= **纯 REST 替代**：
  拼 "User Input/Agent Response" → 逐 memory_id 调 mem-server `POST /api/v1/messages`（持久 task 行 +
  Idempotency-Key），不碰 Redis 流。我此前「save-to-memory 入队 te.*」理解有误（R-1 注记待修正）。
- **生产者清零**：三仓 grep 无 task_type="memory" 入队点（原 api/db/joint_services/memory_message_service.py
  已删除，触发源 persist_workflow_session 0 命中）；kb-app Python/Go 两面对话保存同走 mem-server REST。
- **消费等价物已就位**：mem-server `POST /api/v1/messages`（server.go:287→message.go:184→ingest→
  create_with_task.go:86 写 memory_task 行+publisher 唤醒）→ mem-worker（memory_task 租约认领 lease 30s+
  `mem:task:wakeup` pub/sub+poll 兜底+reconciler；extractPhase1 LLM 抽取→storePhase2 embedding+ES）。
  另有 `POST /memories/{id}/extract`（server.go:285）。
- Python 遗骸：task_executor.py:1407-1422 对 memory 任务 fail-fast raise（intellect_mem 包已不存在，
  import 必走 except 分支）；rag Go 仅化石投影（upstream/entity/memory_task.go，MarkActiveMemoryTaskFailed 无调用方）。
- **路由语义澄清**：对话保存路径 = `POST /api/v1/messages`（Python memory_api.py:177 ≡ kb-platform
  handler.go:106→routes.go:427 addMessage→:803 queueSave→:824 mem-server REST）——非 /memories/messages。

## 2. dataflow：判定 = 方案 A 防误执行闸（本批实施）+ B/C 暂缓（路 1 调研定案）

- **Python 执行体**（task_executor.py:760-924 run_dataflow）：DSL 来自 user_canvas 表（dataflow）或
  pipeline_operation_log 表（dataflow_rerun）；引擎= intellect_dsl `Pipeline(Graph)`（rag/intellect/pipeline.py:28）
  + 13 适配器（agent/runtime.py）+ rag/flow 组件 3.6k 行（deepdoc parser 1329 行/chunker/extractor/tokenizer
  内嵌 LLMBundle.encode）；输出归一化→embedding 补齐→ES 落盘→计数→pipeline_operation_log。
- **payload**（task_service.py:538 queue_dataflow）：id/doc_id/task_type=dataflow|dataflow_rerun/kb_id/
  tenant_id/dataflow_id/file → te.{priority}.common。入队方=rag document_service.py:1042（pipeline_id 文档）
  + rag-go dataflow-rerun.go:117-133（rerun）。
- **⚠️ 比评估更严重**：rag-worker internal/ingest/context.go:61-77 只识别 graphrag/raptor/mindmap——
  **dataflow/dataflow_rerun 会被静默当普通文档 parse 误执行**（DSL 完全忽略→错误 chunks 入库）。
  生产零 DataFlow 画布（execution_routes.go:294 注释）但本地 rerun 数据面活体可达。
- **已实施方案 A（F-D1 闸）**：internal/ingest/context.go 加 isDataflowTaskType（dataflow/dataflow_rerun）
  →Load 前置分支→FailWorkerTaskUnscoped 诚实失败（R6-B4-2 同款）+ErrUnsupportedTaskType。编译+ingest 包测试绿。
- **B（dsl-service 转发）暂缓**：组件 Go 版已在 intellect-dsl internal/ingestion/component（File/Parser/
  Extractor/Tokenizer/chunker×10，注册 CategoryIngestion）但 dsl-service 二进制不 import（注册表无它们）；
  缺摄取 runner（/run 是 agent chat 语义，~300-500 行新端点）+embed resolver 生产 wiring+索引写回收尾；
  合计跨 2 仓 8-12 文件。**C（内联重建）暂缓**：DSL 图遍历执行器+组件 parity（parser.py 1329 行 vs Go）≈
  1500-2500 行+测试矩阵，drift 风险最高。恢复触发=DataFlow 画布实际用量出现。
- index_tasks（raptor/graphrag）与 dataflow 架构距离=「已入库 chunks 后处理编译」vs「多组件 DAG 执行」，
  不可复用。

## 3. F-M1：memories 切流真阻塞（活体基线确证）

- kb-platform memory 面（9381）health ✓ / memories 列表与 messages 族 **500**（三头直打实测）。
- 根因（A/B 对照实验确证）：**internal/memory/client.go 出站不带伴签令牌**（Bearer MEM_API_KEY+身份头，
  无 X-Intellect-Service-Token）→ mem-server 守卫（MEM_SERVICE_TOKEN 已回开）401 identity_service_token_invalid
  → 500。管理面适配器走 applyServiceCredential（有令牌）故历史矩阵测试通过——用户面漏配。
- 修复=client.go 出站身份头成对补 `X-Intellect-Service-Token`（值=KB_PLATFORM_MEM_SERVICE_TOKEN，
  start-kbapp-go.sh 已装配）。对照实验：无伴签 401 / +伴签 200。
- 取键教训：env.sh 为 `export MEM_API_KEY='…'` 形态，锚定 `^MEM_API_KEY=` 漏 export 前缀致空键（已修正）。

## 4. 路 3（删码消费方证明+memories 前端调用面）——待代理回收后补本节

## 5. 运维/判活教训

- `ps aux | grep … | wc -l` 刚 kill 后不稳（濒死+管道噪音）；用 `ps -ax -o pid,command | grep | grep -v grep` 隔秒复核。
- env.sh 取值：`grep -oE "KEY='[^']+'"`（export 前缀）。
