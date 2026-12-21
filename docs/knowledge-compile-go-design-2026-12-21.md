# knowledge_compile Go 化——详细实现方案（2026-12-21，#9 另批设计定稿）

> 用户令：参考 RAGFlow 实现设计详细方案（本批=设计，不实施）。上游真源=ragflow
> `internal/ingestion/knowledge_compile`（16 生产文件 ~8700 行：writer 2186/consumer
> 1994/scheduler 1066/reader 777/其余 wiki_*/dedup/topic_merge/pool/event/dataset_log）。

## 一、域语义：knowledge_compile 是什么

**数据集级后处理编译**：每个文档解析完成后产生的 per-doc 编译产物（chunks/结构/wiki 贡献），
按 KB 维度**合并成数据集级知识产品**——四变体：`tree`（层级树）/`structure`（结构化抽取）/
`wiki`（wiki 页贡献合并）/`mindmap`。与普通解析的区别=**跨文档合并**（dedup/merge 需要看
KB 已合并态），因此需要 KB 级调度（同一 KB 的编译必须串行/互斥）与增量 dedup（避免全库扫描）。

python 时代四变体里 **mindmap/graphrag/raptor 已在我方 Go 落地**（rag `internal/kcompiler`+
`ingestpipeline/index_task.go` 数据集任务腿）。**缺=tree/structure/wiki 三变体+backlog
调度机械**（上游 Scheduler/Backlog/Claim 租约）。

## 二、上游架构五件套（职责+行为契约，逐文件锚点）

| 件 | 文件 | 职责与关键契约 |
|---|---|---|
| **Scheduler** | scheduler.go(1066) | KB 级调度：Publisher（§11.4）把文档 append 进 KB 的 **backlog**（`knowledge_compile_docs_backlog` 表,Option E）；`Claim` 返回（tenant+闭合批次）+**租约 TTL**（per-KB claim lease）；Ack/TouchClaim 带 claim token（不匹配=ErrClaimTokenMismatch）；生命周期状态机在 entity |
| **Consumer** | consumer.go(1994) | 数据集级后处理 worker（§11.5）：多实例消费；Reader/Writer/Deduper 经 Option 注入（测试用 FakeScheduler 替换）；IsStorageConfigured/StorageEngine/StorageDB=装配健康面 |
| **Writer** | writer.go(2186) | 数据集级合并产物持久化+文档删除时移除；**StructureBucket**（G1/G4）=结构合并单元（组粒度）；存储 schema 藏在 **DocEngine 抽象**后（§11.7，server 装配点注入 WithDocEngine）；wiki 产物分页提交+离库注释 |
| **Reader** | reader.go(777) | 增量 dedup 只读**所需**产物（绝不全库扫描——大 KB OOM 防线）；wiki staging 行 available_int=0（发布前不可见） |
| **Deduper** | dedup.go(241) | 组内折叠（in-memory）→数据集级折叠（**GroupedDeduper+LLMMergeDecider** §11.6——合并决策由 LLM 裁决）；topic_merge.go=主题合并 |
| **Pool** | pool.go(156) | CompilerJob=IO/LLM 有界共享全局池（编译任务并发上限） |
| **wiki 族** | wiki_*.go(~1300) | wiki 贡献（per-doc）→贡献合并→wiki map 存储→脏标记（wiki_dirty）→发布链 |
| **事件/日志** | event.go(151)/dataset_log.go(301) | 编译事件流+dataset_log kinds（stub 分版本） |

**依赖件**：DocEngine（engine 缝=rag 已有 enginehost/indexwrite）、DB（pipeline log 同库）、
LLM（LLMMergeDecider→租户凭据通道，同 dataflow leg 模式）、池（无外部依赖）。

## 三、落点方案：rag 仓 `internal/kcompile`（新包，复用既有调度骨架）

**为什么落 rag 不落 dsl**：依赖件全在 rag（enginehost/indexwrite/租户凭据/queue 消费）；
上游同形——knowledge_compile 与 task_executor 同进程（数据面），不是画布执行面。

### 3.1 分期

- **P1 调度机械**（~1.2k 行）：`Store` 缝三件（BacklogAppend/ClaimBacklog/AckBacklog——
  `knowledge_compile_docs_backlog` 表 python era 已在产）+`Scheduler`（租约 TTL/Ack
  token）+Consumer 主循环骨架（Claim→Reader→Dedup→Writer→Ack）——**先跑 mindmap 变体**
  （复用 kcompiler 已有实现替换 index_task.go 的进程内路径=把数据集任务从 worker 主循环
  摘到独立池，行为等价迁移，风险最低的验证载体）
- **P2 structure/tree 变体**（~2.5k 行）：StructureBucket 合并单元+Writer 的结构持久化
  （DocEngine 缝注入=enginehost 已有）+tree 层级链
- **P3 wiki 变体**（~1.5k 行）：wiki 贡献→合并→发布链（staging available_int=0 语义）+
  LLMMergeDecider（租户凭据通道=dataflow leg 同款 X-DSL 风格或直连租户凭据 store）
- **P4 事件/日志**：编译事件流+dataset_log kinds（stub 分版本对齐）

### 3.2 接线形态

- 入队：解析完成→`BacklogAppend(kbID, docID, variants)`（ingestpipeline Handle 收尾
  处挂 Publisher 钩子——与 RequestParse 同位）
- 消费：**独立 goroutine 池挂在 rag-worker**（不占 te.* 主循环——数据集任务与文档任务
  分池，对齐上游 compile pool 语义）；claims 表租约=CrashLoop 安全（TTL 到期回收）
- 配置缝：`RAG_GO_KCOMPILE_MODE`（off|mindmap|full）——off=现行为（index_task 进程内），
  渐进迁移零风险

### 3.3 测试策略

- 调度机械：sqlite 租约/claim-token 不匹配/backlog 闭合批次（metadata 测试形态）
- Deduper：组内折叠+GroupedDeduper 单测（LLMMergeDecider 接口 fake）
- Writer：DocEngine fake（enginehost seam 已有 fake 先例）
- 黄金对拍：wiki/structure 产物形状对拍 python era 样例（冻结程序先例）

## 四、风险登记

| 风险 | 缓解 |
|---|---|
| `knowledge_compile_docs_backlog` 表 prod 是否在产（python era schema） | P1 前探针：information_schema 实查；缺=ensure-db 黄金 DDL 补列（bin/bootenv 先例） |
| LLMMergeDecider 的 LLM 成本 | 决策调用有界（每批次 N 次）；配额走 D1b 通道 |
| wiki staging available_int=0 语义与检索面耦合 | P3 最后做（依赖 P1/P2 机械成熟） |
| 与 index_task.go 现存 mindmap 路径并存 | P1 用等价迁移验证后，index_task 收窄为 mindmap-only（最终收敛） |

## 五、不做什么

- 不动 dsl 仓（knowledge_compile 是数据面不是画布面——与 dataflow runner 的落点判据相反）
- 不在本批实施（设计定稿；实施=需求触发+排期，P1 起步约 1.2k 行）
