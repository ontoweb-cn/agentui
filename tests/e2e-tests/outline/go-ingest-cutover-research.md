# 调研笔记：P0 全 Go ingest + D-4 ensure-on-miss 真机（go-ingest-cutover）

日期：2026-12-12 ｜ 前置：P1 批 REPORT（REPORT-cutover-p1-batch-2026-12-12.md）遗留两项

## 1. P0 方案 B 全 Go ingest

### rag-worker 启动面（cmd/rag-worker/main.go 实读）
- 生产闸门（:254-297）：`--stream-prefix te` 与 `--group intellect_svr_task_broker` 必须 `--allow-production-queue`；
  且要求 handler **能力位齐全**（parse/chunk/embed/index/index_tasks 全 true），缺位启动即拒并打印位图。
- 管线装配=ingestassembly.Assemble（按配置自动出位），启动日志 `ingest pipeline assembled parse=… embed=… index=… object_storage=… doc_engine=…` 即生效反查铁证；`ingest stage unavailable reason=…` 逐段给出缺配原因。
- 连接：`RAG_GO_WORKER_DB_DRIVER=postgres` + `RAG_GO_WORKER_DB_DSN=$PG_DSN`；Redis 走 `RAG_GO_WORKER_REDIS_DSN`（优先）或 `--service-conf`（conf redis 段=db3@localhost:6379 ✓）；对象存储=objstore LoadConfig（service_conf minio + **RAG_GO_MINIO_BUCKET=rag-go-files 必须同 env**——单桶读与 rag-server 写一致，这正是方案 B 的自洽点）。
- CGO=0 本地主轨：RegisterNative 空转（DeepDoc PDF 版面路径缺席）→ **PDF 解析降级 naive 文本（R6 边界）**；CGO=1 本地不可行（office_oxide 头文件缺失）。
- 消费者名 `task_executor_go_common_0`；心跳 30s 入 TASKEXE 集合；XAUTOCLAIM 120s 接管僵尸消息（Go 独有恢复力）。

### 混流边界（本批最重要的架构事实）
te.{0,1}.common 是**三类任务混流**：parse（rag-go/Python 面入队）、dataflow（canvas 管线重跑，rag-go dataflow-rerun.go 第 7 步+Python /dataflow/run 入队）、memory（Python memories 面 queue_save_to_memory_task 入队，mem_rest_service.py:919）。
- rag-worker **只接 parse 管线+数据集任务**（raptor/graphrag/mindmap），**不接 dataflow/memory**（grep 实证无分派）。
- Python task_executor **无类型过滤**（TASK_TYPE=common 全吃，task_executor.py:153）。
- ⇒ **不能双跑**（parse 落 Python=桶失配 FAIL；dataflow/memory 落 Go=误当 parse 处理），⇒ 停 task_executor 后 **dataflow 重跑与 save-to-memory 暂无消费方（R6 边界）**：
  - dataflow：前端 dataflow-result 页（useRerunDataflow）受影响——本地 Ingestion pipeline 型 agent 功能暂停；
  - memory save：入队源=Python dialog completions 钩子（本地 chatbots completions 已切 rag-go）→ 本地姿态实际休眠；
  - 二者恢复路径=Go 侧产能对齐（战略既定 P2 endgame）。
- rag-go /api/v1/documents 面已齐（upload/ingest/parse/stop 经 parse control 挂载+artifact/thumbnails/metadatas）；`POST /documents/ingest` 走 Datasets.Tasks.RequestParse（documents_meta.go:693+736）——parse control 装配即通。

### 实施面
- start-rag-admin.sh 加 `RAG_GO_PARSE_STREAM_PREFIX=te`（attachParseControl 装配条件，main.go:766）；重启 rag-server。
- 新 dev-loop/start-rag-worker.sh（常驻，run_in_background 拉起）；停 Python task_executor（PID 36989，唯一 svr 进程；discord_svr/sync_data_source 本地未跑=零额外影响）。
- bff/.env 规则加 `/api/v1/documents=http://127.0.0.1:9382`（15 条目）；BFF 重启。9380 保留（memories/messages/llm 面仍在）。
- 依赖就绪度：ES 1200=200 ✓；GPUStack embedding 链（0000 租户三行，此前 Python 解析成功=活体可用）→ worker embed 段活体验证。

### D-4 ensure-on-miss 真机
- 注册：BFF `POST /api/bff/auth/register` → 网关 `/api/members/register`（login_name+password+display_name±email±invite_code；是否必邀请码由网关裁决——ragcutover-e2e 当日注册成功先例）。**前端无注册页**（login-next 仅 Sign in+SSO）→ fixture 经 API 建（R6 注记），业务走查=UI 登录+users/me。
- ensure 语义：新成员首调 users/me → 无 user 行 → EnsureUserShell 建 user+tenant(已存)+membership(0000 租户 member) → 合成昵称 → 身份镜像 enrich 需 kb-platform syncer 增量tick（~60s，kbapp-go.log `identity sync done users=N`）后下次调用生效。
- 时序断言：T0 注册→T1 登录（网关 members/login）→T2 users/me（ensure 路径，行建成，昵称=合成或真名取决于 syncer）→T3 等 syncer→T4 users/me 再调→真名。
- visibility 旁证：新成员 datasets 列表可见性依赖 membership 行——ensure 建的行应让 KB 列表工作（对照 seed 脚本手工路径）。

## 2. 缺陷编号（步骤 5 基线取证后定稿）
- F-G1 摄取执行面 Python 独占（本批主修）
- F-G2 rag-go parse/stop/ingest 路由未挂载（parse control 未装配）
- F-G3 /api/v1/documents 未切 9382（入队点在 Python）
- F-G4 混流双跑断裂（P0 本体，方案 B 消除）
- D-4 验证项（无改码）
