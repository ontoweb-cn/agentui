# Spec：全 Go 摄取 + 新成员投影（go-ingest-cutover）

日期：2026-12-12 ｜ 状态：**用户已预授权**（指令原文=P0 方案 B 与 D-4 留待项继续实施）
调研：outline/go-ingest-cutover-research.md ｜ 大纲：outline/go-ingest-cutover.md

## 缺陷清单与处置

| 编号 | 缺陷 | 处置 |
|---|---|---|
| F-G1 | 摄取执行面 Python 独占（task_executor 36989 唯一 worker；桶模式与 rag-go 写入失配→页面上传解析必 FAIL=P0 本体） | **修**：启 rag-worker（生产闸门显放）+停 task_executor |
| F-G2 | rag-go parse/stop/ingest 路由未挂载（RAG_GO_PARSE_STREAM_PREFIX 未设→attachParseControl 拒装） | **修**：start-rag-admin.sh 加 env，重启 rag-server |
| F-G3 | /api/v1/documents 未切 9382（ingest 入队点仍在 Python 面） | **修**：bff/.env 规则 15 条目，BFF 重启 |
| F-G4 | 混流双跑断裂（parse/dataflow/memory 同流，两 worker 互踩） | **消除**（单消费方后不复存在）；代价=D-1/D-2 边界 |
| D-4 | ensure-on-miss 无真机验证 | **验证项**：TC-ENS1-01~06（无改码） |
| F-E1 | （实施中若出现 worker 能力位缺段/依赖断）现场编号 | 按启动 note 处置 |

## 实施清单（步骤 6）

1. dev-loop/start-rag-admin.sh：+`export RAG_GO_PARSE_STREAM_PREFIX='te'`（注释：parse control 装配条件）
2. dev-loop/start-rag-worker.sh 新建：
   ```bash
   source env.sh; cd intellect-rag
   export CGO_ENABLED=0
   export RAG_GO_WORKER_DB_DRIVER='postgres'; export RAG_GO_WORKER_DB_DSN="$PG_DSN"
   export RAG_GO_MINIO_BUCKET='rag-go-files'           # 与 rag-server 同桶=单桶自洽
   export RAG_GO_SERVICE_CONF="$HOME/workspace/intellect-rag/conf/service_conf.yaml"
   exec go run ./cmd/rag-worker --stream-prefix te --group intellect_svr_task_broker \
        --allow-production-queue >>"$DEV_LOOP_LOGS/rag-worker.log" 2>&1
   ```
3. bff/.env：RAG_GO_RULES += `/api/v1/documents=http://127.0.0.1:9382`（15 条目）
4. 停 task_executor（PID 36989）；**不重启 9380**（memories 面不受影响）
5. 重启顺序：rag-server → rag-worker → BFF
6. dev-loop/start 脚本族全量重启步骤注释更新（SERVICES.md 承载）

## 边界声明（R6，写入手册并进报告专节）

- R-1 dataflow/memory 任务无消费方（混流边界，Go 产能对齐前暂停）；本地 Ingestion pipeline agent 暂停
- R-2 CGO=0：PDF 版面解析降级 naive；生产 CGO 构建复原
- R-3 专用 parser_id 回落 naive（既有口径）
- R-4 webui(9119) 知识上传入队无消费方（C 类独立入口暂停）
- R-5 注册 fixture 经 API（前端无注册页）
- R-6 GPUStack embedding 依赖外部服务（活体验证于 TC-ING2-03）

## 回归口径

组1→组2→组3→组4 顺序；既有面回归（datasets/agents/tenants/memories/models/users/me）收尾；
P1 批关键验收（users/me 真名、tenants 昵称）抽检不回退。报告 reports/REPORT-go-ingest-cutover-2026-12-12.md。
