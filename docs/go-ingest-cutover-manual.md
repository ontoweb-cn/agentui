# 全 Go 摄取 + 新成员投影 · 维护者手册（go-ingest-cutover）

日期：2026-12-12 ｜ 前置：切流 P1 批（REPORT-cutover-p1-batch-2026-12-12.md）

## 1. 文档摄取链（方案 B 全 Go ingest）

**新姿态**：上传→入队→解析→分块→向量化→索引全链在 Go 侧闭环，Python task_executor 退出。

- 上传（知识库页/`POST /api/v1/datasets/{id}/documents`）：rag-go 落对象存储（单桶 `rag-go-files`）后**自动入队**（upload.go scheduleParseAfterUpload）；`POST /api/v1/documents/ingest`（重新解析）、`parse`/`stop` 均走 rag-go parse control。
- 入队流：Redis `te.{0,1}.common`（组 `intellect_svr_task_broker`）。
- 消费方：`cmd/rag-worker`（dev-loop/start-rag-worker.sh，`--allow-production-queue` 生产闸门显式放开），
  能力位 parse/chunk/embed/index/index_tasks 全 true 才允许吃生产队列（缺位启动即拒并打印位图）。
- 存储一致性：worker 与 rag-server 同 `RAG_GO_MINIO_BUCKET=rag-go-files`（单桶读=单桶写）——
  P0「单桶/多桶分裂」在摄取链内消除。
- 生效自查：worker 启动日志 `ingest pipeline assembled …`（各能力位+embedding_model+object_storage+doc_engine）；
  `ingest stage unavailable reason=…` 逐段给出缺配。

**已知边界（重要）**：
1. te.* 混流任务现状（P2 批 2026-12-12 修正，原 R-1 表述已推翻）：
   - **memory 任务已灭绝**——`queue_save_to_memory_task` 是纯 REST 替代（直调 mem-server
     `POST /api/v1/messages`，持久 task 行+幂等键），te.* 零 memory 生产者；消费等价物=mem-worker
     （memory_task 表租约+唤醒+reconciler）。无需任何消费实现。
   - **dataflow 任务有防误执行闸**——rag-worker internal/ingest/context.go `isDataflowTaskType`
     （前缀匹配，对齐 Python collect 分派）→ 诚实失败（progress=-1 附"dataflow pipeline runner"原因），
     **绝不静默当普通 parse**。本地 Ingestion pipeline 型 agent（dataflow 重跑）暂停；恢复=Go 管线
     runner 落地（方案 B：dsl-service 转发+worker 收尾，组件 Go 版已在 intellect-dsl
     internal/ingestion/component 未注册；方案 C：内联重建）——触发条件=实际用量出现。
2. **CGO 原生模式（实测可达）**：worker 需 CGO=1（rag_analyzer 分词本体依赖 CGO，CGO=0 时 chunk=false→生产闸门拒启）。
   start-rag-worker.sh 经 `build-native.sh --env` 自足输出配方（office_oxide 头/四库/ORT rpath/-tags=static/
   W2_MODEL_DIR），env 文件落 dev-loop/.native-env.sh（属主可控，约定 §4）。原生模式下 **DeepDoc PDF 版面路径可用**
   （启动日志 `DeepDoc analyzer ready`）；专用 parser_id（paper/book/qa/table/resume/audio/picture/email/laws/
   presentation/tag）仍回落 naive（parser_select.go 既有口径，非本批引入）。
3. 专用 parser_id（paper/book/qa/table/resume/audio/picture/email/laws/presentation/tag）Go 未实现，
   一律回落 naive（parser_select.go 既有口径，非本批引入）。
4. webui(9119) 知识维护直连 Python 9380：其上传入队后同样无消费方——**webui 知识上传在本地暂停**（C 类独立入口，
   不在 agentui 链路）。

## 2. 新成员投影（D-4 口径）

- 注册（`POST /api/bff/auth/register` → 网关 members/register；前端暂无注册页，fixture 经 API）→
  登录 → 首调 `users/me`：rag-go 无 user 行时 **EnsureUserShell 自动建壳**（user+membership@0000 租户），
  昵称先合成（`mem_<id>`）；kb-platform identity syncer 增量 tick（~60s）后镜像有行，**下次 users/me 自愈**
  为网关 displayName/email（合成占位谓词防覆盖）。
- 与旧 seed 脚本关系：seed-tenant-membership.sh 仍可用（幂等+enrich 段），但新成员**不再依赖手工 seed**——
  ensure+enrich 自愈路径为主。

## 3. 排查速查

| 现象 | 含义 | 处理 |
|---|---|---|
| worker 启动即退 `refusing to consume the live queue` | 生产闸门 | 加 `--allow-production-queue`（确认能力位全 true） |
| `--allow-production-queue refused: handler cannot finish the pipeline (capabilities …)` | 管线缺段 | 读启动 `ingest stage unavailable` note 补配置 |
| 解析进度 -1 `Can not find file …` | 桶模式失配（历史 P0） | 确认 worker 侧 RAG_GO_MINIO_BUCKET 与 rag-server 同值 |
| 文档永 UNSTART | 入队失败 | rag-admin.log 搜 `parse not enqueued`/`parse control` |
| 新成员昵称合成值 | syncer 未 tick | 等 ~60s 再调 users/me；查 kbapp-go.log identity sync users=N |
| dataflow 重跑无响应 | 混流边界（边界 1） | 预期暂停，非故障 |
