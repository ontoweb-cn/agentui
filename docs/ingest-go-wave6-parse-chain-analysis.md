# 摄取域 parse 链(189 缺口)细化分析(2026-12-17 初稿,2026-12-18 源码级复核修正)

> 基于 dsl 仓 internal/ingestion 与上游 ragflow v1.x internal/ingestion 全量对比 + rag 仓消费侧实测。
> **v2 修正(2026-12-18)**:初稿按文件计数得出的"component 根缺 86/pipeline 缺 41"系把测试文件计入;
> 源码级复核(生产文件逐仓 diff+符号级依赖盘点)推翻了三条关键结论,本文已按复核事实重写。

## 摄取管道全景:两条路径

```
connector sync 产出文档
    ↓ 上传对象存储(bucket=kb_id)
    ↓ 创建 document 行 + File/File2Document 行
    ↓ XADD te.0.common(parse 任务入队)
    ↓
task_executor 消费侧(当前=python)
    ├─ 普通文档 → build_chunks() → 分块/嵌入/索引     ← rag 仓 Go 栈已全量实现
    ├─ graphrag/raptor/mindmap → 数据集级索引任务      ← rag 仓 Go 栈已实现(index_task.go)
    ├─ dataflow* → Pipeline(intellect_dsl graph)      ← 唯一无 Go 实现(F-D1 诚实失败)
    └─ memory* → mem 域(mem-worker 自有消费者)         ← 已有 Go 归属
```

## v2 复核:生产文件真实差距(修正初稿三处)

| 子域 | 初稿结论 | v2 复核(仅计生产文件,排 _test.go) |
|---|---|---|
| component/chunker | 我 120 vs 上 123,缺≈3 | **0 缺口**:文件清单逐名 diff 完全一致 |
| component(根) | 缺 86 | **0 缺口**:生产文件 30/29 全齐;86 全是上游测试文件 |
| **pipeline** | 缺 41 | 生产文件 10(其余 31 是测试);**2026-12-18 已移植**(见下) |
| knowledge_compile | 缺 49 | 生产文件 16,~8000 行;**另批**(canvas 编译面,不影响 cutover) |
| service | 缺 44 | 生产文件 9,~2700 行;上游形态=摄食服务层;rag 仓已自有等价面 |
| task(编排执行) | 缺 20 | 生产 10;rag 仓 ingestpipeline(1866 行)+chunkbuild(1658)+embedding+indexwrite 已自有实现 |
| chunkcache/mediacache/indexdoc | ≈0 | mediacache 1 文件 **2026-12-18 已移植** |

**依赖盘点**:pipeline 包所需 24 个跨包符号(canvas.Compile/DecodeFromDSL/WithComponentFactory/runtime 进度回调族/globals.SeedIngestionGlobals/schema 参数结构族/utility.NormalizePDFPages 等)在 dsl 仓**全部在位**;agent/canvas+runtime+component 子strate 完整(生产文件我方 27/16/50 vs 上游 22/16/46,只多不少)。

## 2026-12-18 已落地(本批)

1. **dsl 仓 `internal/ingestion/mediacache`**(新):store.go 上游逐字移植 + **redis_backend.go 适配件**(上游 engine/kvrocks.Client 的 go-redis/v9 同语义实现,MediaPut Lua 三态逐字保留)。8 测试全绿(含 miniredis 真 Lua 实测:配额拒绝/重复 digest 免计费+补写/字节溢出)。
2. **dsl 仓 `internal/ingestion/pipeline`**(新,10 生产文件+15 内嵌模板):编排查器全量——canvas 编译/Run 编排/globals 种子/进度 sink 扇出/终端载荷提取/builtin 注册表(naive→general 别名)/parser_config 清洗合并/页码 fail-fast。KV 缝=上游 kvrocks 单例倒置为 `KVClient` 接口(与 chunkcache M2-B3 同纪律)。12 测试全绿,**含 Run 端到端**(真实 canvas 编译+eino 图执行+stub 舞台,`runtime.WithGormDB` 注入)。
3. **rag 仓 `cmd/rag-worker -preflight`**(新):worker-prod-cutover 只读勘验——两条流 XLEN+双消费组盘点(pending/lag)+任务表按 task_type 分桶(未完成/失败)+dataflow/memory 前缀折叠+装配 caps+blocker 清单,单行 JSON。2 单测全绿(sqlite 分桶+blocker 判定)。
4. **kb-app values-aiwust 注记**:worker-prod-cutover 四键 profile(replicas/streamPrefix=te/group=生产组/allowProductionQueue)+preflight 判定规则,归档在 ragGo.worker 块注释。

