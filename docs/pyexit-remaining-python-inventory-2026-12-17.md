# 四仓剩余 Python 不可删清单（2026-12-17）

> E5/pyexit 收尾期的 Python 存量盘点：哪些还不能删、挂在什么条件上、按什么顺序删。
> 得出方式：四仓 `git log --since=2026-12-14` + agentui REPORT §13-15/pyexit-final-t6-checklist
> + `deploy/k8s/agentui.yaml` RAG_GO_RULES 现值 + kb-app `helm/values-aiwust.yaml` 门面配置
> + rag `docker/entrypoint.sh` 启动块 + 各仓 `git ls-files '*.py'` 与 import 消费方 grep。
> 基线：四仓 main=simon 对齐于 kb-app `83ea380` / rag `63f2b6e` / dsl `2980794` / mem `6d891a8`。

## 0. 现态前提（本清单成立的环境）

- **RESTful 交付面已全 Go**：
  - BFF `RAG_GO_RULES` 27 前缀（agentui.yaml:137）＝ 9382 组×22（system×9/auth/tasks/retrieval/searchbots/models/datasets/chats/connectors/users/chat-channels/chatbots/providers/memories 前身 app-permissions 等）+ 9381 组×5（memories/messages/tenants/mcp/searches，带 `/intellect-kb` 基路径）；
  - combined nginx 门面（values-aiwust.yaml:114）`kbPlatformPathRegex: "(agents|agentbots|memories|messages|searches|tenants|mcp)"` 保前缀→kb-platform 9381，其余剥前缀→rag-go——**BFF RULES 里没有的 agents/agentbots 在门面层也已被 Go（kb-app agentflow）承接**（BFF 侧 agents 走 getRagBaseUrl→9380 门面）；
  - files/thumbnails 由 rag-go `internal/httpapi/files.go`、`file_commit_routes.go`、`documents_read.go` 承接；parse/stop 走 `RAG_GO_PARSE_STREAM_PREFIX=te`（D-T6-B01，柜桶另行拍板）。
- **12-17 stage3 删码已落**：rag 删 python webserver（`api.intellect_server` + api/apps 路由面，entrypoint 35-37 行注释）、kb-app 蓝图交付面 16 模块（c0fb1b7，123→21 py）、mem 删 python client SDK（6d891a8，"服务面早已是 Go mem-go"）。
- **prod 0.42.13**（kb-app `83ea380` 提版）带 `--disable-datasync`（values-aiwust.yaml:98-102，python sync 执行器退役、rag-go SourceDispatch 37 源接管）。
- **D10 双跑观察窗** 12-14 起算 ≥1 周（≈12-21 满）——影子位 9385 与 sync 回滚保底在窗口满之前不拆。
- **agents 执行引擎**（非路由面）仍欠 dsl-service 上 prod（D-T6-04，出图链已建；09904ec 注记）。

## 1. 结论总表

| 仓 | 剩余 tracked .py | 性质 | 能否删 |
|---|---|---|---|
| intellect-rag | 563（不含 upstream） | 引擎进程+引擎库+工具+测试 | **不可删**（详见 §2，按批走） |
| intellect-kb-app | 21 | MCP 能力链+ops 脚本+测试 | **不可删**（随删码镜像门/末批） |
| intellect-dsl | 149（不含 upstream） | python 沙箱执行器=产品功能+parity 测试 | **不在 E5 退役范围**，全部保留 |
| intellect-mem | 3 | 纯 e2e 测试工具 | 无生产欠账，删不删均可 |

## 2. intellect-rag：563 个的分类

### 2.1 引擎进程（prod 在跑 / 回滚保底）

| 模块 | 文件数 | 状态 |
|---|---|---|
| `rag/svr/task_executor*` + `task_executor_refactor/` | 22（其中 refactor 17） | **prod 在跑**（entrypoint `$PY -m rag.svr.task_executor -i … -t common`，entrypoint.sh:214）——管道流程执行 |
| `rag/svr/sync_data_source.py` | 1 | prod 已被 `--disable-datasync` 退役；entrypoint `ENABLE_DATASYNC` 块（:476）保留＝回滚保底 → **下批删** |

