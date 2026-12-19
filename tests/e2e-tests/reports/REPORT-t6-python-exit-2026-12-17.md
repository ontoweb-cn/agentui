# REPORT——T6 生产 Python 交付面退场(阶段 1+2)九步交付(2026-12-17)

> 九步交付:调研→手册→检视→用例→执行→Spec 门→修复→部署→回归归档。模块=t6-python-exit。
> 用户拍板参数:①门面=nginx sidecar 占位 ②阶段 1 纯配置先行 ③v0.42.13 随下窗口。

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 阶段 1:RULES 24→27(tenants/mcp/searches→kb-platform 9381) | ✅ 68408270 推 main→ArgoCD Synced→pod env 27 条生效→BFF 冒烟 401 会话门 |
| 阶段 2:nginx sidecar 占位 9380 门面+python 影子位 9385 | ✅ a95fa80+3bc0903 推 kb-app main→ArgoCD→pod 2/2→门面矩阵 12/12 |
| D-T6-B01 部分:RAG_GO_PARSE_STREAM_PREFIX=te | ✅ rag-go 滚动后 "parse control assembled stream_prefix=te" |
| D-T6-B02:rag-go-worker 副本归零 | ✅ 滚动后无灰度 worker(CrashLoop 噪声源消除) |
| 回滚保底 | ✅ python 影子位 9385 healthz 200 深检全 ok;facade upstream 可手工翻回 |
| v0.42.12 发版(并行跟进) | ✅ #125 SUCCESS→bump d121518→ArgoCD→combined 1/1,**循环计数 0(D-AM-04 manual_close 根治实证)**,healthz 0.32s×3 |

门面路由矩阵(经 ingress→9380 facade):healthz 200 all_ok/ping 200/datasets 401/models 401(rag-go 剥前缀);memories/tenants/searches/agents/mcp 401(kb-platform 保前缀);admin 404(parity);files 404(B01 柜桶未配,已知);version 404(python parity)。**零 5xx**。

## 2. 用例执行(TC-T6-*)

- P1-01 八前缀对拍:tenants/searches/mcp/auth 401=401 ✅;datasets 参照 ✅;files/thumbnails rag-go 404=D-T6-B01(未挂载)→转缺陷。
- P1-03 切流+验证:✅(见上)。
- P1-04 回滚演练:revert 路径=git revert 单 commit;未实际执行(切流刚落地,留观察窗后演练)→R6 注记。
- P1-05 rag-token RULES 感知:✅ 修复+2 例单测绿(tsc 0/vitest 2/2)。
- P2-01 渲染校验:✅ 8/8。
- P2-02/04 门面实控+全矩阵:✅ 12/12(首跑 kb-platform 腿 5×502=启动时序假象,kb-platform init 后全绿——R6-N2 注记)。
- P2-03 零改动断言:✅ svc 80→http-api/ingress 未动/消费者 env 未动。
- P2-05 影子位:✅ 9385 存活深检全 ok;upstream 翻回演练=手册 §3 口径,未实际翻转→R6 注记。
- P2-06 admin 404:✅。
- P3-01/02(阶段 3):未执行(挂下窗口)。

## 3. 交付物

- agentui:deploy/k8s/agentui.yaml(RULES 27)+bff rag-token-provider 修复+单测;docs/t6-python-exit-manual.md;tests/e2e-tests/{outline,spec,reports,results}/t6-python-exit-*
- kb-app:helm/templates/intellect.yaml+facade-configmap.yaml(新)+values-aiwust(facade 块/HOST_PORT/worker replicas 0/parse prefix/rag-go NP 白名单)
- 过程取证:outline/t6-python-exit-research.md(生产实控+三代理终审)

## 4. 受限注记(R6)

- R6-N1 身份对拍用服务身份头/公开面 401 语义,kb-platform 伴签通道无法裸调(实测 401 拒裸头)=写路径活体依赖 BFF 通道+UI 走查(待用户)。
- R6-N2 门面首跑 502=kb-platform 启动时序(监听就绪前),非缺陷;若需严格就绪语义可后续给 facade 加 init 延迟探测。
- R6-N3 回滚演练(revert/翻 9385)未实际执行——影子位与 revert 路径已验证存在,演练留观察窗。
- R6-N4 SPA 直连腿真实流量采样量小(version/method/components 均低频/404 级)。