## rag 仓消费侧 Go 栈(初稿遗漏的关键事实)

**rag 仓已有完整 parse 执行栈,非"等待移植"状态**:

| rag 包 | 生产行数 | 职责 |
|---|---|---|
| internal/taskqueue | — | redis te.* 队列(XADD/XREADGROUP/claim/心跳),生产组名=python 同款 |
| internal/ingest | — | runner/heartbeat/progress/envelope/HandlerCaps |
| internal/ingestpipeline | 1866 | handler+pipeline+compile+index_task(graphrag/raptor/mindmap) |
| internal/chunkbuild | 1658 | 分块(section/merge/children/table/markdown) |
| internal/embedding | 715 | 嵌入客户端 |
| internal/indexwrite | — | 索引写入/读缝 |
| **cmd/rag-worker** | — | **worker 二进制:全能力+selfcheck 出图闸+生产联锁**(guardLiveQueue/requireHandlerWithLiveQueue/caps 五真才放行 live 队列) |

生产现状(2026-12-17 D-T6-B02):rag-worker 副本=0,灰度(w1e2e+test 组),python task_executor 独占生产队列。
**⚠ 出图闸现状注记(2026-12-18 评审修正)**:selfcheck 目前是**子命令在库**;其 CI 出图闸接线在 W-D native 轨
分支曾落地后于 6433bc2 回滚(kb-app build-rag-go.sh+Jenkinsfile 回滚到 v0.42.14 状态)——现行 release 出图
CGO=0,本机 CGO=0 实测 selfcheck caps=`parse:true 其余全 false`(装配**全或无**:chunk 缺→embed/index/index_tasks
级联 false),联锁必拒 live 队列。**caps 五真前置=CGO=1 native worker 出图轨(W-D,见 rag docs/native-worker-arm64-handoff-2026-12-18.md)**。

## 与 python task_executor 退役的关系(v2 重排)

| 任务族 | Go 覆盖 | 退役阻塞 |
|---|---|---|
| 普通文档 parse/chunk/embed/index | ✅ rag-worker 全链(镜像内 selfcheck 断言) | **无**——只差翻转 |
| graphrag/raptor/mindmap | ✅ index_task.go | 无(联锁要求 caps.IndexTasks=true) |
| memory | mem-worker | 确认 mem-worker 在消费即可 |
| **dataflow**(canvas 管道) | ❌ F-D1 诚实失败 | **唯一真缺口**;python run_dataflow(rag.flow+intellect_dsl 图)唯一完整实现。dsl 仓 pipeline 包本次已就位=Go 实现的编排底座,消费侧接线另批 |
| knowledge_compile | ❌ 另批 | 不阻塞普通文档退役;阻塞知识库编译域 |

## cutover 路径(代替初稿的"执行序列";W-D=构建轨上游,本文=部署轨下游)

0. **构建轨 W-D(前置,rag docs/native-worker-arm64-handoff-2026-12-18.md)**:native-builder 镜像
   (trixie+CGO 工具链+词典束/模型)→CGO=1 rag-worker 出图→selfcheck 五 caps 全真→release 镜像换装。
   **CGO=0 出图镜像 caps=parse only(2026-12-18 本机实测)→联锁必拒→此步不完成翻转不可能**。
   本机 arm64 实施见 agentui tests/e2e-tests/outline/native-worker-arm64-research.md(评审修正版 runbook,
   F-NWD-01~09 缺陷清单)。
1. **现在**:preflight 勘验(镜像含本批+W-D 后)→ `rag-worker -preflight -stream-prefix te -group intellect_svr_task_broker`
2. **判定**:blocker=dataflow 未清→python 排干或确认弃用;caps 不全→修镜像;无 blocker→可翻
3. **翻转**(R6-DEP-04 用户拍板):values 四键一次改(replicas 1/te/生产组/allowProductionQueue true)→ArgoCD sync
4. **观察**:python task_executor 保持在线回滚窗口(并行消费同组=先认领者处理,回滚=revert 四键)
5. **退役**:观察窗过后 python task_executor 退出(combined args 追加 --disable-taskscheduler 类等价物)→python 进程归零
6. **另批**:dataflow 消费侧接线(dsl pipeline 包已备好底座)/knowledge_compile/CV 布局识别(需拍板)
