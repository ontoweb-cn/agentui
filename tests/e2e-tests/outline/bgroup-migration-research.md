# B 组迁移判定批——调研笔记（2026-12-20）

> 批次：对照上游 RAGFlow Go 实现，判定 rag 仓 B 组 spec（58 py / ~17.5K 行）各项去留。
> 用户规则：上游有 Go 解决方案 → 参考迁移并删 python；没有 → 保留。
> 上游源：`/Users/simon/workspace/ragflow` = gitee.com/wustbd/ragflow main=`b05535a8c` = 锁定 tag `upstream-lock-b05535a8c`（与构建管道同源，rag 仓 `upstream` remote 同指）。

## 1. 关键现状（判定前提）

1. **rag 仓 `internal/upstream/` 已深同步**（14 域：parser/tokenizer/deepdoc/entity/common/dao/syncer/engine/utility/...），且生产接线面广（chunkbuild/indexwrite/kcompiler/httpapi/lexical 等 40+ 生产文件 import）。
2. **parse 腿已全走上游 Go**：`internal/ingestpipeline/parser_select.go` 对 txt/html/md/csv/xlsx/docx/pdf 显式构造上游 parser，其余走 `parser.GetTextOnlyParser`；**dedicated parser_ids（paper/book/presentation/manual/laws/qa/table/resume/picture/one/audio/email/tag）回落 naive 文本解析并给 advisory note**（parser_select.go:64-73）= B2 的精确落点。
3. **分块腿只有 naive**：`internal/chunkbuild`（build.go:10 注释自述只建模 text-like 格式）。
4. **上游 python rag/、deepdoc/ 树在 fork tag 处已整体删除**——上游 Go 重写完全替代；我们口袋 python 是旧上游时代的参考件。
5. **上游模板目录制**：`internal/ingestion/pipeline/builtin_registry.go` 15 模板（general/qa/manual/table/paper/book/laws/presentation/picture/one/audio/email/outline/summary/enriched）+ aliases（naive→general）+ `template/ingestion_pipeline_*.json` 15 份。
6. **上游 chunker 组件 24 文件 / 9,530 行（非测试）**：General/Token/Title/Manual/One/Page/QA/Table/GroupTitle/HierarchyTitle 十组件；构造器 `New*Chunker(params map[string]any) (runtime.Component, error)`；接口=`Inputs()/Outputs() map[string]string` + `Invoke(ctx, db *gorm.DB, inputs map[string]any)`——**数据进-数据出缝，无 canvas/eino 执行引擎依赖**（OneChunker 注释自证覆盖 picture/audio）。
7. **依赖闭包**：chunker → schema(1,701 行)+globals+父包 component（image_upload/pdfcrop 触及）+ agent/runtime（仅 `runtime.Component` 接口面）+ common/entity/parser/parser/parser/chunk/deepdoc pdf util（**后五者 rag 已同步** ✓）。`agent/runtime` 全量（16 文件/3,799 行）import eino(compose)+gonja——整体同步会把 eino 拖进 rag go.mod；**窄 shim（只取 Component 接口）可避免**。
8. **B6 图注链上游 Go 实存**：`media_dispatch.go` Image2Text VLM 图注（resolveModelConfig/resolveTenantModelByType + caption 语言）+ `pdf_vision_dispatch.go` + parser fetch_image/image_media（已同步）。
9. **resume 误命中澄清**：上游 `extractor.go` 的 resume/resumeHook=**断点续跑**（run resume），非简历解析；上游 Go 零简历解析器。
10. **resume python 依赖闭包**：`rag.nlp`（rag_tokenizer+surname）+ xpinyin/demjson3/pandas/numpy——B5 保留则 `rag/nlp/__init__.py`+`surname.py` 必须随留。
11. `rag/nlp/query.py` 在口袋内**零消费方**；生产 `internal/lexical`（builder/termweight/synonym，import 上游 tokenizer）已是其 Go 等效替代（上游 service/nlp query_builder/term_weight/synonym/wordnet 同族）。
12. 生产形态：v0.42.16 列车后 python task_executor 已退役（--disable-taskexecutor）；rag-worker=生产摄取执行方；新分块腿随 v0.42.17+ 列车生效。

## 2. 判定表