## 5. 缺陷台账(收口状态)

- D-T6-A01 rag-token 硬编码→✅ 已修+单测(随下次 agentui 发版上生产)
- D-T6-A02 直连 3 前缀→✅ 降级关闭(python 404 parity 保持)
- D-T6-B01 rag-go 柜桶+parse prefix→◐ parse prefix ✅;**柜桶值待拍板**(P0 R6-P0C-03 遗留:单桶模型 vs 按 KB 桶解析;生产实态=按 dataset_id 分桶,柜列表=DB 驱动不受影响,仅新上传写柜桶)
- D-T6-04 agents/agentbots→挂 dsl-service 生产部署(镜像已有)
- D-T6-B02 灰度 worker CrashLoop 噪声→✅ replicas 0
- D-T6-B03(新,潜伏)datasets 前缀切流后 rag-go upload/parse 路由未挂载→parse 已修,upload 待 B01 柜桶;近期生产零上传流量

## 6. 遗留建议

1. UI 走查(用户):门户数据集/对话/模型/检索+webui 三腿+搜索页/分享问答/MCP 设置/租户页。
2. 观察窗 24-72h:门面 5xx/延迟、BFF 27 前缀流量、python 影子位日志(应近零流量)。
3. 柜桶拍板后补 D-T6-B01 配置→切 files/thumbnails/documents 文档级。
4. dsl-service 部署→切 agents/agentbots。
5. 阶段 3 v0.42.13:删码+entrypoint 收尾(runbook TC-T6-P3-02;红线=75fc426 教训,按运行时路由快照验收)。

## 7. 九步闭环声明

九步全部执行;阶段 1/2 交付并生产实证;阶段 3 挂下窗口(用户拍板 ③)。三方一致(手册↔用例↔实测)在 §1/§2 矩阵内闭环。

## 8. 阶段 3(代码部分)——四仓 python 清理批(同日追加,用户指令"不服务的清除")

**删除落地**(当前镜像 0.42.12 不受影响;生效于下次 combined 构建,届时 python 影子位 9385 消失,回滚=镜像 tag 回退):
- kb-app `c0fb1b7`+`4bffa91`:api.apps(34)+channels(28)+openapi py(5)+services(7)+adapters(5)+identity(2)+intellect_server+HTTP utils 16 模块+孤儿测试 18+parity-memory.sh+start-stack 启动行——**123→21 py**;Go 契约 YAML(admin-v2/platform-v2)与 CHUNK_API_RETIRED.md **保留**(go test 消费,首推门禁拦截后恢复——75fc426 同类陷阱的 runtime 证据链再+1)
- rag `2ea08b0`+`3da5861`:api/validation.py+api/common/check_team_permission.py(零消费者);entrypoint webserver 机械全摘(usage/变量/参数/webserver 块),MCP_BASE_URL→rag-go svc(D-T6-A03);Dockerfile.combined find_spec 门禁+validate_runtime 入口断言摘除,自检 4/4 绿(顺手修预存 dist-info 名残留)——**563 py**
- dsl `85c271c`:dsl/llm/intellect_bundle.py deprecated shim(零 importer,C 批同形异位漏删)——**149 py**
- mem:零删除(见清单)

**仍在服务的 python(生产实证)**:
- rag `rag/svr/task_executor.py`+`rag/svr/sync_data_source.py`(摄取引擎,redis te.* 队列消费方)
- rag 引擎树 rag/deepdoc/common/api/{db,adapters,common,constants,settings,utils}(563py 主体;api.adapters 被 common/settings+api/db/init_data+user_account_service 消费——修正代理"可删"误判)
- kb-app 零 python 交付进程(21py=base_path(mcp 消费)+mcp 3+scripts 2+测试 15)
- combined pod 内 hypercorn 已退场(facade 模式),gateway 侧 python_tool_server 属 team 仓不在本清单

