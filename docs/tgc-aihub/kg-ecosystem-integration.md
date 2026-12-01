# tgc-aihub × KG 生态（ontoweb-kg / sy-kg-mcp）集成评估

> 需求背景：《3.9软件开发（AI中台）-自评.xlsx》229 功能点，对照台账见 [requirement-mapping.md](./requirement-mapping.md)。
> 仓库：`~/workspace/ontoweb-kg`（211M，Java 后端 + Vue 前端）、`~/workspace/sy-kg-mcp`（4.4M，Python MCP 服务）。只读评估快照（2026-12-01），未做改动。
> 关联文档：[aistack-integration.md](./aistack-integration.md)（模型管理域）。

## 0. 结论速览

**两仓有可复用功能，但集中在「知识图谱域」，与 tgc-aihub 需求是"补充"而非"承接"关系**：

- ✅ **可复用**：组件中心的现成 MCP 工具（sy-kg-mcp 即插即用）、知识中心图谱域（ontoweb-kg 已集成）、图谱问答、知识工程闭环（本体→抽取→人审→融合→规则推理）、异步任务中心范式、服务发布范式
- ⚠️ **部分**：智能问数（仅图谱问数 KGQA 范式，无 NL2SQL——**2026-12-01 已拍板按图谱问数验收**，见 §3.2）、多人标注（ontoweb 标注域是语料标注，与需求 QA 对 schema 不匹配）
- ❌ **无**：FAQ/文档知识及其深化缺口（G10）、模型管理/微调/评估、应用管理、团队空间——维持既有方案（kb-app + AIStack + tgc-aihub-backend）

## 1. ontoweb-kg 能力面

### 1.1 定位与架构

- Java 21 + Spring Boot 3.5 + MyBatis-Plus + Apache Jena 5 + MySQL 8 + Flyway；端口 8089，生产 context-path `/sy`；前端 Vue3+Vite6（:18080，agentui 不复用它）
- 图存储二选一：gStore（:9000）/ GraphDB（:7201），`KG_STORE_TYPE` 切换；抽取依赖 Ollama qwen2.5:3b / OneKE
- 38 个 Controller，按域：`auth`（JWT RS256 双密钥/角色/服务令牌）、`ontology`（本体 CRUD/版本回滚/导入导出）、`datasource`+`r2rml-mapping`（关系库接入→本体迁移）、`annotation`（语料/标注 schema/任务/工作台/审核/导出 CoNLL）、`extraction`（OneKE/Ollama/NER 三通道抽取+入图+移交 MCP 人审）、`fusion`（对齐/冲突规则/一致性检查）、`graph`（gStore 图数据/可视化/分析）、`query`（SPARQL 模板→服务化发布→开放网关→OpenAPI）、`reasoning`（Jena 规则/gStore 规则/SPARQL reasoner/TransE）、`taskcenter`（统一任务中心）、`system`（kgmcp 管理面代理 + webhook）
- Swagger：`http://localhost:8089/swagger-ui/index.html`

### 1.2 与 agentui 的集成现状

- **已集成**：BFF `/api/bff/kg/*` 代理（白名单 4 前缀：`/api/taskcenter/`、`/api/kgmcp/`、`/api/auth/`、`/api/spaces/`；`features.kg` 总闸 + 探测熔断，fail-closed）+ `src/ee/features/kg` 七页签（概览/本体/图谱构建/图谱数据/图谱查询/推理/算法，直连 Spring 后端、绕过 Vue 前端）+ 任务中心页（`src/ee/pages/tasks/task-center/` 消费 `/api/taskcenter`）
- **集成缺口一（路径）**：核心域全部挂在**非 `/api` 前缀**（`/ontology/**`、`/gstore/**`、`/annotation/**`、`/sparql-template/**`、`/api-service/**`、`/extraction-task/**`、`/api/knowledge-fusion` 等）——BFF 白名单只放行 4 个 `/api/*` 前缀，门户侧访问这些能力会 404。复用须扩白名单（照 kg 现有 fail-closed + 读/写方法矩阵模式），并消化生产 `/sy` 子路径（BFF baseUrl 带子路径，同 AIStack 做法）
- **集成缺口二（`/api/spaces`）**：ontoweb-kg 中不存在该 API（grep 零命中）——它是 agentui 侧自己的空间概念（旧插件壳的 `X-Kg-Space` 头无后端承接）

## 2. sy-kg-mcp 能力面

### 2.1 定位与架构

