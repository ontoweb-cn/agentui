# provider-unification 调研笔记（2026-12-14，九步步骤 1）

> 模块：LLM Provider API 双实现收敛（kb-app 死路由删除 / rag 共享读包 / dsl 消复制品 / mem 深度分析）

## 1. 分岔全景（代码实证）

**管理面 /api/v1/models + /providers**（RULES 已切 rag-go，BFF 永不转发 python 版）：
- rag-go `internal/httpapi/providers*.go + batch3.go + internal/metadata/*`：唯一在线实现
  （~2600 行；GPUStack/AIStack 远程列模型 R6-G3B3-2 刚落地；added_models 全语义 F-MR-03）
- kb-app python `models_api/provider_api + models_api_service/provider_api_service +
  model_config_client`：**死路由 + import 闭包零活引用**（5 文件自包含死岛）→ 已删（2491a7a）

**读/解析面（model_ref→端点/钥匙/上下文长度）**——三份实现查同一批表：
- rag-go `internal/metadata`（database/sql，引擎进程内四消费方：kcompiler/embedding/retrieval/audio）
- dsl `gormcredstore`（gorm，**逐字复刻 rag 仓 `internal/upstream/dao`**——"上游 internal/dao" 实锤=
  rag 仓该目录；但 upstream/dao 的 `model_type & ? > 0` int 位掩码与现网 varchar(32) schema
  **不兼容**（F-C2AG-3 记录位掩码会崩），dsl 版的字符串等值才是活语义）
- kb-app python `api.db.joint_services.tenant_model_service + llm_service（LLMBundle）`：
  **chat completion 链读 tenant_llm 旧表（全库 0 行）→ agents LLM 节点在 python 面永远无模型**
  （三层实现的功能性代价实证）

**收敛裁定**：管理面留 rag-go（数据主权+活跃开发+前端已对接）；读/解析面收敛到 rag 仓
`metadataapi.ResolveTenantModelContext/GetModelContextLength`（gorm 共享包，dsl 经
`replace → ../intellect-rag` 即时消费；rag-go 引擎进程内直用 internal 版本——同仓同 PR 可维护，
完全统一为后续项）。kb-app python live 面（memories/files/documents/chunks/search/tenants/
agents/tasks/mcp/healthz/chat completions）保留至 RULES 逐前缀翻转，删除跟着路由台账走。

## 2. mem 深度分析（第 6 项）

- **生产实况：mem-go 独立部署处于关闭期**（chart 有 mem 锚点 tag v0.1.0 但 intellect ns 无
  deployment/pod）——记忆体 CRUD 走 python 面（`adapters/mem_rest_service.py` 适配器），
  抽取 worker（消费 LLM/embedding 的组件）未在 prod 运行
- mem 自身模型解析=**env 驱动服务级单模型**：`MEM_LLM_SERVICE_URL/API_KEY/MODEL +
  MEM_EMBEDDING_*`（llmclient OpenAI 兼容直连）；`ports.ModelConfig` 两层解析
  （行 llm_id/embd_id 优先，回落服务默认）——**行上的 tenant_llm_id 只存不用**：
  存了租户模型引用但调用永远打 env 的单一端点 = 多租户模型路由缺口
- **接共享包的路径（mem-go 激活时）**：`ports.ModelConfig` 注入一个基于
  `metadataapi.ResolveTenantModelContext + ResolveModelEndpoint`（rag-go internal 版或
  共享 gorm 版）的实现——接口设计正是为此预留（"Hosts may inject a custom resolver
  (e.g. multi-provider routing)"）。不需要 mem 直依赖 provider 管理 CRUD。
- **结论**：mem 不依赖 provider API 是**当前部署态的合理现状**而非缺陷；缺口在
  tenant_llm_id 的解析断链，修复时机=mem-go 激活批次，方案=ports 注入共享 resolver。

## 3. 实施记录

- ① kb-app 删 5 死文件（2491a7a）：boot 注册模拟 20→18/18、89/89 py_compile
- ② rag `metadataapi/modelconfig.go`：ResolveTenantModelContext（复合引用 owner 归约→
  provider 大小写不敏感→instance active→chat 等值；UUID 直取不按 tenant 限域；
  provider 行缺失=空投影非错误）+ GetModelContextLength（llm_factories 表）；
  sqlite 单测 6 个全绿。**过程缺陷两连**：状态常量误用 "joined"（实为 "1"，
  TenantMembershipStatusJoined）→ 门禁式对拍揪出；golangci gofmt/unused 随修
- ③ dsl `gormcredstore.Host.ResolveTenantModelContext` 一行委托共享包（原 70 行查询体删除；
  GetModelContextLength 保留=dsl 进程内目录）。门禁测试全绿（含 error 传播七子例）
- 检索面（agentui 0.8.2 / kb-suite v0.42.1）与本重构无耦合，均在各自发版窗口上车
