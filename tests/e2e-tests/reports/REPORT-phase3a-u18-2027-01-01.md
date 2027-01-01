# 九步交付报告：Phase 3–4 细化方案与首批落地（P3-a1/a2/a3 + U18-a，2027-01-01）

- 模块：`kbapp-phase3a-u18`（Phase 3–4 细化 + P3-a 低耦合首三块 + U18 前置契约）
- 依据：`docs/kb-app-management-consolidation-plan-2027-01-01.md` v1.6 §3.5/§7.7；`docs/phase3-4-implementation-plan-2027-01-01.md` v1.0；`docs/ADR-D5-model-source-2027-01-01.md`
- 范围：kb-app（P3-a1/a2/a3）、intellect-uid（U18-a）、agentui（文档/资产）

## 1. 细化方案摘要（14 个工作包）

详见 `docs/phase3-4-implementation-plan-2027-01-01.md`：

| 批次 | WP | 内容 | 形态 | 状态 |
|---|---|---|---|---|
| P3-a | a1 记忆管理缺口（forgotten/tasks） | kb-app `internal/memory` 转发 mem-server | B | ✅ 本批 |
| P3-a | a2 `MEM_ADMIN_KEY` 接线 | `MemAdminKey` 链 + 入站门控 | B | ✅ 本批 |
| P3-a | a3 任务取消接 adminkb | rag `cancel` 操作 → `/api/v1/tasks/{id}/cancel` | B | ✅ 本批 |
| P3-a | a4 系统运行配置补齐 | storage/config、stats/status、oceanbase、app permissions | A/B | 📋 下一批 |
| P3-a | a5 mem admin 面收内网 | NetworkPolicy + 服务令牌 | 运营 | 🧭 部署项 |
| P3-b | b1 聊天渠道 / b2 连接器 / b3 Langfuse | kb-app 新域（配置/调度/日志）+ 引擎执行 | A/B | 📋 下一批 |
| P3-c | c1 模型中心适配层 / c2 连接测试 / c3 modelGateway 对齐 | 读写 RAG DB 模型中心 4 表，无新表（ADR-D5） | B→A | 📋 下一批 |
| P3-d | d1 rag /api/v1/admin/* 退役 / d2 插件工具退役 / d3 死代码清理 | 前置=U6 上产+对拍 | — | 📋 下一批 |
| Phase 4 | U18-a kb-app 应用契约 | uid `appContractRegistry` + platform 权限点 | — | ✅ 本批 |
| Phase 4 | U18-b 运维管理身份接 UID 权限 / U19 sync-back 退役 / U20 门户 API-only 页 / U21 文档台账 / U22 观测告警 | 明细见细化方案 | — | 📋 下一批 |

## 2. 本批结论摘要（缺陷/缺口 → 实现 → 验收证据）

| 项 | 原缺口 | 实现 | 验收证据 |
|---|---|---|---|
| P3-a1 | kb-app `internal/memory` 缺 `forgotten` / `admin/tasks` 管理路由（mem 管理面缺口） | `routes.go` 新增 3 handler：`adminPurgeForgotten`（→ mem `DELETE /api/v1/admin/messages/{id}/forgotten`，返回 `{purged}`）、`adminListTasks`（转发 5 过滤参数，items/total + `X-Total-Count`）、`adminGetTask`（上游 404→业务码 404、400→400）；`handler.go` 注册 3 路由（沿用 `memAdminAuth`） | `admin_tasks_test.go`：`TestAdminPurgeForgottenForwardsAndShapes` / `TestAdminTasksListForwardsFilters` / `TestAdminTaskByIDMaps404` PASS |
| P3-a2 | `MEM_ADMIN_KEY` 未接线（kb-app 只认 `KB_MEM_ADMIN_KEY`；入站门控不认独立管理钥匙） | `MemAdminKey()` = `KB_MEM_ADMIN_KEY` → `MEM_ADMIN_KEY`；`memAdminAuth` 入站接受 `AdminAPIKey` 或 `MemAdminKey` 任一（皆空保持 Python parity / strict 503） | `TestMemAdminKeyGateAcceptsDedicatedKey`（空钥匙 401→专用钥匙 200、优先级）+ `TestMemAdminKeySharedSpellingFallback` + 既有 `TestAdminPathUsesDedicatedKey`/`TestAdminGateCoversEveryOutboundKey`/`TestAdminStrictModeRefusesWhenUnconfigured` 全绿 |
| P3-a3 | 任务取消未接入 adminkb（计划 P3-a） | `allowedOperations["rag"]+=cancel`；`ValidateParams` cancel 分支（task_id `[A-Za-z0-9_-]{1,128}` + tenant_id/user_id）；`submitCancel` 调 rag `POST /api/v1/tasks/{id}/cancel`（代租户身份头），返回 Execution state=`canceled`；错误映射 404→ErrNotFound(40401)/4xx→ErrRejected/5xx→ErrUnavailable | `TestRagAdapterCancel`（202/canceled + 请求路径断言 + 缺 task_id 400）、`TestRagAdapterCancelNotFound`（404/40401）PASS |
| U18-a | uid 无 `kb-app` 应用契约（R-P2-05，D7 前置） | `appContractRegistry` 增 `kb-app`：`platform-admin`（platform 档不可直授，壳 `kb-app-platform-admin`）、`ops-read`（platform 档）；`GET /api/app-contracts` 契约 3 条（ai-devops/aistack/kb-app 排序） | uid `TestListAppContracts`（更新 3 契约 + kb-app 2 perms platform/non-assignable）+ `TestAppContractRegistry_AllContractsValid/kb-app` PASS；`go test ./internal/app ./internal/api` 全绿 |

## 3. 用例执行结果

| 组 | 套件 | 结果 | 说明 |
|---|---|---|---|
| G1 memory admin 路由 | kb-app `go test ./internal/memory` | 5 新增 PASS + 既有全绿 | forgotten/tasks list/tasks get + key 门控 |
| G2 adminkb cancel | kb-app `go test ./internal/adminkb` | 2 新增 PASS + 既有全绿 | 202/canceled、400、404 映射 |
| G3 uid 契约 | uid `go test ./internal/app ./internal/api` | 全绿 | 3 契约 + 通用契约校验 |
| G4 kb-app 全量门禁 | `scripts/go-gate.sh` | 全绿 | gofmt/build/vet/全量 test/契约对拍/分层/存量计数（114/77 未增长）/golangci-lint/race |
| G5 文档 | 方案 v1.6 §7.7、细化方案 v1.0、本报告/资产 | 完成 | — |

## 4. 交付物清单

### intellect-kb-app
- `internal/memory/routes.go`（3 admin handler）、`handler.go`（注册 + memAdminAuth 独立管理钥匙）、`client.go`（MemAdminKey 链）、`admin_tasks_test.go`（新增）
- `internal/adminkb/handler.go`（allowedOperations rag cancel）、`rag_adapter.go`（ValidateParams cancel + submitCancel）、`rag_dsl_adapter_test.go`（2 新测试）

### intellect-uid
- `internal/app/preflight_app.go`（kb-app 应用契约）、`preflight_app_test.go`（3 契约断言）

### agentui
- `docs/phase3-4-implementation-plan-2027-01-01.md`（细化方案 v1.0）、`docs/kb-app-management-consolidation-plan-2027-01-01.md`（v1.6 §7.7）、`tests/e2e-tests/{outline/kbapp-phase3a-recon.md,cases/kbapp-phase3a/TC-PHASE3A.md,spec/kbapp-phase3a-spec.md,reports/REPORT-phase3a-u18-2027-01-01.md}`

## 5. 受限注记（R6）

| # | 注记 |
|---|---|
| R6-P3-01 | **未发版**：本批改动未发版（kb-app/uid 镜像随下一列车；agentui 仅文档）。生产启用 `MEM_ADMIN_KEY` 需两侧同值并重启。 |
| R6-P3-02 | **P3-a 其余与 P3-b/c/d、Phase 4 其余 WP 未实施**：细化方案 §3 已冻结明细（P3-a4 系统运行配置、P3-a5 mem admin 内网、P3-b1–b3、P3-c1–c3、P3-d1–d3、U18-b、U19、U20、U21、U22），按 §4 波次下一批实施。 |
| R6-P3-03 | **mem-server admin 行为未实测**：kb-app 侧以 httptest 假上游验证转发形状；mem-server 真库/真路由联调留发版后（P3-a5 内网收敛同窗）。 |
| R6-P3-04 | **`/api/v1/admin/tasks` 响应沿用 memory 信封**（`{code:0,message:true,data:{items,total}}` + `X-Total-Count`），与 mem-server 原 `{code:0,message:"ok",data:{items,total}}` 的 message 字段差异属 kb-app memory 面既有约定（by-tenant 同形）。 |
| R6-P3-05 | **rag cancel 幂等语义**：rag-go `handleTaskCancel` 对不可见任务也返回 200 `data:true`（幂等），适配器据此报 `canceled`；「任务是否真实存在」的严格判定依赖 rag 侧后续加严（不影响取消语义）。 |
| R6-P3-06 | **uid 契约变更影响面**：`appContractRegistry` 是 `GET /api/app-contracts` 唯一来源；前端动态消费无硬编码 2 条；测试已更新为 3 条。 |
| R6-P3-07 | **kb-app 应用契约权限点命名**：`platform-admin`/`ops-read` 为约定名（IdP Role 壳 `kb-app-platform-admin` / `kb-app-ops-read`）；U18-b 接线时以本契约为准。 |

## 6. 遗留建议（不阻塞）

1. 按细化方案 §4 波次推进：波次1（P3-a4/P3-a5/U22）→ 波次2（P3-b）→ 波次3（P3-c）→ 波次4（P3-d）→ 并行 Phase 4（U18-b/U19/U20/U21）。
2. 发版窗口内同步做 `MEM_ADMIN_KEY` 两侧同值配置与 mem admin 内网收敛。
3. 细化方案 §7 风险项（模型第四套源、连接器 cron 消费方、admin 退役前置、legacy 会话 break-glass）在实施时逐项勾选验收。

## 7. 九步闭环声明

步骤 1 调研（现状基线 + 缺口定位，`outline/kbapp-phase3a-recon.md`）；步骤 2/3 手册↔代码检视并入细化方案与方案 §7.7；步骤 4 用例见 `cases/kbapp-phase3a/TC-PHASE3A.md`；步骤 5 执行与缺口编号（F-P3A-01..04）见 spec；步骤 6 实现全部落地（kb-app/uid）；步骤 7 构建/vet/gofmt/门禁全绿；步骤 8 回归（kb-app `go-gate.sh` 全绿、uid 相关套件全绿）；步骤 9 文档/报告/记忆更新完成。未发版与其余 WP 见 R6-P3-01/02。

## 8. 评审整改批（2027-01-01）

评审报告 `REVIEW-phase3a-p2-2027-01-01.md`（P0=0；P1×2；P2×13；P3×6）→ 整改已全部落地并推送（详见评审报告 §6 整改记录表）：

- **P1**：SEC-P3A-01 mem admin 双钥匙门控与 mem-server 同口径（业务钥匙在管理钥匙已配时 401）；SEC-P2-01 rag offboard 脱离请求上下文 + 延长写超时。
- **安全 P2**：路径 id 校验+PathEscape；上游错误脱敏（仅日志）；memory admin 写操作 adminaudit JSONL；常量时间比较；cancel 改动作路由（不伪造 Execution）；rag offboard 审计；offboard Drain 互斥/done 重入队/异步钩子/死信；reconcile GET 只读 + POST apply + 安全阈值。
- **质量 P2/P3**：转发 helper 抽取、注解修正、uid 契约 HTTP 级测试、按 app_code 断言、key 矩阵注释等。
- 复跑门禁：kb-app `scripts/go-gate.sh` rc=0；rag `lint_gate.sh` 0 问题 + `go test ./internal/httpapi ./internal/adminusers` 绿；uid `go test ./internal/app ./internal/api` 绿。
- 未关闭：SEC-P3A-07（U18-b 接线，属 Phase 4 下一 WP）。
