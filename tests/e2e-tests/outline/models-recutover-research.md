# models-recutover 调研笔记（2026-12-13，九步交付步骤 1）

> 模块：rag-go /api/v1/models 契约修复发版（v0.41.12）+ T5 活体 + agentui 复切
> 链路：AgentUI/INTELLECT-WEBUI → BFF(RAG_GO_RULES) → rag-go(9382) → postgres 元数据

## 1. 事故与修复本体（已落地代码）

- r33 事故（2026-12-12）：rag-go v0.41.11 `handleListModels` 返回 `data:{models:[…]}` 对象信封
  且内容错装默认模型（与 /models/default 共用 TenantDefaultModels）；python 契约=裸数组+
  `list_tenant_added_models` 全语义。AgentUI `unwrapEnvelope` 直通对象 → `buildModelTree`
  `.filter/.some` 崩 → SystemSetting 6×ModelTreeSelect 整页 ErrorBoundary。
- 修复：rag 仓 `43ac671`（internal/metadata/added_models.go + httpapi batch3）——
  工厂目录(factorycatalog)∪租户手工记录、状态过滤(active 并入/inactive/unsupported 剔除)、
  type 过滤先于记录合并（python target_type_records 同形）、TEI Builtin 附加、
  (-rank, provider, instance) 排序；data=裸数组直出（空集非 nil）。+14 契约钉，全门禁绿。
- 前端兜底（独立修）：agentui `ba58fdf` unwrapEnvelopeList 五点+buildModelTree 双层守卫
  +memories 归一（随下次 agentui 发版上线，本次不发 agentui 镜像）。

## 2. python 契约（生产镜像实证，/intellect/.venv/.../api/apps/）

- 路由：`GET /models`（restful_apis/models_api.py，login_required + add_tenant_id_to_kwargs，
  `request.args.get("type")` 过滤）。
- 响应：`get_result(data=result)` → `{code:0, data:[6 键条目...]}`——**data 为裸数组**。
- 条目 6 键：model_type[]、name、provider_id、provider_name、instance_id、instance_name。
- 语义（services/models_api_service.py:list_tenant_added_models）：tenant_model_provider →
  tenant_model_instance → tenant_model 记录 + FACTORY_LLM_INFOS 目录合并 + 状态过滤 +
  TEI 附加（COMPOSE_PROFILES/TEI_MODEL，生产实证未配置→不触发）。
- 生产 env 实证：MINERU/PADDLE/OPENDATALOADER/TEI 均 0 命中 → python 的 ensure_* 写副作用
  分歧失活，Go 只读实现等价。

## 3. 部署链真相（步骤 1「部署真源」确认）

- **kb-suite 部署清单唯一源 = kb-app 仓 `helm/`**（rag 仓 chart 已退役）；rag-go 镜像 tag 锚点
  = `helm/values-aiwust.yaml` 行 267 `tag: "v0.41.11-arm64"  # ci:image-tag-rag-go`。
- GitOps：ArgoCD 应用 `intellect-kb-app-prod`（ns argocd，盯 gitee kb-app main，**无自动同步**，
  需手动 patch operation.sync；2026-12-13 实测已 Synced@9503db5、Healthy，无未知挂起差异）。
- 出镜像唯一入口 = Jenkins `intellect-multi-arch/intellect-kb-app-release`（Gitee tag webhook
  触发；手工重跑需 TAG_NAME 参数）：四仓同号 tag 硬门槛 → combined/rag-go/mem-go 三镜像
  → bump-prod 自动提版三锚点+Chart appVersion。**本次 PROD_BUMP_DISABLED=true 外科式**：
  只出镜像，锚点手工只提 rag-go 一处（combined 自 v0.41.11 起积压 56 提交不随车）。
- 集群 8 节点全 arm64 → 镜像 tag 带 `-arm64` 后缀。
- BFF 面：agentui `deploy/k8s/agentui.yaml` RAG_GO_RULES 前缀路由（当前 10 前缀，
  models 已删=r33 回滚态）；ArgoCD `agentui` 应用同样手动同步。

## 4. 既有风险与现状注记

- kb-app main 既有 Go 测试回归：internal/identity `TestIntegrationEnsureExternalUser`
  （mysql+postgres 双方言）`per-user tenant missing: identity_not_found`——56 提交窗口内引入，
  非本次改动；发版管道不跑 go 测试，不拦发版；单独立案（R6 注记 N-01）。
- `intellect-rag-go-platform` job 自 12-11 红（历史遗留，R6 注记 N-02）。
- 真实用户走查依赖浏览器登录会话（IdP 凭据不在本机）——优先浏览器自动化尝试，
  不可行则按 C5-01 先例转用户走查（R6 注记预登记）。

## 5. T5 活体验证口径（r 系列既定 + r33 教训）

1. 路由活体：rag-go /api/v1/models HTTP 200；
2. 鉴权严：无身份/假租户 → 401/404 拒绝，不 200；
3. **契约比对（r33 新增）**：rag-go 响应与 python 同租户响应——data 均为裸数组、
   条目 6 键一致、内容为已加模型（非默认模型）；
4. 真实用户走查：模型管理页/聊天模型选择器正常（UI 级）。
