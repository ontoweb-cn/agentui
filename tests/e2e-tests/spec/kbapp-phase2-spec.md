# kbapp-phase2 Spec（Phase 2 身份/租户管理替换，2027-01-01）

- 依据：方案 v1.5 `docs/kb-app-management-consolidation-plan-2027-01-01.md` §3.3 / §6.3 决策（D1–D10）/ §7.6.5 勘察 / §7.6.6 实施记录；用户指令「调用九步交付技能实施：Phase 2（U6–U13）…」（作为本批 Spec 批准门已通过）。
- 缺陷/缺口清单与处置（详见 §7.6.6 与 REPORT §1）：

| 编号 | 缺口 | 处置 | 开关/默认 |
|---|---|---|---|
| F-P2-01 | 停用/删除无 offboarding 级联（api_token/legacy/rag/mem） | kb-app `internal/offboard` + `kb_offboard_queue` + `Syncer.SetOffboardHook`；rag `POST /internal/v1/users/offboard` | `KB_OFFBOARD_ENABLED` 默认 off |
| F-P2-02 | `explicitTenantRoles`/`MembershipsByUser` 未过滤 `enabled_upstream` | SQL 过滤修复 | 无开关（安全修复） |
| F-P2-03 | uid 全量对账缺口（Full==Incremental） | `UIDSource.FullLiveCodes` + `identity.Reconciler` + `/internal/v1/identity/reconcile` | `apply` 查询参数默认 false |
| F-P2-04 | 旧共享 `user` 表读取（tenantapi/searchapp） | 改读 `identity_user`（+`kb_user_preferences`）；tenantapi 保留 legacy 兜底 | 无开关（读路径增强） |
| F-P2-05 | 遗留身份写管理面无冻结 | `legacyIdentityAdminGate` + `/internal/v1/identity/sync/*` | `KB_LEGACY_IDENTITY_ADMIN` 默认 true |
| F-P2-06 | 旧管理页入口 | agentui `PortalMigrated` 跳转（U11） | 无开关 |
| F-P2-07 | KB key 命名/归属 | 契约注释登记（D8）；接口不变（U12） | 无 |
| F-P2-08 | D7 规划 | §7.6.6 规划文档（U13） | 无 |

## 验收与取舍

- 验收以单测/门禁为证（REPORT §2、TC-PHASE2 22 例）。未做生产部署与浏览器走查（R6-P2-01/08）。
- 取舍：① mem 清理仅 per-user tenant（共享租户按 owner 过滤端点缺失，避免误删）；② Reconcile 不含 memberships（无全量成员快照）；③ `/admin/tenant-bindings` 不跳转（BFF 绑定配置非 uid 身份）；④ 旧页面组件保留待 P3-d 清理。
- 发版：kb-app/rag/dsl/mem 四仓同 tag `v0.42.49` 列车 + agentui `v0.8.28`；开关按 R6-P2-02 顺序灰度。
- 归档：`tests/e2e-tests/reports/REPORT-phase2-identity-2027-01-01.md`、`tests/e2e-tests/cases/kbapp-phase2/TC-PHASE2.md`、`tests/e2e-tests/outline/kbapp-phase2-recon.md`。