### 2.2 引擎依赖库（动一个引擎就崩，随大批删）

| 模块 | 文件数 | 说明 |
|---|---|---|
| `rag/flow/` | ~25 | pipeline/chunker/extractor/parser/tokenizer——rag.flow 组件（注册已迁 task_executor main，D-PYF-06） |
| `rag/app/` | 17 | 文档分块配方（naive/book/laws/paper/qa/resume/table/audio/email/manual/one/picture/presentation/tag） |
| `deepdoc/` | 37 | 文档解析器（pdf/docx/excel/epub/docling/mineru/figure…）；parserIDFor 对齐（f734c3d）的对拍基准 |
| `rag/llm/` | 12 | 模型适配层（embedding/chat/rerank/cv/ocr/tts/intellect_adapters） |
| `rag/nlp/` | 7 | 检索 NLP（query/term_weight/rag_tokenizer/synonym…） |
| `rag/graphrag/` | ~30 | GraphRAG 抽取/搜索全家族 |
| `rag/prompts/`、`rag/raptor.py`、`rag/qa_*.py`、`rag/benchmark.py`、`rag/settings.py`、`rag/intellect/`、`rag/advanced_rag/` | ~12 | 引擎杂件 |
| `api/` | 85 | db/services×31、db/migrations×17、db/joint_services×3、utils×14、settings、adapters/mem_protocols×3（task_executor 直接 import knowledgebase_service/pipeline_operation_log_service 等） |
| `common/` | 103 | config/connection/log/metadata utils；**`common/data_source/` 37 连接器**＝sync_data_source 的库（Go SourceDispatch 已接管运行，代码随下批） |
| `agent/` | 3 | runtime、dsl_service_backend——被 task_executor/dataflow_service import（agent 型任务后端；dsl-service 上 prod 前的执行通道） |
| `rag/utils/` | 22 | base64_image/raptor_utils/ob_conn/minio… |

### 2.3 工具与门禁（独立保留，不随引擎退役）

`scripts/`×7、`tools/scripts/`×7（mysql/postgres_migration、db_schema_sync、cutover_*）、`ci/validate_runtime.py`+`ci/test_validate_runtime.py`、`check_comment_ascii.py`、`intellect_deps/download_deps.py`、`example/sdk/`×4（SDK 示例）。

### 2.4 测试资产（145+22）

`test/`×145（unit_test 含 identity readonly/identity writer guards/migration lock scope＝pre-push 门禁引用用例；task_executor_refactor 17 个回归）、`tests/`×22。测试随对应实现批走，门禁用例在 rag Python 全退场前保留。

### 2.5 MCP 说明

rag 仓**已无** `mcp/*.py`（stage3 已清）；entrypoint 保留 `--enable-mcpserver` 能力（`MCP_SCRIPT_PATH=/intellect/mcp/server/server.py`，脚本实体由 kb-app 仓提供，见 §3）。prod helm 未启用该开关；MCP 协议面由 rag-go `internal/metadata/mcp_server.go` 承载（D-T6-A03：MCP 回打面＝rag-go 数据面）。

## 3. intellect-kb-app：21 个的构成

| 文件 | 消费方 | 删除挂点 |
|---|---|---|
| `mcp/server/server.py`、`mcp/client/client.py`、`mcp/client/streamable_http_client.py` | entrypoint `--enable-mcpserver` 能力链 | 删码镜像门/末批 |
| `api/utils/base_path.py` | 被 `mcp/server/server.py` import | 同上 |
| `scripts/start_mem.py` | `scripts/start-stack.sh` | 本地栈启动器退役时 |
| `scripts/migrate_kb_tenant.py` | ops 迁移工具 | ops 退役时 |
| `test/*`×11（含 mcp 契约、identity、start_mem env、migrate_kb_tenant 用例） | 门禁 | 随实现批走 |

