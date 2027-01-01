# kbapp-phase3a 调研笔记（Phase 3–4 细化与首批落地，2027-01-01）

- 主题：Phase 3（P3-a–d）+ Phase 4（U18–U22）细化并首批实施（P3-a1/a2/a3 + U18-a）；依据方案 v1.5 §3.5/§4 与 D5 ADR。
- 运行库/仓库：kb-app `/tmp/kbapp-profile-wt`；uid `/Users/simon/workspace/intellect-uid`；agentui `/Users/simon/workspace/agentui`；rag-go/mem 参考（`/Users/simon/workspace/intellect-rag`、`/Users/simon/workspace/intellect-mem`）。

## 1. 缺口定位（文件/行）

| 域 | 现状 | 缺口 |
|---|---|---|
| kb-app memory admin | `internal/memory/handler.go:93-120` 已挂 7 条 admin 路由（init-*/by-tenant/batch-delete/index-exists/index）；`routes.go` 有 `adminIndexExists`/`adminDeleteIndex` 转发模式 | 缺 `DELETE /admin/messages/{id}/forgotten`、`GET /admin/tasks`、`GET /admin/tasks/{id}`（mem-server `intellect-mem/internal/handler/admin.go:141,216,288` 已有） |
| MEM_ADMIN_KEY | kb-app `client.go:92` 只读 `KB_MEM_ADMIN_KEY`；`handler.go:210` 入站门控只认 `AdminAPIKey`（MEM_SERVICE_API_KEY/MEM_API_KEY）；mem-server `internal/server/server.go:264-269` 用 `MEM_ADMIN_KEY`，未配时告警且 admin 与业务同钥匙 | kb-app 不认 `MEM_ADMIN_KEY`；入站门控不认独立管理钥匙 |
| 任务取消 | kb-app `adminkb/handler.go:59` `allowedOperations["rag"]={index,retrieve,parse}`；`rag_adapter.go` Submit 仅 index/parse；rag-go `internal/httpapi/batch3.go:102-127` 有 `POST /api/v1/tasks/{task_id}/cancel`（代租户身份、任务不可见也 200） | adminkb 无 cancel 操作 |
| uid 应用契约 | `intellect-uid/internal/app/preflight_app.go:72-123` 注册表只有 `ai-devops`/`aistack`；`GET /api/app-contracts`（server.go:209） | 无 `kb-app` 契约与平台权限点（R-P2-05，D7 前置） |

## 2. 细化方案（14 WP）

- 成文 `docs/phase3-4-implementation-plan-2027-01-01.md`：P3-a（a1–a5）、P3-b（b1–b3）、P3-c（c1–c3）、P3-d（d1–d3）、Phase 4（U18-a/b、U19、U20、U21、U22）。
- 每 WP 含：目标接口、形态（A/B）、开关/灰度、验收、依赖、工期、回滚；含实施顺序（4 波次+并行）、开关与回滚矩阵、验收用例矩阵、风险登记。

## 3. 手册↔代码检视要点

- 本批用户可见面为管理 API（kb-app admin 路由/uid app-contracts 输出），无前端页面变更；口径并入细化方案与报告。
- 错误路径：forgotten 上游 400→400/其余非 200→500；tasks list 上游 400→400；task by id 上游 404→业务码 404、400→400；cancel 缺 task_id→400/40001、上游 404→404/40401、4xx→ErrRejected、5xx→ErrUnavailable；admin 门控 401（新钥匙）/strict 503。
- 开关：无新增长期开关；`MEM_ADMIN_KEY`/`KB_MEM_ADMIN_KEY` 为钥匙链；其余 13 WP 开关矩阵在细化方案 §5。