- Python 3.12 + 官方 `mcp`（FastMCP）+ FastAPI REST 门面 + PostgreSQL 16（自编译 Apache AGE openCypher + pgvector）；`ontologies/*.linkml.yaml`（LinkML 单一事实源，Git 版本化）+ `rules/*.{ttl,cypher}`（规则即代码：语法校验→沙箱试跑→PR 人审）
- 双平面：**MCP Streamable HTTP `/mcp`**（工具面）+ **REST `/api/v1`**（服务间集成面，与 MCP 共享实现/RBAC/审计/任务后端）；另有 stdio 形态
- 鉴权三模式：`none`（本地）/ `static`（Bearer 常量 token + 身份头 `X-Tenant/X-User/X-Role`）/ `jwt`（RS256 多公钥验签，对接标准 OIDC JWKS）；http+static+空 token 拒绝启动（fail-closed）
- RBAC 四角色 viewer<analyst<engineer<admin；tenant_id 强制隔离；全工具 `@audited` 审计 + 幂等键；异步任务后端 inprocess（单副本约束）或 arq+Redis
- 与 ontoweb-kg：单向依赖（ontoweb `KgMcpClient` → sy-kg-mcp REST）；TransE 训练/推理与融合候选打分已按 D6 硬切下沉到本服务

### 2.2 MCP 工具清单（27 个，六域）

| 域 | 工具 | 功能 |
|---|---|---|
| T1 本体（4） | `generate_ontology` / `mine_ontology` / `validate_ontology` / `list_ontologies` | NL→LinkML 本体草稿（lint 重试≤3，草稿待 PR 人审）/ 语料聚类挖掘 / 行号级校验 / 版本列表 |
| T2 抽取（2） | `extract_triples` / `review_extraction` | 文本→三元组（OneKE/LLM，逐条 confidence+evidence+schema 校验，低置信入人审）/ 人审队列（confirm/reject/edit） |
| T3 融合（5） | `fuse_triples` / `resolve_conflict` / `align_entity` / `alignment_candidates` / `list_conflicts` | pgvector 召回+splink 打分+幂等落图 / 冲突裁决 / 实体合并拆分驳回 / 跨集合对齐候选打分 / 冲突队列 |
| T4 推理与图读写（7） | `import_rules` / `generate_rules` / `run_reasoning` / `explain_inference` / `query_graph` / `import_graph` / `export_graph` | SHACL/Cypher 规则导入（只读白名单校验）/ NL→规则草稿+沙箱试跑 / validate·infer·query 三模式 / 推断证据链 / **只读 openCypher 查询**（写子句 fail-closed）/ 批量导入 / 子图导出 |
| T5 可视化（2） | `get_subgraph` / `render_mermaid` | k-hop 子图 / Mermaid 渲染（前端可直接用） |
| T6 KGE（4） | `kge_train` / `kge_predict` / `kge_models` / `kge_delete_model` | TransE 训练（断点续训）/ 链接预测·相似实体 / 模型列表 / 删除 |
| system（3） | `get_task_status` / `cancel_task` / `config_summary` | 任务进度/取消/引擎就绪态诊断 |

能力自描述目录：`GET /api/v1/capabilities`（id/params JSON Schema/version/min_role）——**可直接作为组件中心的目录数据源**。

### 2.3 通用性

框架核通用（工具契约/任务队列/RBAC/多租户/审计/本体引擎/推理沙箱/对齐/KGE/人审与规则治理闭环），领域绑定仅在可替换资产层（本体 yaml、规则文件、抽取 prompt 的领域措辞、语料）——新领域成本=写一份 LinkML 本体+语料，**引擎零改动**（docs/12 军事领域扩展方案已验证"加层不改核"模式）。

### 2.4 对接注意

1. PG 必须是自编译 AGE+pgvector 镜像；2. inprocess 任务后端单副本（HA 须 arq+Redis，Redis 有 cloudpickle 信任边界须内网隔离）；3. 端口默认绑 127.0.0.1，跨机访问需网关前置；4. 部分工具角色地板偏高（query_graph=analyst、extract/fuse=engineer），面向门户 C 端需调 `KG_MCP_ROLE_MAP`；5. 文档口径 26 工具，实际 27（`alignment_candidates`）。

## 3. 覆盖判定（对照 229 需求）

### 3.1 ✅ 可复用