蓝图交付面已删净（c0fb1b7），无路由面欠账。

## 4. intellect-dsl：149 个——不在退役范围

`intellect_dsl/tools/sandbox/*`（python 沙箱执行器）、`component/`、`_compat/` 等是 **dsl 引擎的产品功能**（流程 python tool 节点执行环境），不是 E5 退役债；`tests/`（parity 对拍 harness、fakehost_py、sandbox）是闸⑧ 门禁依赖。dsl-service 未上 prod（D-T6-04）不改变此定性——上 prod 后这些代码反而从"待部署"变"在役"。

## 5. intellect-mem：3 个——无欠账

`scripts/kbapp-live-e2e.py`、`tests/e2e-tests/fixtures/mem-go-p19/counting_proxy.py`、`tests/e2e-tests/scripts/p19_e2e.py`——纯 e2e 工具；服务面早已 mem-go（Go），python client SDK 已删（6d891a8）。

## 6. 删除时序（挂点驱动）

| 批次 | 触发条件 | 内容 |
|---|---|---|
| ①下批 | `--disable-datasync` 稳定窗（建议 ≥1 周零回切） | `rag/svr/sync_data_source.py` + `common/data_source/` 37 连接器 + entrypoint `ENABLE_DATASYNC` 块 + 相关 data_source 测试 |
| ②影子位 | D10 观察窗满（≈12-21）+ 门面/切流无回退 | kb-app values `HOST_PORT=9385` 影子位、facade 回翻通道注释 |
| ③大批 | dsl-service 上 prod（D-T6-04）+ agent 任务引擎 Go 化 + task_executor 无生产职能 | `rag/svr/` 任务引擎 + `agent/` + `rag/flow`/`rag/app`/`deepdoc`/`rag/llm`/`rag/nlp`/`rag/graphrag`/`api/db`/`api/utils`/`common` 全树 → **python 服务面归零点** |
| ④末批 | ③ 稳定 | `mcp/*`（两仓）、entrypoint python 块、ops scripts、残余测试 |

## 9. intellect-rag 迁移完成度清单（2026-12-18 深挖定稿；§8 的细粒度对账）

> 依据：四代理 fork 对照 + E5 audit v8 + W1-B2/B4/B5/C1/C3/E2 验收记录 + worker-prod-cutover
> REPORT + W-D 十八轮预演实录。分母=tracked py 563（不含 upstream），其中引擎树约 313。

### 9.1 已完成迁移（Go 在役+验收锚，python 对应物已删）

| 域 | Go 承接 | 验收锚 |
|---|---|---|
| RESTful 路由面（315 规则分母） | rag-go httpapi 243+kb-platform 面；stage3 删净 | audit v8：分母 168、裁决覆盖 16/16、阻断 0 |
| 检索栈（rag/nlp 7） | internal/lexical（词权重/同义词/查询解析+简繁归一） | golden 24/24+9/9、端到端 8/8 |
| 摄入全流水线四能力 | W1-B2（真实嵌入 2560 维、ES+Infinity 双后端） | 本机真切流 10 场景 PASS；W-D 预演 v18 再证 |
| 任务执行器（队列/心跳/重试/取消） | B5 全套+ReserveWorker+XAUTOCLAIM | 八例 PASS；D-T6-B02 命名根治 v0.42.14 在役 |
| 分块字段级对拍 | B4-2/4-3（position_int/表格独立/父子块） | pdf/docx 字段级全绿 |
| 连接器同步（37 源） | SourceDispatch+sync-due CronJob+sync-runner | 生产实跑 42704；prod 已 --disable-datasync |
| GraphRAG 检索+RAPTOR 编译 | C3 三切片+global search 消费面 | 真回包引玄存储+SSE 同形+79 行新词汇 |
| chat/completion | A1+A-full+SSE 句级推送 | 活体 200；doc_aggs 已关 |
| files/file_commit | B6 系 8 路由+读面 21+share 写腿 2 | 10.57MiB PDF 全链验收 |
| 对象存储 | objstore 读写/Copy/Presign | 23 上游驱动零使用不迁 |
| MCP server | rag-go internal/metadata/mcp_server.go | python mcp/ 已删 |
| schema 迁移 14/17 | cmd/migrate（003/004/008/011/012/013/014） | 真库回滚演练逐字节一致 |

