# dataflow runner Go 消费接线——概念与设计方案（2026-12-21）

> 承台账 #9（pyexit-remaining-work-2026-12-18.md「并行拍板」段）。判定基调=#10 已定（F-D1
> 守卫保留/零使用实证），本方案=未来 dataflow 产品化时的接线蓝图，触发条件=dsl-service
> 生产部署（D-T6-04）+产品需求出现。本文=设计定稿，非当批实施。

## 一、什么是 dataflow runner

**dataflow（画布摄取管道）**是 ragflow 产品形态里的一种 KB 解析方式：不用固定 parser_id
的内置解析链，而是让用户在画布上**摆组件图**（File→Parser→Chunker→Tokenizer→Extractor→…），
保存成 canvas DSL；文档解析时**按这张图执行**。与普通文档（task_type 空→build_chunks 固定
管线）相对，这类任务的 task_type 前缀为 `dataflow`/`dataflow_rerun`，payload 携带
`dataflow_id`（画布 id 或操作日志 id）。

**dataflow runner = 消费这类任务的执行器**。python 时代它不是一个独立进程，而是
`task_executor.py` 里的一个分支：`run_dataflow(task)`——按 dataflow_id 取 canvas DSL→
`Pipeline(dsl, runtime=IntellectRuntimeContext())` 图执行→输出归一化（chunks/json/markdown/
text/html）→嵌入→索引。**现状（2026-12-20 起）**：python task_executor 已退役，dataflow
任务在生产**无任何执行者**——Go worker 对它诚实失败（F-D1 守卫，`ingest.Load`→
`ErrUnsupportedTaskType`，任务行标 ERROR 不产错 chunks）；生产实证全历史 0 行任务+唯一
canvas 测试残留已归档。**"Go 消费接线"=给 Go worker 补上这个分支**。

## 二、现状与硬约束（设计输入，全部已核实）

| 约束 | 事实 |
|---|---|
| 模块环 | rag go.mod **不能**依赖 dsl：dsl 的 `internal/` 包对 rag 不可见（Go internal 可见性=仅 dsl 路径树内可导入），且 dsl go.mod `replace intellect-rag => ../intellect-rag`（服务 chat 宿主接线）使环形依赖在 CI 下载/版本仲裁上不可行 |
| 依赖闭包方向 | dsl 对 rag 的真实 import 仅在 `cmd/dsl-service/internal/boot/*`+`internal/agent/runtime/gormcredstore`（宿主接线层）；`internal/ingestion`+`internal/agent/{canvas,runtime}` 核心零 rag import（仅注释提及） |
| 底座已备 | dsl 仓 `internal/ingestion/pipeline`（wave6 移植：NewPipelineFromDSL/Run/ExtractPayload/KVClient 缝/builtin 注册表 15 模板/媒体缓存，20 测绿含 Run 端到端）+`internal/agent/{canvas,runtime,component}`（生产 chat 画布在用） |
| rag 侧已有 | ingestpipeline 五 caps 处理腿（chunkbuild/embedding/indexwrite）、taskqueue（claim/心跳/取消）、metadata store（同库 intellect_rag：user_canvas 就在 worker 可直读的 PG）、操作日志（OperationObserver） |
| 生产者 | 唯一入队点=rag-server `POST /api/v1/documents/{id}/dataflow-rerun`（dataflow_rerun.go：payload 必带 tenant_id/dataflow_id/kb_id，XADD te.0.common）；dataflow 首解析=canvas 保存触发（dsl python 时代面） |
| python 行为契约 | git 历史 `a7cd27cc9^:rag/svr/task_executor.py run_dataflow`：debug 短路→空输出仅记操作日志→五键归一化→无 q_N_vec 键则 LLMBundle 嵌入（progress 0.82）→标准索引尾流 |
| 零使用 | 生产 dataflow 任务全历史 0 行；dsl-service 生产未部署=创建面结构性不可达 |

## 三、三方案对比与选型

