# models-recutover Spec（批准门产物，2026-12-13）

> 九步交付步骤 5/6 之间批准门。用户 2026-12-13 指令「调用九步交付技能，实施：
> rag tag 落地 → 重触发 kb-app-release（PROD_BUMP_DISABLED=true 外科式）→ ArgoCD 同步
> kb-app-prod → T5 活体 → agentui 复切 models → 真实用户走查」= 预授权，批准后全程自主。

## 对象与范围

- 发版：v0.41.12（四仓同号 tag 已全部落地；kb-app-release #67，PROD_BUMP_DISABLED=true）
- 部署：仅 rag-go 锚点（helm/values-aiwust.yaml `# ci:image-tag-rag-go`）手工提版
  v0.41.11-arm64 → v0.41.12-arm64；combined/mem-go v0.41.12 镜像出 Harbor 不提版（N-03）
- 复切：agentui deploy/k8s/agentui.yaml RAG_GO_RULES 加回 `/api/v1/models=…9382`
- 验证：T5 口径（research §5）——路由活体/鉴权严/契约比对（r33 核心）/真实用户走查

## 缺陷清单与修复状态

| 编号 | 缺陷 | 状态 |
|---|---|---|
| F-MR-01 | rag-go handleListModels 对象信封+默认模型错装（r33 根因） | **已修复**：rag 43ac671（全门禁绿，+14 契约钉），本发版随车 |
| F-MR-02 | AgentUI 列表消费点对非数组零兜底 | **已修复**：agentui ba58fdf（已推，随下次 agentui 发版上线；本次验证依赖后端契约正确，前端兜底为纵深防御） |

## 修复方案取舍（已定）

- 外科式发版：combined v0.41.11→0.41.12 间 56 提交不随车（含 kb-app main 既有 identity
  测试回归 N-01），爆炸半径收窄到 rag-go 单镜像；combined/mem-go v0.41.12 镜像仅入 Harbor
  备用，生产继续跑 0.41.11 combined。
- 契约语义保真优先：type 过滤先于记录合并（python target_type_records 同形）、TEI 附加段、
  (-rank) 排序均复刻；两处已知分歧（ensure_* 写副作用、python None 排序键崩溃）实证生产
  不触发，Go 侧取安全等价（只读 / rank 0 尾排）。

## 报告与归档路径

- 执行记录：results/models-recutover/EXEC-2026-12-13.md + 探针 JSON 留痕
- 报告：reports/REPORT-models-recutover-2026-12-13.md
- 手册：docs/models-recutover-manual.md；大纲：outline/models-recutover.md

## 回滚预案（复切后任何验证不过即触发）

- GitOps 回滚 = 从 RAG_GO_RULES 值删除 `/api/v1/models` 前缀并滚动 BFF pod（r33 同款，
  pyyaml 解析验证后推）；rag-go 镜像回退 = helm 锚点改回 v0.41.11-arm64 再同步。