### 9.2 进行中（本列车在飞）

| 项 | 状态 | 解除 |
|---|---|---|
| W-D native worker 出图轨（CGO=1+词典束/模型随镜像+selfcheck 闸前移） | v0.42.15 构建中（amd64 预演 v18 五 caps 全真） | 出图 SUCCESS→bump 锚点→ArgoCD 上车→TC-4-04~08 |
| 解锁后第一批删码 | sync_data_source+common/data_source 37 连接器+ENABLE_DATASYNC 块 | disable-datasync 稳定窗满 |

### 9.3 未完成迁移（python 仍承载的真实欠账）

| # | 项 | 规模 | 阻塞点 | 解除条件 |
|---|---|---|---|---|
| 1 | task_executor 引擎树（rag/svr 22+agent 3+api 85+common 103+rag/flow 25+rag/app 17+deepdoc 37+rag/llm 12+rag/nlp 7+rag/graphrag 30+rag/utils 22） | ≈313 | prod python 在跑；CGO=1 出图轨在飞 | W-D 出图+切流→第一批删码 |
| 2 | sync_data_source+entrypoint 保底块 | 1+37 连接器 | disable-datasync 稳定窗 | 第一批删码 |
| 3 | agent/runtime+dsl_service_backend | 3 | dsl-service 未上 prod（镜像 v0.42.15 已出待部署） | agents 切流 |
| 4 | migrations 001/002/006 | 3 | 裁定不移植（第二真相/破坏性 DROP 双闸门） | 006 生产执行+重叠 id 裁定=删码硬前置 |

### 9.4 有意不迁/上游无 Go（R6-PYI 跟踪）

resume 解析 9+surname（上游亦无 Go）；graphrag 构建侧 leiden/社区报告（上游 watershed 替代已承接）；figure_parser（架构性替代已承接）；blob/webstack/yangming/dingtalk_ai_table 连接器（fork 亦无）；model_group/evaluation（上游废弃/stub 对齐）；intellect_adapters（本仓特有，factorycatalog 已对应——待核）；conf/models 104+deepdoc 新 parser=E1 增量回收（翻案后升级待办）。

### 9.5 非生产面（随批走）

scripts 7/tools 7/ci 2/tests 145+22——随对应实现批退役；identity readonly 用例=pre-push guard 引用，python 全退场前保留。001/002 迁移脚本保留 Python 形态豁免（裁定在案）。

## 7. 证据索引

- RULES 27 前缀现值：agentui `deploy/k8s/agentui.yaml:136-137`（09904ec，12-15 复切=c71782c 回滚的恢复）
- 门面/影子位/datasync/kbPlatformPathRegex：kb-app `helm/values-aiwust.yaml:70-74、98-102、103-117、114`
- rag entrypoint：`docker/entrypoint.sh:35-37（交付面退场注释）、58（MCP_SCRIPT_PATH）、214（task_executor）、476（sync 循环）、483（mcp）`＋`ENABLE_PLATFORM_SERVER/RAG_CASCADE_SERVER` 为 Go 进程（:310/:354）
- stage3 删码：kb-app c0fb1b7（123→21）、rag 2ea08b0、mem 6d891a8；wave6 894e9d7；阶段 2 a95fa80；提版 83ea380
- 前序权威：agentui `tests/e2e-tests/reports/REPORT-t6-python-face-exit-2026-12-14.md` §13-15（D-T6-08 挂死根因=Quart dev server 单事件循环+sync DB，be47e81 定案）、`docs/pyexit-final-t6-checklist.md`
- 文件计数：四仓 `git ls-files '*.py'`（rag 563 排除 upstream；dsl 149 排除 upstream；kb-app 21；mem 3），2026-12-17 实测