| 方案 | 形态 | 优点 | 致命缺点 |
|---|---|---|---|
| **A. dsl-service 画布执行 API（sidecar 调用）——选型** | dsl-service 新增 parse-canvas 执行端点（进程内包 internal/ingestion/pipeline）；rag-worker 认领后 HTTP 调用取 chunks，再走既有嵌入/索引尾流 | 零模块手术；管道底座在原仓消费（wave6 移植即为此）；组件运行时复用生产 chat 画布验证过的 LLM/组件接线；与既有服务拓扑一致（dsl-service=画布执行面）；dsl-service 缺位时=保持 F-D1 语义（零行为变化） | 多一跳进程内→网络调用（同 ns，延迟可忽略）；进度分量回调 v1 粗粒度 |
| B. 嵌套模块内联（dsl 划公共子模块供 rag import） | internal/ingestion+agent 闭包划出 `.../ingestion` 公共模块（去 internal/），rag 进程内直调 | 无网络跳；与 python 同进程形态对齐 | 划界横跨 agent/canvas+runtime+component+common+entity+parser+utility+storage…≈半仓 import 路径重写；gormcredstore 在 runtime 包内引 rag metadataapi——边界极脆；dsl 27-py 口袋仓稳定性风险；CI 需 GOPRIVATE 模块下载链 |
| C. dsl 侧独立 runner 二进制 | dsl 仓新二进制自建 redis 消费+嵌入索引 | 无模块问题 | taskqueue/嵌入/索引三套基建在 dsl 重复造轮（rag 已成熟）；双执行方拓扑复杂化 |

**选 A**。与既有「dsl-service=画布执行面、rag-go=摄取面」分工同构，也与 #10 判定的
三步同窗（dsl-service 部署→接线→F-D1 改造）严格对齐。

## 四、方案 A 详设

### 4.1 组件与数据流（时序）

```
kb-app/画布 UI → rag-server dataflow-rerun API（既有，不改）
  → XADD te.0.common {task_type:dataflow_rerun, dataflow_id, doc_id, kb_id, tenant_id, file?}
rag-worker（te.* 消费者，既有）
  → Loader.Load: isDataflowTaskType 命中 → dataflow leg（替换现 F-D1 fail 分支）
     1. 取 DSL: dataflow→user_canvas.dsl；dataflow_rerun→pipeline 操作日志行.dsl（新 metadata 读缝）
     2. 组装 execute 请求（task_id/doc_id/kb_id/tenant_id/inputs{file 存储引用}/override?）
     3. POST dsl-service /api/v1/ingestion/pipeline/run   ← 新端点
        dsl-service: NewPipelineFromDSL→Run（globals 种子/媒体缓存 KV/组件图执行）
        → ExtractPayload 终端载荷 → {output_format, chunks|json|markdown|text|html, state}
     4. 归一化（python 五键契约逐字）→ debug doc 短路（CANVAS_DEBUG_DOC_ID→仅操作日志）
     5. 无 q_N_vec 键 → embedding client 批量编码（kb.embd_id，progress 0.82 口径）
     6. 复用 ingestpipeline 既有 chunk→index 尾流（chunkbuild 字段对齐/indexwrite 写入）
     7. pipeline 操作日志行（metadata 写缝，画布调试视图/操作轨迹）
  → ACK
```

### 4.2 dsl-service 端点契约（新增）

- `POST /api/v1/ingestion/pipeline/run`
- 请求：`{dsl: <canvas DSL 对象或信封>, task_id, doc_id, kb_id, tenant_id,
  inputs: {name?, file?: <objstore 引用>, ...}, override_params?}`
- 处理：`ingestion.NewPipelineFromDSL(dsl, task_id, WithKV(redisBackend), WithDocumentID(doc_id),
  WithProgressSink(内存缓冲))` → `Run(ctx, inputs, override)` → `ExtractPayload(dsl, out)`
- 响应：`{output_format: "chunks|json|markdown|text|html|empty", payload: <归一前终端载荷>,
  state: <canvas state 快照>, run_ms}`
- 错误：组件失败/DSL 非法→4xx/5xx 带 `stage` 结构化错误（pipeline.errors.go stageError 透传）；
  **调用方（rag-worker）对 5xx=任务诚实失败（延续 F-D1 语义）**
- 超时：客户端侧=任务级（对齐 python 60*80s 语义取上限），服务端=可配；媒体缓存用 dsl-service
  自己的 redis KVClient（KVClient 缝注入，24h TTL 自清）
- 鉴权：内部信任头（与 kb-platform S-1 同族）+NetworkPolicy 白名单（rag-go pod→dsl-service svc）

### 4.3 rag-worker 侧新增

