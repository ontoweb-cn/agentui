# REPORT — B 组迁移判定批（2026-12-20）

> 九步交付。用户规则：对照上游 RAGFlow Go 实现，有 Go 解决方案的项参考迁移并删 python；没有的保留。
> 上游真源：fork `gitee.com/wustbd/ragflow` main=`b05535a8c`=锁定 tag `upstream-lock-b05535a8c`。
> 调研：`outline/bgroup-migration-research.md`；Spec：`spec/bgroup-migration-spec.md`（批准门问询无应答，按推荐 A2 执行，本报告 §6 留痕）。

## 1. 结论摘要

| 判定组 | 项 | 处置 |
|---|---|---|
| 迁移 | B2 13 分块模板、B3 音频、B4 title_chunker、B6 figure | 上游 15 模板 JSON + 10 chunker 组件（9,530 行）+ schema/globals + 父包闭包 + chunkcache + billing stub + rag/prompts + modelcontext + storage(裁剪) 同步至 rag `internal/upstream`；`ingestpipeline` 新分块腿按模板 JSON 分派表接线；storage 缝由 worker 装配注入 objstore 适配器 |
| 删码（随迁移） | rag/app ×15、rag/flow ×25、figure_parser.py、query.py、task_executor.py | 43 py 删除，口袋 **70→27** |
| 保留 | B1 评测、B5 resume（+nlp 依赖闭包）、B8 dingtalk、B9 SM4 | 上游无 Go，python 原样保留 |
| 闭环注记 | B7 chunk_feedback、query.py 替代、rag/flow 主体的上游 pipeline 对应 | 无动作/删 |

**关键工程形态（A2 窄缝同步）**：不引入 eino/gonja——上游 `runtime.Component` 契约仅 Invoke 单方法，rag `internal/upstream/ingestion/runtime` 窄 shim（Component/Registry/Metadata/UserFacingError/TrackIO/Report*/CanvasState/WithTimeout，语义上游逐字）；供应链零增量（go.mod 无新增 require）。

## 2. 判定依据（上游实证）

1. 上游 python `rag/`、`deepdoc/` 树在 fork tag 处已整体删除——上游 Go 重写完全替代。
2. `builtin_registry.go` 15 模板 + aliases（naive→general）；`template/*.json` 15 份组件图。
3. chunker 组件 24 文件/9,530 行；`Invoke(ctx, db, inputs)` 数据缝；OneChunker 自证覆盖 picture/audio；TitleChunker 对位 paper/book/laws；PageChunker 对位 presentation；TokenChunker 对位 email。
4. 我们 parse 腿已在产上游 parser（`parser_select.go`），dedicated parser_ids 此前回落 naive（分块腿缺口=本批补齐点）。
5. B6 图注=media_dispatch Image2Text VLM 链实存；B5 resume 上游零对应（extractor "resume"=断点续跑）。

## 3. 交付物（rag 仓，未提交待令）

**新增**：
- `internal/upstream/ingestion/runtime/runtime.go`（窄 shim，~250 行）
- `internal/upstream/ingestion/component/`（29 父包文件+schema 11+globals 1+chunker 24）+`chunkcache`+`service/billing/stub.go`+`rag/{prompts,res}`+`modelcontext`（上游逐字，import 改写）
- `internal/upstream/storage/`（types/memory 上游逐字 + factory/move 适配件——云 SDK 后端裁剪，SetBackend 注入缝）
- `internal/ingestassembly/storageseam.go`（objstore→upstream storage.Storage 适配器+装配注入）
- `internal/ingestpipeline/chunker_dispatch.go`（分派表+buildChunksViaComponent）+`chunker_dispatch_test.go`（4 测）

**修改**：`ingestpipeline/pipeline.go`（buildChunks 加 ctx+分派）、`handler.go`（调用点）、`ingestassembly/assembly.go`（storage 缝接线）、`ingestpipeline/handler_test.go`（驱动空导入 modernc→glebarez，见 §5-②）。

**删除**：43 py（git rm，`rag/app`、`rag/flow` 整树+figure_parser/query/task_executor）；golden 再生成器三件的 python 依赖随删——黄金件已入库，再生成前置=`git checkout <本批删码前提交> -- rag/app rag/flow rag/svr`。

## 4. 验证门实测