## 8. ragflow fork Go 方案对照（2026-12-17 补：§2 引擎树能否参考 ragflow 迁移）

**定性：本地 `/home/simon/projects/ragflow`（gitee wustbd/ragflow fork，HEAD `5a7711176`）就是 intellect-rag 的 Go 上游源**——`internal/upstream`（~706 文件，upstream.lock 锁 `b05535a8c`）即按 `scripts/upstream-manifest.txt` 清单从该 fork 回收；fork 自身 3645 个 go 文件、测试密度高（ingestion 334/service 267/agent 235/deepdoc 202 个 _test.go），并持续合并 ragflow 上游 main（上游本身在 Go 化，PR #22914~22927）。**结论：引擎树不存在"没有 Go 方案"的问题，§2 的保留 python 是"差生产切流"+"有意不迁"，不是缺方案。** 迁移已按 ADR-0001~0004（摄入自研权威/API 按域切片/数据访问自研权威/未迁表归属登记）治理推进大半（W1-B2 全流水线、B5 执行器、B4 字段级对拍、C1 检索栈、C3 graphrag 切片均已交付验收，见 rag `docs/go-migration-remaining-tasks-2026-11-29.md`）。

### 8.1 逐族对照（fork Go vs §2 python 保留面）

| Python 族（§2） | fork Go 对应物 | 覆盖 | 备注 |
|---|---|---|---|
| rag/svr/task_executor(22) | `internal/ingestion` Ingestor+IngestionTaskService+pipeline_executor+progressstore（**NATS JetStream 队列**，heartbeat/cancel/重投语义齐） | ~90% | broker 协议不同（Redis Stream→NATS） |
| rag/flow(25) | `internal/ingestion/pipeline`+`component/chunker`(10 组件，含 group/hierarchy)+golden/python/live parity 测试 | ~95% | 配方=15 个 JSON DSL 模板（builtin_registry.go embed） |
| rag/app(17 配方) | 15 模板+chunker 组件；**缺 resume**、tag 仅组件（extractor_tag）无模板 | ~85% | 上游另新增 enriched/summary/outline 模板 |
| deepdoc(37) | `internal/deepdoc`(301)+`internal/parser`(207)：pdf 原生+**本地 ONNX**（OCR DB 后处理与 Python 差≈4e-5/DLA 10 类/TSR 6 类）、docx 走 office_oxide cgo、xlsx/epub/eml+msg/docling/mineru/opendataloader/paddleocr/tcadp 全有 | ~85% | **缺 resume/9 文件**（连带 rag/nlp/surname）；figure_parser 架构性替代（ImageItem+MediaRef+VLM describeImage）；rag_tokenizer=C++ cgo（internal/binding/cpp，即 rag 仓 vet 报缺失头的 office_oxide/rag_analyzer 族） |
| rag/nlp(7) | `internal/tokenizer`(cgo)+`internal/service/nlp`(query_builder/term_weight/synonym/wordnet)+tiktoken-go(cl100k 离线词表) | ~85% | surname 缺（resume 连带） |
| rag/llm(12) | `internal/entity/models`（ModelDriver 接口+~100 provider 分派，含 GPUStack 全实现/TEI）+`conf/models/*.json` 104 个 provider（superset of intellect 60）+`service/model_factory`（tenant_model 三表解析 APIConfig） | ~90% | intellect_adapters.py 无对应（本仓特有层）；cv_model 走多模态 ChatModel；键管理=tenant_model_instance.api_key+脱敏 |
| api/db/services(31) | `internal/dao`(67 非测试)+service 域 | 27/30 | 缺 file_share_member（自研已有）；model_group 有意废弃（dropAbandonedModelGroupTables）；evaluation 仅 stub |
| api/db/migrations(17) | fork=AutoMigrate+semver 共享标记（`mysql_migration.database.version`）；intellect-rag=自研 `cmd/migrate` 编号制（已交付 003/004/008/011/012/013/014） | 双轨已定 | D-C 裁定自研权威，fork 标记体系不对齐本仓 001-016 |
| common/data_source(实际 26) | `internal/syncer/connector`（24/26：缺 blob/webstack/yangming/dingtalk_ai_table；Go 独有 7：bigquery/gcs/r2/azure_devops/oci/xquik/sitemap）+完整调度循环（NATS 唤醒+DB 对账/租约锁 5s 提前/增量窗口 checkpoint/PruneRunner 半集阀语义） | ~92% | **intellect-rag connectorsync SourceDispatch 已消费 fork 的 RegisterBuiltIns**（8a165a2） |
| agent/(3) | 无 dsl-service 客户端对应（fork `internal/agent`=本地 eino 画布引擎+40 组件+60 工具） | 0%（有意） | 该层归 dsl 仓（C2 裁决）；dsl-service 上 prod 后本仓 agent/ 即退役 |
| rag/graphrag(30) | 检索侧完整（`service/graph` 注释即 "Matches Python rag/graphrag/search.py::KGSearch"）；构建侧=mindmap/structure/wiki/NER 替代体系，**无 leiden/社区报告生成器/graphrag checkpoint** | ~55% | 与 C3 裁决一致（跟随上游 watershed，不迁 PSI/Python 语义管线） |
| rag/raptor(1) | `knowledge_compiler/tree` watershed 变体（替代 UMAP+GMM） | ~80% | 算法有意分歧（产物语义等价，不逐位一致） |