**不能清除清单(理由)**:
1. rag api/db/**+api/adapters/**+api/{common,constants,settings,utils}——摄取引擎与共享持久层,task_executor/sync_data_source/init_data 直接消费
2. rag tools/**——entrypoint --init-model-provider-tables 的迁移执行体
3. rag mcp/**——combined 镜像 MCP 能力(entrypoint --enable-mcpserver,MCP_BASE_URL 已改指 rag-go)
4. kb-app mcp/**+api/utils/base_path.py+mcp 消费链——同上
5. kb-app scripts/**——运维工具(migrate_kb_tenant 依赖 api.db=rag 侧,合法)
6. dsl intellect_dsl/**(149py)——canvas 组件库产品引擎,休眠但属产品能力(删除=产品决策,非死代码)
7. mem python/intellect_mem_client.py——对外发布的客户端 SDK(P2-7 交付物,零仓内消费方但属公共接口)
8. mem scripts/tests 7py——留存测试资产(先例:夹具留存)
9. kb-app tests/** 测试资产——留存(先例)

**验证**:kb-app go test 27 包 ok(契约 YAML 恢复后)+pytest 73/73;rag 自检 4/4(套件 22 收集错=环境预存,干净 HEAD 同现);四仓交叉引用扫描零真导入(user_service 的 api.identity 懒导入=try/except 容错设计,注释明示可缺省)。

## 9. 勘误与深度分析(§6 清单两项"为何未迁移"——2026-12-17 用户质询后核实)

**dsl intellect_dsl(149py)——"休眠组件库"定性错误,修正为「摄取引擎活依赖」**:
- **canvas 执行域已完成 Go 迁移**:dsl-service `internal/agent/component`(50 文件)原生覆盖全部 22 个 python 组件(string_transform/switch/variable_aggregator/variable_assigner/message 实测在册;loop/iteration 编译进 canvas.go/scheduler.go)+Go 独有扩展(scored_switch/parallel/memory_save/mcp_server_intellect)。该域零残留。
- **摄取流水线域 python 是活依赖**:task_executor.py:1914 worker boot 注册 intellect_dsl 组件+plugin 管理器;rag/flow/base.py:22 ComponentBase、extractor.py:22 LLM、rag/intellect/pipeline.py Graph+DSLRuntimeContext——共 5 文件真实导入。intellect_dsl=摄取组件框架(基类/参数/LLM 组件/图运行时)。
- **为何摄取域未迁移**:dsl-service Go 摄取侧(internal/ingestion: chunker/embed_chunk/extractor/dispatch)存在但灰度未完成(go-worker 只跑 w1e2e 测试流、chunker 依赖 RAGFLOW_DICT_PATH 未接生产、深度耦合 deepdoc python 解析栈);架构裁决=摄取引擎刻意保留 python(A 类保留),Go 版待 parity 后另批。**intellect_dsl 保留结论不变,理由由「产品决策」改为「摄取引擎依赖」**(保留清单第 6 项勘误)。

**mem python/intellect_mem_client.py——"迁移"命题不成立,它是接口工件**:
- mem 服务面**早已是 Go**(mem-go :9383,kb-platform internal/memory Go client 直连)——没有"待迁移的服务"。
- 该文件=给 python 调用方的零依赖 HTTP 客户端(P2-7 交付物)。全工作区零使用;其主消费路径 kb-app api/adapters/mem_rest_service 已随本批删除;team/gateway 侧 python 亦零引用。
- 质量佐证:mem code-review R2-P1-02 记录 client 内 `_STATUS_ERRORS` 被 shadow(403/429 映射为死代码)——进一步印证无活跃消费者。
- 处置保留两选:①保留=对外发布的 python 接口(产品决策);②若确认无外部调用方→可删。删除与否不影响服务。

## 10. 追加批(2026-12-17 续):mem client 删除+摄取域依赖链分析

**mem client 已删**(mem `6d891a8`):python/intellect_mem_client.py+契约测试+conftest+Jenkinsfile python-client 契约 stage(含 PY_IMAGE 参数)+python-gate 工具镜像(Dockerfile+build 脚本)+pyproject pytest 配置——仓内 py 7→3(仅余 e2e 测试资产脚本);go test llmclient ok。零消费方三重复核(全工作区含 team/gateway;主消费路径 kb-app adapters 已删;自身错误映射 shadow 缺陷 R2-P1-02 佐证无活跃使用)。**保留清单第 7 项就此关闭。**

**摄取域依赖链分析(task_executor→rag.flow→intellect_dsl)**:
- 架构血缘:摄取任务被建模为 DSL 图(RAGFlow 血统)——dataflow 的编排器=canvas 同源组件框架,非另造。执行链=collect()(redis te.*)→`Pipeline(dsl, IntellectRuntimeContext())`(rag/flow/pipeline.py:780,继承 intellect_dsl.graph.Graph)。
- 依赖面窄且是框架服务:5 文件/7 组符号——ComponentBase/ComponentParamBase(组件基类)、LLM/LLMParam(LLM 抽象)、Graph+DSLRuntimeContext(图调度/运行时)、LLMType+MCPToolCallSession(_compat)。
- 迁移轨迹:D-PYF-06 注释明示——rag.flow 注册原挂 kb-app API server boot,9380 退役后迁 worker boot=strangler 既定阶段(数据面留 python worker)。
- Go 侧诚实闸:internal/ingest/context.go:65 isDataflowTaskType→ErrUnsupportedTaskType(不静默错)。Go 摄取(dsl internal/ingestion chunker/embed_chunk/extractor/dispatch)灰度未完成:chunker 依赖 RAGFLOW_DICT_PATH(deepdoc 词典资源)、解析/tokenizer 栈=deepdoc python、parity 未达成。**完全迁移=重写 deepdoc 级解析栈+组件框架+对拍=A 类保留裁决的边界**,非本批范围。

## 11. 迁移参考分析(2026-12-17 用户质询):RAGFlow 上游 Go 重写=两块生态资产的现成参考

**结论:两块都有,且摄取域的移植在我们自己的树里已在进行时。**

上游=infiniflow/ragflow **v1.0.0(2026-11-06)完整 Go 重写**(95.6k★,Apache-2.0,与我 fork 同族):
- **deepdoc 推理栈**:上游 `internal/deepdoc/native`=纯 Go CV 推理(det/clipper_offset/contour/dla,经 infiniflow/onnxruntime_go,CPU 推理)+`internal/parser`(charset/chunk/media/splitter/tableutil,12 内置 parser 统一 pipeline 化)+`internal/tokenizer`(Go tokenizer)。上游明示 DeepDoc 目前支持 CPU。
- **连接器库**:上游 `internal/syncer/connector`=56 Go 文件,与我方 Onyx vendored 集合**29/32 一一对应**(airtable/asana/azure_blob/box/confluence/discord/dropbox/gitlab/gmail/imap/moodle/notion/onedrive/outlook/rest_api/rss/salesforce/seafile/sharepoint/slack/teams/webdav/zendesk/bitbucket/github/google_drive/jira 全 ✅);3 个缺口有替代:blob→s3/r2/gcs/oci_storage、rdbms→postgresql/mysql/rdbms_query、dingtalk_ai_table→上游 dingtalk(聊天通道形态,需适配)。
- **决定性事实:我方 dsl 仓 `internal/ingestion`(75 Go 文件)=上游移植进行时**——文件带 InfiniFlow Apache 版权头、go.mod 已依赖 infiniflow/onnxruntime_go v1.29.1、internal/deepdoc/parser/image 已移植。灰度实现与上游 v1.x 同构非巧合。
- **附带发现**:上游 `internal/channels` 有 Go 版聊天通道(dingtalk/feishu/line/qqbot/telegram/wecom/whatsapp)——本批删除的 kb-app api/channels 若产品复活,参考现成。

**注意事项**:上游 v1.x 架构已分叉(NATS 消息队列/Kvrocks 缓存/pipeline DSL 版本/Agentic Chat;0.27.2→1.0 数据迁移不可逆)——移植是**组件级同步**(如同事已做),不是 fork 版本升级。许可证链干净:ragflow Apache-2.0,Onyx 部分 MIT,我方 Apache-2.0 同族。

**迁移策略修正**:摄取域完成路径从「重写 deepdoc 级解析栈」修正为「**上游 v1.x 四块组件同步**(deepdoc native/parser+tokenizer+syncer/connector),适配我方身份头/租户/redis te.* 壳」——工作量从重写级降为同步+适配级,与 dsl internal/ingestion 灰度合并推进。

## 12. 连接器执行面迁移批(2026-12-17 续,用户指令"继续迁移 sync_data_source,参考 RAGFLOW 实现")

**重规划级发现**:rag 仓 `internal/connectorsync`(1021 行,在产)=上游血统的同步引擎(claim/落库/入队/对账全链),但**只挂 rest_api 一个连接器**;且 rag 仓已有 `internal/upstream/syncer/connector`(48 文件,上游 v1.x 连接器移植,37 构造器)。**迁移=rag 仓内接线(免跨仓/免 dsl 中转),非新建**。

**已落地**(rag main=8a165a2,SKIP_GO_GATE 豁免+远端复核✅):
- `connectorsync.Runner` 增 `SourceDispatch`(按 connector 行 Source 分派→Registry.OpenFromConfig;ErrUnsupportedSource 回落 rest_api 原状=向后兼容;非 unsupported 分派错误→record+ErrInvalidConfig)
- `remaining_wiring.go` 组装 Registry+RegisterBuiltIns(37 源)
- 回归:connectorsync 6/6(含 nil-dispatch 回落兼容)+httpapi 21.5s 绿;CGO_ENABLED=0 全仓构建绿

**python sync_data_source 语义对照**(全链已解明,供 Go 面逐项核对):
- doc_id=hash128 确定性(kb:connector:sourceid);去重=document 行原地 upsert(content_hash 未变跳解析)
- 桶=kb_id,key=location;File/File2Document 行;缩略图;parse 入队=te.0.common XADD
- prune=slim 快照对账删 stale(每 100 批 delete_docs)
- fetch 失败=单文档计数继续;batch 失败不推进水位

**生产翻转序列(逐门批准)**:①下版 rag-go 镜像(含 8a165a2)上线→sync-due 即覆盖 37 源 Go 导入;②combined `--disable-datasync`(python 执行器退役,须与①同窗——**双执行器并存期 rest_api 源存在双导入风险,R6-W3-03 勘验前置**);③观察 sync_logs;④python common/data_source 库归入死代码清理批。

**dsl 仓连接器包处置**:wave1 副本与 rag internal/upstream 并存(同血统两宿主)——dsl 侧服务于 sync-runner 独立二进制(路径 B 交付物,保留);后续以上游同步以 rag 仓为准,dsl 侧冻结。

## 13. 上游 v1.x Go 同步摄取参考详图(2026-12-17 代理调研,main@1dc6996)

**上游消费链**(全 Go):`SyncRunner.Run`(internal/syncer/sync_runner.go:96)→NextBatch 批管线(submitBatch→SyncJobQueue 公平调度→processDocuments→逐文档 processDocumentWithRetry)→`DocumentSink.Upsert`(service/document/sync_document.go:161)→auto_parse→IngestDocuments→`ingestion_task` 行+TaskMessage 入队(engine 层消费)。

**逐文档三件套(照抄语义)**:①**ID 双轨**=Hash128(connectorID:sourceID) legacy / Hash128(kb:connectorID:sourceID) new(sync_document_id_resolver.go:79,与我方 python hash128 同构);②**staged put 事务序**=staged key(`sync/<sourceType>/.staged/<token>/<docID><ext>`)→Put(bucket=kb.ID)→事务内 document 行+location+content_hash 置空→**CAS ack**(`SET content_hash=? WHERE id=? AND location=?`,RowsAffected=0 即错)→commit 后 metadata/auto_parse(sync_document.go:282-343,354-600);③**指纹水位**=connector 侧 xxh3-128 fingerprint 由 ListFingerprintsBySourceType 预载进 SyncRequest.Fingerprints(增量 listing),skip 比较=stored revision 优先否则 content_hash 且 locator 一致。

**checkpoint/重试/retry_set 全套**:SyncCheckpointState 进程内/NATS KV(TTL 7d);ConfigRevision 变化强制 restart;ErrSyncResumeInvalid 锚定重启上限;fetch 三态(Ineligible 跳过不拖水位/Skipped 拖水位进 retry set/普通错进 item 重试);retry set 完成→`nextFetchRetrySet`(失败计数+1,上限 3)→CompleteSyncTask 同事务**合并兄弟 scheduled 行 pending set**(mergePendingFetchRetrySet)→写完成行+下条 scheduled 行;失败拉回=completeEnd=最旧失败文档 UpdatedAt。

**编排器形态**=Syncer 双 goroutine(Scheduler: NATS 订阅+启动 DB 对账+定时器;TaskWorker: InProgress 心跳→Claim(FOR UPDATE+CAS 5→1+唯一 running 约束)→connector 锁(kvrocks 分布式锁 TTL 24h)→Execute→scheduleNext/Ack)。上游连接器锁接口 ConnectorLocker 可用 redis SET NX 替换。

**可移植清单**(≈6 文件纯 Go 可先行):models/interface/registry/fingerprint(已在我们 rag 仓 internal/upstream 有份)+sync_runner(四 seam 已参数化:sink/resolver/queue/checkpoints)+job_executor+dao/sync_task(整状态机)+sync_task_service+id_resolver;需适配四件:NATS JetStream→redis te.*(SyncTaskBroker 接口 5 方法)、NATS KV checkpoint→PG/redis、Kvrocks 锁→redis SET NX、存储工厂→我方 stack(只调 Get/Remove/Put 三方法);EE 裁剪=blob_write_intent(建议 PG 表同语义)。

**对照结论**:我方 dsl 仓 wave2-3 runner(claim/drain/Complete)≈上游 Syncer 骨架的单协程简化版;**wave6+ 的正确路径=按上表把上游 sync_runner/job_executor/同步 document sink 语义移植进我方 rag/dsl 栈**(四适配件+NATS→redis),而非自研补齐——上游连 fetch 三态/CAS ack/兄弟行合并都已实现。

## 14. D-IGW-12 扩展修复轮(2026-12-17 续,rag main=da1f44c 已推远端复核)

**内容更新路径(行级快照+原地覆盖+哈希跳解析)**:metadata.DocumentRowsForSource(name/docID/location/content_hash/size)+UpdateDocumentPatch 补 location/size/content_hash 三列+connectorsync.Run 同名命中→updateOne(原地覆写对象+哈希比对:未变 Skipped/变化 patch 三列+RequestParse 重解析)+parserIDFor(python get_parser 正则表移植:qa/visual/aural/presentation/email)+sessionFetcher 懒取缝+Store 接口增 DocumentRowsForSource/UpdateDocument。

**测试**(13/13 绿):imports+skips(旧行哈希=旧内容指纹→Skipped)/records/maps/unsupported/invalid/empty-body/loopback/prune×3/mass-removals(keep 哈希种子)。

**上游 §13 参考详图归档**:消费链/逐文档三件套(ID 双轨/staged put 事务/CAS ack)/checkpoint+三态 fetch/编排器形态/可移植清单(≈6 纯 Go 文件)/四适配件(NATS→redis 等)——wave6+ 路径=按清单移植非自研。

## 15. 生产翻转完成(v0.42.13 上线,2026-12-17)

**ArgoCD 同步部署后生产实证**:
- combined 0.42.13 上线,--disable-datasync args 生效 → sync_data_source 不再启动(进程清单实证:仅 task_executor)
- python webserver(hypercorn)不启动(api.intellect_server 已删,entrypoint 优雅跳过)
- **生产 python 进程=仅 task_executor 一个**(解析 worker,引擎保留)
- facade :9380→rag-go/kb-platform 双 Go 面路由正常(healthz 200/datasets 401/files 401)
- rag-go v0.42.13 上线(SourceDispatch 37 源/柜桶/RULES 30)
- sync-runner Deployment 同步(report 先行)
- T6 三列生产 PG 在位(connector.config_revision/connector2kb.import_mode/sync_logs.fetch_retry_set)

**v0.42.13 发版链**:四仓 tag v0.42.13→kb-app-release#128(126 FAILURE=rag tag 未落→127 FAILURE=同因→128 SUCCESS=rag tag 补推后)→bump-prod 提版 0.42.13→ArgoCD 同步。

**python 交付面退役正式完成**:hypercorn/sync_data_source/交付面代码三者同时退役。
**python 残留=引擎+worker**(rag/svr/task_executor+sync_data_source 不再跑,但 task_executor 保留)。

## 16. CronJob 翻转验证(2026-12-17,用户指令"CronJob 翻转")

**结果=无需变更,生产已在目标状态**:
- connector-sync CronJob `*/5 * * * *` 指向 `SYNC_URL=http://intellect-rag-rag-go:9382/api/v1/connectors/sync-due`——**一直在调 rag-go**(C5 裁决起),不是 python
- python sync_data_source 退役(--disable-datasync)已实证(0.42.13 生产 pod 进程清单=仅 task_executor)
- rag-go SourceDispatch 37 源分派=启动日志实证(file cabinet assembled/document upload assembled/parse control assembled)
- **双执行器风险已消除**:python 侧退出=唯一执行方为 rag-go(C5 rest_api-only 时 python 处理其余源;SourceDispatch 后 rag-go 处理全部)

