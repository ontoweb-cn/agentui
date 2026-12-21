# REPORT-dataflow-wiring-p2p3（#9 方案 A 实施+P2 收口）-2026-12-21

> 九步交付。范围=P2（RULES 盘点+两条/document_store 判定/UI 回归=R6）+P3（dataflow leg
> 双侧代码）+评审遗留（13/14/15）。设计=docs/dataflow-runner-go-wiring-design-2026-12-21.md。

## 0. 结论摘要

**dataflow 产品化三步同窗走完前两步**：dsl-service 部署（前批）→ 接线代码（本批，双侧
落库）→ F-D1 改造（=本批 leg 设计的内置形态：URL 翻转即激活）。生产生效=v0.42.18+
列车（本轮代码晚于 v0.42.17 dsl 提版线 7712ad8）+worker env 两键（kb-app values 增配）。

| 项 | 结果 |
|---|---|
| P2-1 BFF 盘点+RULES | ✅ 盘点=BFF `/agents/*` 走 adapter 面（租户绑定 Adapter，sessions/completions 自持）与 RULES 正交；两条 `/api/v1/agents,/api/v1/agentbots→9381` 已入表（agentui pod env 32 条实证） |
| P2-2 UI 级回归 | R6（用户会话，R6-FU-01 同款） |
| P2-3 document_store 判定 | ✅ **fake 形态不阻塞**：摄取画布组件链（文件→chunk）不消费 DocumentStore——dsl execute 端点真实画布链测试为证（R-DSS-15 结案） |
| P3 rag 侧 | ✅ metadata 三缝+Load 穿透开关+handler 调度+dataflow leg+配置缝+caps.Dataflow（ingest/ingestpipeline/worker 全绿） |
| P3 dsl 侧 | ✅ POST /ingestion/pipeline/run（ExtractPayload 终端提取+五键探测+gorm 入 ctx+共享 token；三测绿） |
| 评审遗留 | 13=运维门（节点升级后 NP 收窄，无动作）；14=模板注记已落（前批）；15=已结（见上） |

## 1. 实施明细

### rag 侧（0b1e6ceee，main+simon 双推）
- `internal/metadata/dataflow_pipeline.go`：CanvasDSLForWorker（user_canvas 租户域读）+
  PipelineLogDSLForWorker（pipeline_operation_log 读）+InsertPipelineOperationLogForWorker
  （create() 非数据集分支移植：文档行驱动五组字段+canvas 标题覆盖，契约=git 历史
  `815705725^` 逐字）
- `internal/ingest/context.go`：Loader.DataflowPassThrough（URL 空=false=F-D1 诚实失败
  **逐字保持**；true=穿透到 handler）
- `internal/ingestpipeline/dataflow_leg.go`：取 DSL→execute 调用（X-DSL-Token/
  80min 超时/python 上限口径）→五键归一化→空=操作日志+done→非空=runPipeline 复用
  （嵌入 0.82+索引尾流一体）→操作日志三调用点
- handler 顶部调度（前缀口径=python collect 同款）；caps.Dataflow 信息位；
  cmd/rag-worker 双处接线（Loader 开关+ConfigureDataflowRunner）
- 测试：归一化七例/runner 契约（httptest:token+路径+任务体）/F-D1 未接线钉住/
  **Load 穿透用例**（穿透不落 -1）/metadata+ingest+ingestpipeline+worker 全绿

### dsl 侧（83b15f0 合流后推送，main+simon）
- `cmd/dsl-service/internal/server/ingestion_pipeline.go`：端点实现（NewPipelineFromDSL+
  WithKV(runtime redis Provider→mediacache RedisBackend)+WithDocumentID+gorm 入 ctx
  （chat /run 同款）+Run+**ExtractPayload 终端提取**+五键探测收口）
- 响应={output_format,payload,state}；坏 DSL/缺 task_id=400；终端提取失败=422
- 测试三例全绿：happy（真实路由链 auth→信封解包→Run→chunks）/401 姿态/400 校验
  ——**测试即 R-DSS-15 判定载体**

## 2. 受限注记

- R6-DW-01：UI 级画布执行回归待用户会话（R6-FU-01 同款）。
- R6-DW-02：生产翻转待 v0.42.18+ 列车——代码晚于 v0.42.17 dsl 提版线；翻转配置=
  rag-worker env 两键（RAG_GO_DATAFLOW_RUNNER_URL/TOKEN，值来自 dsl-service-secrets，
  kb-app values ragGo.worker envFromSecretRefs 增一条）+URL 空时零行为变化。
- R6-DW-03：RULES 活体路径探针未做——combined 新 pod bash 非 bash 态（/dev/tcp 不可用）
  且容器无 curl；两条新条目与既有 30 条走同一 RULES 机制（pod env 32 条实证），
  机制级证据充分，路径级探针待探针工具面恢复。
- R6-DW-04：dataflow 首解析的生产者面（canvas 保存→入队）仍缺（python queue_dataflow
  已删）——rerun API（rag-server dataflow-rerun）是当前唯一入队点；首解析入队随
  dsl-service 部署后的产品面补齐（另批）。

## 3. 九步闭环声明

调研（BFF 盘点+双侧锚点+python 契约历史挖掘）→实施（rag 8 文件+dsl 3 文件）→
测试（rag 四件+ssl 三件全绿）→部署（RULES 两条已上产生效；P3 代码随 v0.42.18）→
报告+台账+记忆。
