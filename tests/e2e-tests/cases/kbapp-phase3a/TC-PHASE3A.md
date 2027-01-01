# 用例：kbapp-phase3a（Phase 3 首批 P3-a1/a2/a3 + U18-a）

- 截图目录：无（本批为 Go 单测与门禁；无 UI 变更）
- 前置依赖：kb-app / uid 工作区；Go 单测夹具（httptest 假上游、gin 测试引擎）
- 隔离声明（R3/R5）：单测假上游/假目录实例均进程内临时对象，无共享数据写入；无生产调用。
- R6 现状口径：未发版；其余 WP 见细化方案与报告 §5。

| 编号 | 目的 | 前置/数据 | 预期 | 结果 |
|---|---|---|---|---|
| TC-P3A-01 | forgotten 转发与信封 | fake mem `/api/v1/admin/messages/mem-1/forgotten` → `{purged:3}`；DELETE `...?tenant_id=tenant-x` | 200/`code:0`/data.purged=3；上游路径与 query 含 tenant_id | PASS |
| TC-P3A-02 | admin tasks 列表过滤透传 | fake mem `/api/v1/admin/tasks` → items 1/total 1；GET 带 5 参数 | 200/`code:0`/items=1/total=1；query 全部透传 | PASS |
| TC-P3A-03 | task by id 与 404 映射 | fake mem `/tasks/t1` 200、`/tasks/missing` 404 | t1 200 data.task_id=t1；missing HTTP 200 + 业务码 404 | PASS |
| TC-P3A-04 | 独立管理钥匙入站门控 | `MEM_ADMIN_KEY=dedicated-admin`（AdminAPIKey 空） | 无钥匙 → 业务码 401；Bearer dedicated-admin → 0；`KB_MEM_ADMIN_KEY` 优先于 `MEM_ADMIN_KEY` | PASS |
| TC-P3A-05 | MEM_ADMIN_KEY 回落链 | `KB_MEM_ADMIN_KEY=""`、`MEM_ADMIN_KEY=shared` | `MemAdminKey()`=shared | PASS |
| TC-P3A-06 | rag cancel 成功 | fake rag `/api/v1/tasks/task-rag-1/cancel` 200 `data:true`；POST executions type=rag operation=cancel params 三键 | 202/code0；Execution ID=task-rag-1、state=canceled、operation=cancel；后端收到 `POST /api/v1/tasks/task-rag-1/cancel` | PASS |
| TC-P3A-07 | rag cancel 缺 task_id | 同 harness，params 仅 tenant_id/user_id | 400/40001（不打后端） | PASS |
| TC-P3A-08 | rag cancel 上游 404 | fake `/api/v1/tasks/gone/cancel` 404 | 404/40401 | PASS |
| TC-P3A-09 | uid kb-app 契约投影 | `app.ListAppContracts()` | 3 契约排序 ai-devops/aistack/kb-app；kb-app 2 perms 均 platform 档且 assignable=false（platform-admin/ops-read）；seeds 非 nil 空 | PASS |
| TC-P3A-10 | 全量门禁 | kb-app `scripts/go-gate.sh`；uid `go test ./internal/app ./internal/api` | kb-app 全绿（存量计数 114/77 未增长）；uid 全绿 | PASS |
| TC-P3A-11 | 文档一致性 | 方案 v1.6 §7.7、细化方案 v1.0（14 WP）、报告/outline/cases/spec | 三处 WP 命名/状态/开关一致 | PASS |