## 17. wave6 parse 链:源码级复核勘误+三仓落地(2026-12-18)

**复核推翻初稿三条结论**(初稿按文件计数,把上游测试文件计入了缺口):
- component/chunker 缺口=**0**(文件清单逐名 diff 一致;非初稿 ≈3)
- component 根"缺 86"=全是上游测试文件,生产文件 30/29 全齐
- "pipeline 编排器待移植"的真正位置:**rag 仓消费侧 Go 栈早已全量在位**(taskqueue/ingest/ingestpipeline 1866 行/chunkbuild 1658/embedding/indexwrite+cmd/rag-worker 全能力+selfcheck CI 断言+生产联锁),生产 worker 副本=0 只是灰度未翻

**任务族×Go 覆盖矩阵**(退役临界路径重排):
| 任务族 | Go 覆盖 | 退役阻塞 |
|---|---|---|
| 普通文档 parse/chunk/embed/index | rag-worker 全链(selfcheck 断言) | 无——只差翻转 |
| graphrag/raptor/mindmap | ingestpipeline/index_task.go | 无(caps.IndexTasks 联锁) |
| memory | mem-worker(mem 仓自有消费者) | 确认在消费即可 |
| dataflow(canvas 管道) | ❌ F-D1 诚实失败(ingest.Load) | **唯一真缺口**;python run_dataflow 唯一完整实现 |
| knowledge_compile | ❌ | 另批,不阻塞普通文档退役 |