### 8.2 迁移行动三分法（2026-12-17 用户裁定修订：§8.4）

1. **已迁且收口（无需动作）**：路由面（rag-go httpapi 243 条）、检索栈（lexical 8/8 对拍）、connectors（SourceDispatch 37 源）、migrations（cmd/migrate）、KG 检索+KC 切片、词法、对象存储（objstore 覆盖 fork storage 四驱动的现网需求）。
2. **Go 方案已在仓内、差生产切流（=§2 大头的退役钥匙）**：`rag-worker` 已具备 Parse/Chunk/Embed/Index 四能力（W1-B2 真实嵌入+真切流验收、B5 多实例/心跳/XAUTOCLAIM），prod 副本=0 卡两道闸：**D-T6-B02**（灰度 args 零职能致 TTL CrashLoop→部署形态修复）+**R6-BB-2**（`allowProductionQueue` 翻转+界面触发）。切流完成即可停 `rag/svr/task_executor`+`sync_data_source` 并执行批次①删码。注意 rag-worker 用自研 ingestpipeline 薄层+Redis Stream（保持与 python 队列互投），**不是** fork 的 NATS Ingestor——参考 ragflow ≠ 换 broker。
3. ~~有意不迁（维持 ADR 登记，不翻案）~~ → **已按用户裁定重评估，见 §8.4**（裁决原则：0 使用 ≠ 不迁移，默认对齐 ragflow 实现；逐项处置见重评估表）。

### 8.3 可选增量（E1 纪律按需切片）

fork 领先 vendored 副本的部分若被需求触发可按 manifest 加清单回收：deepdoc 新 parser（301 vs 99——xlsx 内嵌图片/email msg/pptx OOXML 等已在 fork 就绪）、engine 新后端（serenedb/vastbase=pgvector 语义、oceanbase 高亮）、conf/models 目录增量（104 vs 60 provider）、pipeline 模板体系（未来启用非 naive 配方时的正道）、storage 四驱动（minio/s3/oss/gcs——现网仅 minio，按 ADR-0004 登记制不主动迁）。

### 8.4 "有意不迁"重评估（2026-12-17 用户裁定）

