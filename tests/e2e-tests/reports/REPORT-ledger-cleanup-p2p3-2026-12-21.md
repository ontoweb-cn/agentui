# REPORT-ledger-cleanup-p2p3（二/三批实施+一准备）-2026-12-21

> 九步交付。范围=台账终态盘点的实施批：二（dsl-service P2 残项）→三（另批）→一准备
> （v0.42.18 翻转预置）。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| 二-#7 RULES 活体探针 | ✅ **破局+实锤+修一个 P1 级路由错**：agentui pod node http 探针（/dev/tcp 缺失的破局）；探针发现 **F-RUL-01**=RULES agents/agentbots 两条裸路径→kb-platform 404（缺 /intellect-kb 前缀尾）——已修（agentui `944ccef9`）+sync 后 pod env 前缀尾实证+双探针闭合（BFF 401=会话门先于路由；kb直打带前缀 401=路由存在 auth 先行） |
| 二-#6 fake 件判定 | ✅ **消费图谱实证**：prompts/system_settings/document_store=**零生产消费**（DI 接口在、组件树零消费）；tokenizer word-fit=Agent 组件 token 预算近似（正确性无险）；bridgedeps=跨语言翻译 stub（多语言检索受限）；sandbox/tts=对应组件场景受限。**结论：chat 画布经 remote 可正常运行，fake 件=功能域缺口非执行阻塞（按画布组件用况分级）** |
| 二-#8 前端消费面盘点 | ✅ agentui web **零消费**（无 /api/v1/agents 或 bff/agents 引用）——消费面=webui(fork)+API 客户端；BFF /agents/*（adapter 面）消费者=插件 chat SDK |
| 三-#11 kb.parser_id 回落 | ✅ 代码落地（rag `fbc7d77c0` 双推）：importOne 读 KB 行回落（空=naive）+Store 接口增 GetKnowledgebase+fake 桩+双例（kb 配置/回落）——connectorsync 全绿 |
| 三-#10 连接器缺口 | ✅ **结案=映射文档化**：rag upstream 49 件已含全部映射目标（s3/s3_compatible/r2/oci_storage/azure_blob/mysql/postgresql/rdbms_query）——无代码工作 |
| 三-#13 sync-runner | ✅ **判定=不建**：SourceDispatch 唯一执行方实证；run 模式真 sink=永久搁置（双执行方风险>收益） |
| 三-#9 knowledge_compile | ✅ **设计定稿**=docs/knowledge-compile-go-design-2026-12-21.md（五件套架构/P1-P4 分期/落点 rag internal/kcompile/风险登记；本批=设计不实施） |
| 三-#12 B 组核验 | ⬜→部分：worker 仍 v0.42.16.9（v0.42.17 rag-go 段未到产线）；词典束在 worker pod 实证；chunker 腿生产生效待列车 |
| 一-#1 翻转预置 | ⬜（不触发）values 增配口径已载台账 #1；触发=v0.42.18 列车+用户拍板 |
| 一-#2 首解析生产者面 | ⬜ 设计注记=kb-platform agentflow canvas-save→rag-server 首解析入队 API（镜像 rerun 语义），随产品面另批 |

## 1. 受限注记

- R6-LC-01：UI 级回归三合一（#5）仍待用户会话（本轮未解，二次登记）。
- R6-LC-02：agentui RULES 探针=BFF 会话门 401 先于路由验证——路径级完整断言（带会话
  的 200 响应）仍属 #5 会话窗。

## 2. 九步闭环声明

调研（前端盘点/fake 消费追踪/连接器映射/knowledge_compile 面读/列车状态）→实施
（RULES 修正+#11 代码+#10/#13 判定+#9 设计）→回归（connectorsync 全绿+双探针）→
报告+台账+记忆。