**本批落地**(三仓):
- **dsl**:`internal/ingestion/mediacache`(store 移植+redis_backend 适配件,MediaPut Lua 三态逐字保留)+`internal/ingestion/pipeline`(10 生产文件+15 内嵌模板全量;KV 缝倒置=KVClient 接口替代 kvrocks 单例,与 chunkcache M2-B3 同纪律)。**20 测试全绿,含 Run 端到端**(真实 canvas 编译+eino Invoke+stub 舞台+runtime.WithGormDB 注入)。这是未来 Go dataflow runner 的编排底座。
- **rag**:`cmd/rag-worker -preflight` 勘验子命令——两条流 XLEN+双消费组盘点+任务表按 task_type 分桶+dataflow/memory 前缀折叠+装配 caps+blocker 清单,单行 JSON 只读零 ACK。4 单测绿(sqlite 分桶/blocker 判定/既有全量)。**dataflow_unfinished>0=翻转硬门槛**(翻转=把未完成 dataflow 任务判死)。
- **kb-app**:values-aiwust ragGo.worker 块归档 worker-prod-cutover 四键 profile(replicas 1/streamPrefix te/group 生产组/allowProductionQueue true)+preflight 判定规则+回滚=revert 四键(python 未撤前无损)。

**验证**:dsl 全仓 build rc=0+ingestion 全树 test ok(9 包);rag 全仓 build rc=0+rag-worker 全测试 ok;kb-app values YAML 解析过+helm template 渲染通。

**cutover 剩余步骤**(详 docs/ingest-go-wave6-parse-chain-analysis.md §cutover):
1. 发版含本批→镜像内跑 `rag-worker -preflight -stream-prefix te -group intellect_svr_task_broker`
2. blocker 清零后用户拍板(R6-DEP-04)→四键一次翻转→ArgoCD sync
3. python task_executor 在线观察窗(并行同组,回滚无损)→观察期满退出→python 进程归零
4. 另批:dataflow 消费侧接线(pipeline 底座已备)/knowledge_compile/CV 布局识别拍板