> **裁决原则（用户，12-17）**：0 使用 ≠ 不迁移——原"按需回收/有意不迁"默认翻转为**对齐 ragflow 实现、跟踪上游、需求出现即立项**。原表述"维持 ADR 不翻案"作废；ADR-0002/0003 的"自研权威"结论不变（那是实现归属裁决，不是不迁），变的是"缺口项"的默认处置：从被动等待改为主动对齐+登记跟踪。

| 原处置项 | 重评估 | 对齐 ragflow 的实际含义 | 处置 |
|---|---|---|---|
| graphrag 构建侧 leiden/社区报告 | **订正——本就已是"对齐 ragflow"**：上游主动以 watershed/mindmap/structure/wiki 替代 PSI 体系，C3 切片已跟随 | 对齐=用上游替代体系（已在做）；检索侧完整 | ✅ 已对齐，维持；社区报告生成=上游 wiki 体系承担，跟踪上游 |
| figure_parser | **订正——上游架构性替代即 ragflow 实现**（ImageItem+MediaRef+VLM describeImage+DLA caption 合并） | 对齐=采用上游替代（现网已在用） | ✅ 已对齐，维持 |
| model_group 废弃 / evaluation stub | **订正——上游有意废弃/上游本身是 stub**，对齐 ragflow=接受现状 | 无动作 | ✅ 已对齐，维持 |
| resume 解析器+配方+surname | fork Go **也无** resume（上游未 Go 化）——"对齐 ragflow"无可对齐物 | 跟踪上游 Go 化进度；出现简历 KB 需求时按上游 Python 语义立项自研（上游 Python deepdoc/parser/resume 为规格基准） | 📋 登记跟踪（R6-PYI-01），需求触发即立项 |
| blob/webstack/yangming/dingtalk_ai_table 连接器 | blob=上游改走上传 API（对齐=用上传 API）；webstack=上游 rss/sitemap 替代（对齐=启用 rss/sitemap 模板）；yangming/dingtalk_ai_table 为本仓特有，fork 也无 | 需求出现时：网页抓取用 rss/sitemap（零开发）；yangming/dingtalk_ai_table 需自研 connector（接口=Validate/OpenSync/OpenPrune，参考 rest_api.go 样板） | 📋 登记跟踪（R6-PYI-02） |
| **conf/models 60→104 provider** | fork 侧纯数据文件增量，**可立即对齐**（低风险：catalog JSON+manifest 登记） | 立即回收 | 🔧 **纳入回收清单（w2-parse 邻座新清单）** |
| **deepdoc/parser 增量**（99→301 的新 parser：xlsx 内嵌图/msg/pptx OOXML/somark 等） | fork 已就绪，**可立即对齐**（E1 再同步纪律，注意 F-NT-1 补丁重打） | 立即评估回收 | 🔧 **纳入 E1 增量评估（随下列车）** |
| storage 四驱动 / engine 新后端（serenedb/vastbase=pgvector） | 现网 minio+ES/Infinity；对齐=按需求回收 | 需求出现即按 C3 切片模式回收（上游现成，成本低） | 📋 登记跟踪（R6-PYI-03） |
| MCP 交付面归 kb-app / agentic 编排归 dsl 仓 | 归属裁决（非缺口），fork Go 形态（go-sdk 3 工具/eino 画布）已作为两仓实现的参考基准 | 维持归属；kb-app/dsl 演进时参考 fork 同名包 | ✅ 维持 |
| **pipeline 模板体系**（15 JSON 模板） | 未来启用非 naive 配方的正道就是回收上游 pipeline（ADR-0002 §6 失效条件已预登记：非 naive parser_id 出现即触发） | 对齐=届时按 C3 模式回收 ingestion pipeline 全量 | 📋 维持预登记触发器 |

**落地动作（纳入九步交付外的工作线，非本步阻塞）**：① E1 再同步评估提前到下列车（deepdoc/parser/catalog 增量）；② R6-PYI-01/02/03 三条跟踪项入 rag 台账。