| 件 | 内容 |
|---|---|
| metadata 读缝 | `Store.CanvasDSLForWorker(tenantID, dataflowID)`（user_canvas 校租户）+`Store.PipelineLogDSLForWorker(tenantID, logID)`（操作日志行：dsl+pipeline_id）——纯 SELECT，表已在同库 |
| dataflow leg | `ingestpipeline/dataflow_leg.go`：DSL 取→execute 调用→五键归一化（逐字移植 python 分支含空载荷=仅操作日志）→debug 短路→嵌入（无 q_N_vec 键时，走既有 embedding client）→chunk 映射→既有索引尾流 |
| 配置缝 | `RAG_GO_DATAFLOW_RUNNER_URL`（空=保持现 F-D1 诚实失败→**上线零行为变化**，接线即翻）；超时/重试 env |
| 操作日志写缝 | `Store.InsertPipelineOperationLogForWorker(...)`（对齐 python PipelineOperationLogService.create 三调用点：空载荷/debug/rerun 记录） |
| 能力位 | HandlerCaps 增 `Dataflow bool`（=URL 已配+dsl 探活）——联锁语义沿用（不误报全能力） |

### 4.4 行为契约对照（python→Go 逐条）

| python run_dataflow 语义 | Go 落点 |
|---|---|
| dataflow→UserCanvasService.get_by_id 断言存在 | Store.CanvasDSLForWorker（ErrNotFound→任务失败） |
| dataflow_rerun→PipelineOperationLogService.get_by_id | Store.PipelineLogDSLForWorker |
| Pipeline(dsl, runtime, tenant_id, doc_id, task_id, flow_id).run | dsl-service execute（pipeline 包 NewPipelineFromDSL+Run） |
| debug doc 短路 | leg 内 doc_id==GraphRaptorFakeDocID 同族常量短路→操作日志 |
| 五键归一化(chunks/json/markdown/text/html/empty) | leg 内逐字移植（含"存在即用,空载荷=empty"口径） |
| 空输出→仅操作日志 return | 同 |
| 无 q_N_vec→LLMBundle 嵌入(progress 0.82) | rag embedding client（kb.embd_id）+progress 0.82 口径 |
| PipelineOperationLogService.create 三调用点 | Store.InsertPipelineOperationLogForWorker |

### 4.5 分期与回滚

- **P1（随 D-T6-04 dsl-service 部署）**：dsl-service execute 端点+KVClient/注册表接线+内部鉴权+NP 白名单
- **P2（rag 侧）**：metadata 三读/写缝+dataflow leg+配置缝（默认空=零行为变化）+caps.Dataflow
- **P3（接线翻转）**：生产 values 配 RAG_GO_DATAFLOW_RUNNER_URL→灰度验证（一条真实画布+txt/md/pdf 各一）→F-D1 分支自动退役为"URL 空时回退路径"（保留，永不删）
- **P4（v2）**：组件级进度回传（SSE/轮询，替换粗粒度"pipeline running"）、配额/计量（LLM 组件 token 计入 D1b 通道）、rerun 变体深化
- **回滚**：清 URL→回到 F-D1 诚实失败（任何时刻无损）

### 4.6 风险登记

| 风险 | 缓解 |
|---|---|
| LLM 组件画布（Extractor/Compiler）在 dsl-service 的模型接线 | chat 画布生产在用=已验证；execute 端点复用同 wiring；上线前用带 Extractor 的模板画布专项验证 |
| 超长画布执行阻塞 worker 并发 | 客户端超时对齐 python 上限；worker 并发=1（现状）无放大；v2 改异步作业 |
| 嵌入/索引双写语义（canvas chunker 产出的 schema chunk ↔ rag indexwrite 字段） | B 组 A2 已把 schema/chunker 同步入 rag internal/upstream=类型同源；映射层放 leg 内并加黄金对拍用例 |
| pipeline 操作日志表名/列与 python 遗产对齐 | 实施首日从 git 历史（a7cd27cc9^）核 python service 的表结构再写 Store 缝 |
| 媒体缓存跨进程（parser 在 dsl-service 产图，rag 侧不再消费） | 图像引用在 chunk payload 内带 MediaRef，索引时由 dsl-service 侧缓存 TTL 兜底；P2 验收含带图 pdf 画布用例 |

## 五、不做/已另路

- 普通文档解析（B 组 A2 已把 chunker 腿接进 rag ingestpipeline 分派表，与 dataflow 无关）
- 模块内联（方案 B）与 dsl 侧独立 runner（方案 C）——归档不采纳，理由见 §三
- 本方案不触发任何当批代码变更——触发条件=dsl-service 部署+产品需求（台账 #9 建议暂缓成立）
