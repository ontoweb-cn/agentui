# ADR-D5：KB 栈模型配置唯一真源与模型网关出口（2027-01-01）

- 状态：**已采纳**（用户 2027-01-01「一至六逐项实施」指令采纳方案 v1.3 §6.3 D5 推荐，并据此解除 Phase 3-c 开工门）
- 关联：`docs/kb-app-management-consolidation-plan-2027-01-01.md` §3.5 / §6.3 D5 / Phase 3 P3-c；`intellect-kb-app/docs/2027-01-01-kb-model-gateway-single-source-proposal.md`（v2 方案）；`intellect-kb-app/docs/2027-01-01-model-gateway-manual.md`（运维手册）；kb-app `internal/modelgateway/*`（已合并进 kb-app main `7c23155`）

## 1. 背景

生产同时存在多套「模型配置/模型调用」口径（见方案 §2.4 第 2/3 行与评审 R-P0-03）：

| 来源 | 形态 | 现状 |
|---|---|---|
| rag 共享表 `tenant_model_provider` / `tenant_model_instance` / `tenant_model` / `tenant_llm` | 模型中心注册表 + 管理 API（rag-go `/api/v1/providers*`、`/api/v1/models*`、`/api/v1/models/default`、`/api/v1/users/me/models`） | **生产在跑**；agentui「模型中心」页在用；rag-go 经 `ResolveModelEndpoint()` 计算 embedding/rerank/chat 出口 |
| intellect-team gateway（`/intellect-gateway/v1`） | 全栈部署时的统一模型网关：`/v1/embeddings` `/v1/rerank` `/v1/models` + 能力注册表；`/v1/chat/completions` 是 **agent 对话入口**（非无状态补全） | 生产在跑（Mode T） |
| aistack 模型目录 | 外部模型管理平台（MaaS） | 独立运营，经 gateway 上游接入 |
| kb-app `internal/modelgateway`（2027-01-01 新落地，`kb-model-gateway`） | KB 自有模型网关：`modelGateway.mode = team \| embedded \| external` 三模式；无状态 `/v1/embeddings` `/v1/rerank` `/v1/model/chat/completions` `/v1/models`；embedded 模式直接读 RAG DB 模型中心注册表 | 已随 kb-app main 合并，chart `modelGateway` 值块派生各组件 env |

若把「模型配置/供应商/默认模型管理面」迁 kb-app 时另建一套存储/接口，就会产生第四套真源，导致模型选择与默认模型不一致（R-P0-03）。

## 2. 决策

1. **唯一管理真源（配置面）**：kb-app 管理的模型配置 = RAG DB 模型中心四表（`tenant_model_provider` / `tenant_model_instance` / `tenant_model` / `tenant_llm`）。模型中心管理 API（`/api/v1/providers*`、`/api/v1/models*`、`/api/v1/models/default`、`/api/v1/users/me/models`）经门面归 kb-app 模型管理域（Phase 3-c 迁移为 kb-app 适配层，读写同一组表），**不新增第五套/第四套存储**。
2. **唯一运行时出口（调用面）**：所有 KB 组件（rag-go、mem-go、dsl-service、kb-platform）调用模型统一经 `modelGateway` 三模式之一：
   - `team`：intellect-team gateway `/intellect-gateway/v1`（全栈/agent enabled 部署，生产当前形态）；
   - `embedded`：KB 自有 `kb-model-gateway`（agent disabled / KB-only 部署，读 RAG DB 模型中心注册表）；
   - `external`：外部 OpenAI 兼容平台（如 aistack/gpustack）。
   - 统一无状态契约：`POST /v1/embeddings`、`POST /v1/rerank`、`POST /v1/model/chat/completions`、`GET /v1/models`、`GET /healthz|/readyz`；鉴权 `Authorization: Bearer $KB_MODEL_GATEWAY_TOKEN`。
   - **禁止**把 intellect-team `/v1/chat/completions`（agent loop）当无状态模型补全端点（G-09）。
3. **模型名/维度**：由 chart `modelGateway.{embedding,rerank,chat}` 单点派生到各组件与 kb-platform 默认值，组件侧不各自维护模型名。
4. **凭据**：provider key 只在模型中心（RAG DB 行或 Secret 引用）；下游组件只持有模型网关 token，不再拷贝上游 provider key（消除 G-02 三份拷贝）。
5. **模式切换**：部署方在 kb-app chart `modelGateway.mode` 显式声明，不做运行时 DNS 探测/静默回退。

## 3. 对 Phase 3-c（模型配置/供应商/默认模型迁 kb-app）的约束

- 迁移 = kb-app 模型管理域提供管理 API 适配层（读写 RAG DB 模型中心表 + 审计），前端模型中心页切到 kb-app 门面路由；rag-go 仍可读该表执行 embedding/rerank/chat。
- 不得在 kb-app 建独立的模型/供应商/默认模型表。
- 不得引入第四套模型名默认值（统一取 `modelGateway` 值块 → kb-platform `modeldefaults`）。
- 对拍验收：迁移前后 `/providers*`、`/models*`、`/models/default`、`/users/me/models` 返回形状与错误码一致；rag-go embedding/rerank/chat 实调不回归；模型页/默认模型/连接测试回归通过。
- 社区模式（D4 继续维护）保留 rag 社区路径；`modelGateway.mode=embedded/external` 覆盖无 team 部署。

## 4. 后果

- 正面：模型配置单真源、调用单出口；切换供应商/模型/凭据不再四处改；KB-only 部署有明确落地形态。
- 代价：Phase 3-c 需评估 rag-go 模型管理 API 迁 kb-app 的适配层工作量与消费方（agentui 模型中心、连接测试、默认模型）盘点（R-P1-08）。
- 未决（不阻塞）：模型网关 token Secret 命名与轮换流程（见 kb-model-gateway 方案 §11/Q2）；`tenant_llm` legacy 表退场时点。
