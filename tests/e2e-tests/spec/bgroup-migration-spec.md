# B 组迁移判定批 Spec（2026-12-20）

> 规则来源（用户指令）：对照 RAGFlow 实现——上游已有 Go 解决方案的项，参考迁移并删除 python；没有的项保留。
> 调研依据：`tests/e2e-tests/outline/bgroup-migration-research.md`（上游源=fork tag `upstream-lock-b05535a8c`）。

## 1. 批次范围

**M1 合批「模板分块腿迁移」= B2+B3+B4+B6（判定：上游有 Go）+ query.py/rag/flow/task_executor 删码（判定：已替代/锚死）**：

1. 同步上游 `internal/ingestion/component/{schema,globals,chunker}`（chunker 24 文件/9,530 行）到 rag `internal/upstream/ingestion/component/...`，import 闭包按 go build 误差收敛（父包 image_upload/document_storage/media_dispatch 等按需随迁）；
2. 窄 `runtime.Component` 接口 shim（Inputs/Outputs/Invoke 三方法），**不引入 eino/gonja**（供应链零增量）；
3. `internal/ingestpipeline` 新增分块腿：parser_id→chunker 组件分派（分派表与默认参数以上游 `template/ingestion_pipeline_*.json` 为参考真源；参数取 task parser_config）；picture/audio/one→OneChunker（媒体上下文承载），qa/table/manual/paper/book/laws/presentation/email→对应组件，general/naive/kg 维持 chunkbuild naive；
4. B6 图注走上游 media_dispatch Image2Text 链（随闭包迁移，CGO pdfium 裁图仅 worker 面）。

**删码（43 文件，随迁移完成执行）**：`rag/app/` ×15、`rag/flow/` ×25、`deepdoc/parser/figure_parser.py`、`rag/nlp/query.py`、`rag/svr/task_executor.py`。口袋 70→27。

**保留（判定：上游无 Go）**：B1 `evaluation_service.py`（自研评测框架，注记=当前零消费方）、B5 `deepdoc/parser/resume/` 9 文件（+`rag/nlp/{__init__,surname}.py` 依赖闭包）、B8 `dingtalk_ai_table_connector.py`、B9 `crypto_utils.py`（SM4）。golden/oracle 组不在本批口径，维持现状。

## 2. 关键决策

- 工程形态=**A2 窄缝同步**（推荐）——不选 A1 全管线引擎（eino+gonja 拖入 go.mod，~40K 行）；不选 A3 参考-重写（失同步保真）。
- B7（chunk_feedback）出批注记：python 已于 C 批删净、Go httpapi 已有对应面，无动作。
- 模板目录 API 面（15 模板 JSON 目录服务）不随本批：前端模板目录走既有 factorycatalog，本批只消费模板 JSON 作分派参考。
- task_executor.py 删除后 Go taskqueue 行号注释转历史指针（C 批「锚随删作废」先例）；删除前 grep 注释引用面并在报告留痕。

## 3. 验证门

1. CGO=0 `go build ./...`（server 链不含 chunker 包）+ CGO=1 worker 构建绿；
2. parity：qa/laws/manual/one 至少各一格式对拍入库黄金件（再生成器保留在口袋）；
3. rag-worker selfcheck 五 caps 零回归；`cmd/gatecheck` 四闸绿；`internal/ingestpipeline` 单测绿；
4. 删码纪律：列目录全部非 py 文件扫 Go/shell 消费方（api/openapi YAML 陷阱先例）；secret-hygiene 扫描面不回涨。

## 4. 交付与归档

- rag 仓提交（simon=main），tag 随下窗列车（本批不动生产、不打 tag，生产生效随 v0.42.17+）。
- 报告：`agentui tests/e2e-tests/reports/REPORT-bgroup-migration-2026-12-20.md`；手册增量：`agentui docs/pyexit-bgroup-manual.md`；台账增量：`docs/pyexit-remaining-work-2026-12-18.md` B 组九项状态更新。
- 回滚：单 commit 链 revert；生产回滚=镜像 tag 回退（values 钉 v0.42.16 不受影响）。