| 项 | python 锚（行数） | 上游 Go 解决方案 | 判定 | 动作 |
|---|---|---|---|---|
| B2 13 分块模板 | rag/app 15 文件 / 7,213 | builtin_registry 15 模板 + 10 chunker 组件 + 全格式 parser（parse 腿已在产） | ✅有 | **迁移**：同步 chunker 组件面 + 生产分块腿接线 → 删 rag/app |
| B3 音频 media_dispatch | task_executor.py 音频段（悬空引用） | audio 模板(10) + AudioParser + 组件层 ASR 分派（maybeDispatchAudio→Image2Text 族模型解析） | ✅有 | **迁移**（随 B2）→ task_executor.py 协议锚随批作废删除 |
| B4 title_chunker | rag/flow/chunker/title_chunker 6 文件 | TitleChunker + GroupTitleChunker + HierarchyTitleChunker（名字逐一对位） | ✅有 | **迁移**（随 B2） |
| B6 figure_parser | deepdoc/parser/figure_parser.py | media_dispatch Image2Text VLM 图注 + pdf_vision_dispatch + image_upload/pdfcrop 组件 | ✅有 | **迁移**（随 B2） |
| B1 评测框架 | api/db/services/evaluation_service.py / 681 | 无（harness/core/evals=agent 评测 ≠ KB 检索评测；文件头 ONTOWEB 版权=我方自研非上游） | ❌无 | **保留**（注记：python API 面已删，当前零消费方，纯 spec 件） |
| B5 resume | deepdoc/parser/resume 9 文件 + deepdoc/__init__ | 无（上游 python 已删、Go 零对应） | ❌无 | **保留**（含 rag/nlp/{__init__,surname}.py 依赖闭包） |
| B7 chunk_feedback | （python 已于 C 批删净） | Go internal/httpapi/chat_routes.go 已有 chunk_feedback 面 | — | **已闭环**，出批注记 |
| B8 dingtalk_ai_table | common/data_source/dingtalk_ai_table_connector.py | 无连接器（仅 internal/channels/dingtalk.go 聊天通道，形态不适配同步器） | ❌无 | **保留** |
| B9 SM4 | common/crypto_utils.py | 上游零 SM4 | ❌无 | **保留**（B8 凭据解密依赖） |
| nlp query | rag/nlp/query.py（零消费方） | internal/lexical 生产等效 + 上游 service/nlp 同族 | ✅已替代 | **删 python**（无需新迁） |
| rag/flow 主体 | rag/flow 19 文件（除 B4 chunker 6） | 上游 ingestion/pipeline Go 全量 + 我方 ingestpipeline 生产 | ✅有 | **删 python**（spec 已消费完） |
| 协议锚 | rag/svr/task_executor.py / 2,005 | —（锚=taskqueue 行号注释+B3 段） | 锚死 | **随 B2/B3 删**（git 史留痕；Go 注释行号锚转历史指针，C 批先例） |

**删码清单（迁移组，43 文件）**：rag/app ×15、rag/flow ×25、deepdoc/parser/figure_parser.py、rag/nlp/query.py、rag/svr/task_executor.py。
**删后口袋 70→27**：scripts oracle 4 + tests golden 6 + common 3（SM4/dingtalk 保留）+ api 1（evaluation）+ deepdoc resume 10 + rag/nlp 2（__init__/surname）+ rag/__init__ 1。

## 3. 迁移工程形态（三选）

- **A1 全管线引擎同步**：ingestion/{pipeline,component,agent/runtime} 全量 → eino+gonja 进 rag go.mod，体量最大（~40K 行）。
- **A2 窄缝同步（推荐）**：同步 `component/{schema,globals,chunker}` + 父包被 chunker 触及的最小闭包（image_upload/document_storage/media_dispatch 按 go build 误差收敛）+ 窄 `runtime.Component` 接口 shim（三方法，不引 eino）+ `internal/ingestpipeline` 分块腿分派（parser_id→chunker 组件，参数取 task parser_config；模板 JSON 作为分派表/默认参数的参考真源）。与 wave1「dao SetDB 注入替代全量 dao」同款适配先例；供应链零增量。
- **A3 参考-重写**：把上游 chunk 逻辑重写进 chunkbuild。无同步保真，后续上游同步困难，工作量反而大。

## 4. 验证门（实施期）

1. `go build ./...` CGO=0（server 面）+ CGO=1 worker 构建绿；chunker 包不入 server 链（CGO pdfium 仅 worker）。
2. parity：用保留的 golden 再生成器（tests/e2e-tests/scripts/）对 qa/laws/one/manual 等做 python 黄金件对拍（黄金件已入库的直接对拍）。
3. rag-worker selfcheck 五 caps 不回归；gatecheck 四闸绿。
4. 删码纪律：删前列目录内全部非 py 文件并扫 Go/shell 消费方（api/openapi YAML 陷阱先例）；task_executor 删除前 grep Go 侧行号注释引用面。