| 门 | 结果 |
|---|---|
| CGO=0 全仓 `go build ./...` | ✅ |
| go vet（ingestpipeline/ingestassembly/upstream/ingestion/storage） | ✅ 净 |
| gofmt 我方新文件 | ✅（上游原样文件按既定策略不重排） |
| gatecheck 四闸（data-authority/worker-scope/secret-hygiene/adr-consistency） | ✅ 全 PASS |
| `internal/ingestpipeline` 全套件 | ✅（153.7s，驱动改 glebarez 后） |
| `internal/chunkbuild`+`internal/ingestassembly` | ✅ |
| 分派表/注册表/globals/QA 散文语义四单测 | ✅ PASS（散文→0 chunk=QA 数据集语义钉子，CGO=0 可跑） |
| QA 模板 CGO=1 活体（full-r3 builder 容器+词典束+TAB 问答夹具） | ✅ PASS（分派四测全绿，0.094s） |
| 全量 `go test ./internal/... ./cmd/...`（CGO=0+词典，FAIL 过滤复跑） | ✅ 零 FAIL |
| rag-worker selfcheck 五 caps | 不在本批验证范围（随 v0.42.17 列车出图闸），本批不触部署 |

## 5. 实施轮缺陷与坑（F-BGM-*）

1. **F-BGM-01（P1，测试面）**：glebarez(go-sqlite) 与 modernc.org/sqlite 双注册 `"sqlite"` 驱动——同一二进制同时链接即 init panic。实证：生产 rag-server/rag-worker 仅链 glebarez（`go list -deps`）**无生产险**；ingestpipeline 测试二进制因新链拖入 glebarez 与 handler_test 的 modernc 空导入相撞。修=测试空导入统一 glebarez（仓内 kgraph 注释先例+schemamigrate 先例）。
2. **F-BGM-02（P2，工具坑）**：full-r3 builder 为 commit 镜像，ENTRYPOINT 继承 `/bin/sh`——`docker run … bash -c` 被当 sh 脚本名。修=`--entrypoint /bin/bash`（F-NWD-12 同款再+1）。
3. **F-BGM-03（P2，闭包判定）**：上游组件父包为互联整体，逐 helper 抽取不可收敛——按 build 误差改判全顶层同步（29 文件），并顺带补 `chunkcache/billing/rag.prompts/modelcontext` 四小包。parent_helpers 手工抽取件在与上游原件冲突后删除。
4. **F-BGM-04（P2，活体环境）**：QA 活体两道坎——①树内 `binding/cpp/cmake-build-release` 残留 **11-30 darwin Mach-O .a**（F-NWD-14 同款残留未清，容器 Linux 链接器直接 undefined）；修=容器内以烤件 `/opt/ragflow-native-libs/tokenizer-cache/librag_tokenizer_c_api.a` 覆盖摆位后再编译。②QA 模板语义=**问答对数据集**（TAB/CSV 记录），散文输入 0 对=设计内行为（python qa.py 同款）——测试夹具改 TAB 问答形态，另补散文→0 chunk 语义钉子（CGO=0 可跑）。
5. **F-BGM-05（注记）**：golden 再生成器（n5-b42/go-w1b2/c1-nlp）import 被删 python 模块——冻结程序化处理（§3 删除段），不影响已入库黄金件。
6. **F-BGM-06（注记）**：CGO=0 套件中 QA 活体应 SKIP 不应 FAIL——Init 错误含 "cgo required" 时转 Skip（manual §5 有 CGO=1 容器复跑口令）。

## 6. 批准门注记

Spec 批准门问询（A1/A2/A3 工程形态）未获应答；按九步「用户已预先授权时全程自主」以推荐方案 A2 执行。范围判定本身（迁/留清单）完全来自用户指令规则，无自由裁量。

## 7. 受限注记（R6）

1. **tag 模板 LLM 词条抽取不随本批**：上游无 tag 模板；chunk 形状走 GeneralChunker，LLM 关键词/词条层（extractor tagsOn 链）留待后续批。
2. **媒体 ASR/图注模型分派腿随闭包在库但未接线**：media_dispatch/dispatch_model 已同步编译，生产接线（音频转写、图片图注的模型调用）属模型分派面，未在本批 worker 路径激活——picture/audio 数据集的文本分块已通，媒体增强待模型分派批。
3. **PDF 裁图**（OneChunker on-demand crop）依赖 db 解析缝——worker 以 db=nil 调用（裁图降级为 WARN），源 PDF 直取路径（bucket/path 载荷）不受影响。
4. **上游 chunker 测试未随批拷贝**（40+ 测试文件含重型 fixture）——以我方分派单测+QA 活体+黄金件 parity 为准；上游测试资产拷贝留作后续加固批。
5. **commit/push 未执行**——待用户令（本批全部改动在工作树）。

## 8. 九步闭环声明

调研✓→判定表✓→Spec（批准门留痕 §6）✓→迁移实施✓→删码✓→验证门✓（§4）→报告/台账/归档✓→记忆更新✓。生产零接触（values 钉 v0.42.16），生效随 v0.42.17+ 列车出图闸与 selfcheck。
