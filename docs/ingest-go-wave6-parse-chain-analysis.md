# 摄取域 parse 链(189 缺口)细化分析(2026-12-17)

> 基于 dsl 仓 internal/ingestion 与上游 ragflow v1.x internal/ingestion 全量对比 + rag 仓 deepdoc/task_executor 消费侧实测。

## 摄取管道全景:两条路径

```
connector sync 产出文档
    ↓ 上传对象存储(bucket=kb_id)
    ↓ 创建 document 行 + File/File2Document 行
    ↓ XADD te.0.common(parse 任务入队)
    ↓
task_executor 消费侧(当前=python)
    ├─ 普通文档 → build_chunks() → 分块/嵌入/索引
    └─ dataflow → Pipeline(intellect_dsl graph) → 组件链执行
```

## dsl 仓 Go 摄取管道覆盖度(75/548)

| 子域 | 我方 | 上游 | 差距 | 性质 |
|---|---|---|---|---|
| component/chunker | 120 | 123 | ≈3 | ✅ 基本对齐(general/qa/table/hierarchy 等) |
| component(根) | 31 | 117 | 86 | ⏳ parser 分派/schema/globals |
| task/indexdoc | 10 | 9 | ≈0 | ✅ |
| chunkcache | 7 | 4 | ≈0 | ✅ |
| component/schema | 20 | 21 | ≈0 | ✅ |
| component/globals+progress | 4 | 7 | ≈0 | ✅ |
| **knowledge_compile** | **0** | **49** | 49 | ❌ wiki/structure/tree 编译 |
| **pipeline** | **0** | **41** | 41 | ❌ 图编排执行器 |
| **service** | **0** | **44** | 44 | ❌ 摄取服务层 |
| **task**(tool 等) | **19** | **39** | 20 | ⏳ |
| ingestor+wire+registry | 0 | 8 | 8 | 小 |

**结论**:chunker/索引已有 Go 实现;缺口=**pipeline 编排(41)+ knowledge_compile(49)+ service 层(44)+ component 根(86)=220 文件**,对应 python 侧 `task_executor→rag.flow→intellect_dsl` 组件链的 Go 替代。

## deepdoc 解析栈分层(14087 py,不可整体 Go 化)

| 层 | py 文件 | 依赖 | Go 可行性 |
|---|---|---|---|
| 纯文本解析 | ~30 | 无 CV | ✅ Go 已有(txt/md/html/json/markdown/epub) |
| 结构化解析 | ~25 | python-docx/openpyxl | ✅ Go 已有(office/) |
| **CV 布局识别** | ~15 | torch/onnx 模型权重 | ⚠ onnxruntime_go(需模型权重) |
| **OCR** | ~10 | paddleocr/tesseract | ⚠ 同上或外部服务化 |
| **表格结构** | ~10 | CV 模型 | ⚠ 同上 |
| **专业解析** | ~15 | docling/mineru/paddleocr | ❌ 外部服务化 |

## 可迁移项(按优先级)

| 优先 | 项 | 工作量 | 阻塞解除 |
|---|---|---|---|
| P1 | 纯文本/结构化 chunker Go 补齐(qa/table/one/manual 已有,补 html/epub) | 小 | 非纯文本文档覆盖 |
| P2 | pipeline 编排器移植(41 文件,上游 Pipeline graph 执行) | 中 | dataflow 任务 Go 化 |
| P3 | PDF CV 布局识别(onnxruntime_go + deepdoc 模型权重) | 大 | 复杂 PDF/扫描件 |
| P4 | knowledge_compile(49 文件,wiki/structure/tree 编译) | 大 | 知识库编译 |
| 另批 | docling/mineru/paddleocr 外部服务化 | 另批 | 专业文档解析 |

## 与 python sync_data_source 退役的关系

parse 链是**摄取消费侧**(task_executor 消费 te.* 队列的解析任务),不是连接器同步侧(sync_data_source)。两者独立:

- **sync_data_source 退役**(连接器同步):SourceDispatch 37 源已就绪,不依赖 parse 链
- **parse 链 Go 化**(解析执行):task_executor 仍在产,**退役前置=parse 链 Go 化完成**

即:parse 链不影响 python sync 执行器退役,但影响 python task_executor 退役(最终 python 零进程)。

## 建议执行序列

1. **现在可做**:纯文本 chunker 补齐(html/epub→Go)+ pipeline 编排器移植(41 文件,上游已有)
2. **需拍板**:CV 布局识别策略(onnxruntime_go 推理 vs 外部解析服务 vs 仅纯文本解析)
3. **wave7+**:parse 链 Go 化完成后 task_executor 退役→python 零进程
4. **另批**:knowledge_compile/docling/mineru 专业解析
