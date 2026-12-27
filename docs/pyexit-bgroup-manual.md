# pyexit B 组迁移手册（2026-12-20）

> B 组 spec（上游 ragflow 参考 python 面）的迁移判定与实施口径。上游真源=fork tag
> `upstream-lock-b05535a8c`；调研/Spec/REPORT 在 agentui `tests/e2e-tests/`
> `{outline/bgroup-migration-research,spec/bgroup-migration-spec,reports/REPORT-bgroup-migration-2026-12-20}.md`。

## 1. 判定终态

| 组 | 内容 | 状态 |
|---|---|---|
| 迁移 | B2 13 分块模板 / B3 音频 / B4 title_chunker / B6 figure | 上游 Go 面同步进 rag `internal/upstream`，worker 分块腿接线完成 |
| 删码 | rag/app ×15、rag/flow ×25、figure_parser.py、nlp/query.py、svr/task_executor.py | 43 py 已删，rag 口袋 70→27 |
| 保留 | B1 evaluation_service / B5 resume 树(+rag/nlp __init__·surname) / B8 dingtalk_ai_table / B9 crypto SM4 | 上游无 Go，原样保留 |
| 已闭环 | B7 chunk_feedback / query.py（lexical 替代）/ rag/flow 主体 | 注记级 |

## 2. 生产分块分派表（`internal/ingestpipeline/chunker_dispatch.go`）

分派表真源=上游 `internal/ingestion/pipeline/template/ingestion_pipeline_*.json` 的组件图：

| parser_id | chunker 组件 | 备注 |
|---|---|---|
| qa | QAChunker | |
| table | TableChunker | doc_type_kwd=table 随 ChunkDoc 透传 |
| manual | ManualChunker | |
| one / picture / audio | OneChunker | 上游 OneChunker 自证覆盖 picture/audio |
| paper / book / laws | TitleChunker | |
| presentation | PageChunker | |
| email | TokenChunker | |
| tag | GeneralChunker | LLM 词条抽取**不随本批**（上游无 tag 模板） |
| general / naive / kg / 未知 | （不入表）→ chunkbuild naive | W1-B2 parity 已钉，不动 |

失败策略：分块腿组件失败/`_ERROR`（装饰器已升格为 error）=任务失败，**不静默回落 naive**（回落=发布与所选模板相悖的 chunk）。

## 3. 缝与装配

- 窄 runtime shim：`internal/upstream/ingestion/runtime`（Component 三面契约，**不引 eino/gonja**）。
- storage 缝：`ingestassembly.Assemble` 用 objstore Reader+Writer 构造 `objectStoreBackend` 注入 `storage.SetBackend`；未注入前媒体 chunk 报 "no storage backend registered"（响亮失败）。
- worker 以 db=nil 调用 chunker Invoke：PDF 裁图走载荷 bucket/path 直取路径，db 解析缝降级 WARN（R6-3）。
- 分块输出经 `chunkbuild.TokenizeMerged/FinalizeChunks` 复用现有 token 化/字段管线——index 字段形状与 naive 路径同形。

## 4. 驱动注册纪律（glebarez/modernc）

`github.com/glebarez/go-sqlite` 与 `modernc.org/sqlite` 双注册 `"sqlite"` 驱动：**同一二进制同时链接=init panic**。
- 生产 rag-server/rag-worker 仅链 glebarez（`go list -deps` 实证）——无生产险；
- 测试二进制需要内存库时**一律空导入 glebarez**（kgraph 注释先例+schemamigrate 先例）；新增测试不得再引入 modernc 空导入。
- 复查口令：`go list -deps ./cmd/rag-worker | grep -E 'glebarez|modernc.org/sqlite$'`

## 5. 复跑口令

```bash
# 快门（CGO=0）
cd intellect-rag && CGO_ENABLED=0 go build ./... && CGO_ENABLED=0 go vet ./internal/ingestpipeline/... ./internal/ingestassembly/...
for g in data-authority worker-scope secret-hygiene adr-consistency; do go run ./cmd/gatecheck $g; done

# 分块腿单测（QA 活体需词典+CGO=1）
CGO_ENABLED=0 go test ./internal/ingestpipeline/ ./internal/chunkbuild/ ./internal/ingestassembly/
# CGO=1 活体（本机原生环境缺 CGO 件，进 builder 容器）：
# ①先用烤件覆盖树内 binding/cpp/cmake-build-release 的 .a（11-30 darwin 残留会让
#   Linux 链接器 undefined——F-NWD-14 同款坑）；②--entrypoint /bin/bash（commit 镜像
#   ENTRYPOINT=/bin/sh，F-NWD-12 同款坑）。
docker run --rm --entrypoint /bin/bash -v $PWD/intellect-rag:/src -w /src \
  hub.wust.edu.cn/intellect/rag-native-build-arm64:2026-12-19-full-r3 -c '
  export CMAKE=/opt/cmake4/bin/cmake NATIVE_LIBS_DIR=/opt/ragflow-native-libs RAGFLOW_SRC=/opt/ragflow-fork
  cp /opt/ragflow-native-libs/tokenizer-cache/librag_tokenizer_c_api.a \
     internal/upstream/binding/cpp/cmake-build-release/
  go mod download && source <(bash scripts/build-native.sh --env)
  CGO_ENABLED=1 RAGFLOW_DICT_PATH=/opt/ragflow-native-libs/resource \
    go test ./internal/ingestpipeline/ -run TestBuildChunksViaComponentQA -v'
```

## 6. 恢复口径（python 参考件再取用）

golden 再生成器三件（n5-b42/go-w1b2/c1-nlp）import 已删模块；黄金件已入库。再生成前置：

```bash
git checkout <删码前提交> -- rag/app rag/flow rag/svr
```

B5 resume（deepdoc/parser/resume）与 B1 evaluation_service **未删**，随库保留。

> **pyzero 更新（2026-12-27）**：上文的「随库保留」已失效——pyzero 批把 rag 仓最后
> 27 个 .py（含 resume/evaluation_service 口袋、golden 生成器、gatecheck oracle）全部删除，
> `git ls-files '*.py'` = 0。恢复口径相应扩大（rag 仓 `docs/pyexit-ragtree-manual.md` §7 为准）：
>
> ```bash
> git checkout <pyzero 前提交> -- api common deepdoc rag/nlp rag/svr \
>   pyproject.toml uv.lock scripts/check-*.py \
>   tests/e2e-tests/scripts/c1-nlp-parity/gen_golden.py \
>   tests/e2e-tests/scripts/go-w1/parity_python.py \
>   tests/e2e-tests/scripts/go-w1b2-tokenizer/gen_golden.py \
>   tests/e2e-tests/scripts/go-w1b2-tokenizer/gen_chunk_golden.py \
>   tests/e2e-tests/scripts/n5-b42/gen_pdf_docx_golden.py \
>   tests/e2e-tests/scripts/r616-credential-probe.py
> ```
>
> 门禁侧：ADR 闸与决策用例已切 `go run ./cmd/gatecheck adr-consistency`
> （对拍终证 `rag/tests/e2e-tests/results/pyzero-gatecheck-parity.txt`）。