| tgc-aihub 需求 | 承载方 | 说明 |
|---|---|---|
| 知识中心-知识图谱 | ontoweb-kg（**已集成**） | 七页签 + kg 总闸，P1 门户知识中心已含入口 |
| 组件中心-MCP 工具（#27-49 域） | **sy-kg-mcp 即插即用** | user-setting/mcp 注册即可成为门户第一批真实 MCP 组件；`/api/v1/capabilities` = 组件目录数据源 |
| 图谱问答（知识中心增值） | sy-kg-mcp 开箱可用 | query_graph（只读沙箱）+ get_subgraph + render_mermaid + explain_inference |
| 本体→抽取→人审→融合→规则知识工程闭环 | 两仓组合 | ontoweb 管理面 + sy-kg-mcp 引擎 |
| 组件"服务发布"范式（#42 发布/调试/接口文档） | ontoweb-kg 参考实现 | SPARQL 模板→参数绑定→发布/下线/试运行→开放网关→OpenAPI，与组件发布域同构 |
| **门户侧任务聚合范式（跨中心）** | ontoweb taskcenter 范式 | task_uid/事件流/pause-resume-retry/webhook/keyset 分页——P3 训练/评估的**执行编排已归 aidevops Pipeline（2026-12-01 拍板）**，taskcenter 范式用于门户侧聚合展示 |
| 数据标注（#64-69） | ontoweb-kg 标注域（可选底座） | 语料上传/schema 从本体导入/任务派发/审核/JSON+CoNLL+CSV 导出/标注模板下载；**当前承载仍为 kb-app 数据集页（矩阵 P1 口径）**，ontoweb 标注域仅在需求方要求"标注入口统一进门户"时启用（需先扩 BFF `/kg` 白名单至 `/annotation/**`） |

### 3.2 ⚠️ 部分

| 需求域 | 判定 |
|---|---|
| **智能问数（G3，#25-26）** | **验收口径已拍板（2026-12-01）=图谱问数**：基于 sy-kg-mcp `query_graph`（只读 Cypher 沙箱）+ LinkML 本体 schema 生成查询，意图分层可复用 28 场景意图识别资产（含 DATA_QUERY 意图域）与意图路由 DSL；本体已预留 `DataQueryMetric` 挂点。数仓 NL2SQL 路径取消（两仓本就无 NL2SQL/NL2GQL 工具）。实现形态：LLM + query_graph + 本体 schema（sy-kg-mcp docs/05 已示范），依赖 P2 的 sy-kg-mcp 注册 |
| **多人标注（G4，#70-79）** | ontoweb 标注域有任务派发/审核/模板，但对象是 NLP 语料标注（实体/关系），与需求 QA 对数据集（Prompt+Response、人均量/审核率）schema 不匹配——**维持 P2b 自建**，任务模型/审核流可参考 ontoweb 实现 |
| 开发中心-模型（窄） | 仅 TransE 图嵌入（sy-kg-mcp T6），非 LLM 模型管理 |

### 3.3 ❌ 无（维持既有方案）

- 知识中心 FAQ/文档知识及深化缺口（G10：高级搜索/导入模板/解析详情/解析设置/片段生效）——ontoweb 曾有的知识库/问答服务 2026-10-16 已退役删除，无文档解析-切片管线；sy-kg-mcp 抽取是"文档→三元组"不是"文档→知识条目"。**G10 仍走 kb-app 能力核验 + 自建**
- 模型管理/微调/评估——归 AIStack（P2 集成）+ P3 自建（见 aistack-integration.md）
- 应用管理/应用中心——两仓完全空白（ontoweb agentManagement 页已停用）
- 团队/空间模型——仅用户目录+角色矩阵

## 4. 集成路径建议

1. **P2 增补（最低成本首批落地）**：组件中心注册 sy-kg-mcp——MCP URL `http://<host>:8000/mcp`（streamable-http）；鉴权短期 static Bearer token（agentui MCP 连接需支持自定义 header 或共享 JWT 公钥走 jwt 模式）；门户组件中心页展示其 capabilities 目录
2. **G3 验收口径（已拍板，2026-12-01）**：**图谱问数**。实现形态 = LLM + `query_graph`（只读 Cypher 沙箱）+ LinkML 本体 schema，意图分层复用 28 场景意图识别资产与意图路由 DSL；依赖 P2 的 sy-kg-mcp 注册；数仓 NL2SQL 路径取消（需求方如后续提出数仓问数，另立新簇评审）
3. **P3 门户侧任务聚合**范式参考 ontoweb taskcenter（执行编排已拍板归 intellect-aidevops Pipeline/NNI，2026-12-01）
4. **可选（按需再排期）**：扩 BFF `/kg` 白名单把 ontoweb 标注域/本体管理/服务发布接入门户——目前七页签已覆盖图谱主链路，标注域接入仅在需求方要求"标注入口统一进门户"时才有价值

## 5. 对分期矩阵的影响

- G3/G4/G10 簇描述已在 requirement-mapping.md 中按本评估修订（边界与参考实现标注）
- 组件中心增补项（sy-kg-mcp 注册）记入 P2 分期口径
- 分期统计不变：P1=137 / P2=54 / P2b=15 / P3=23
