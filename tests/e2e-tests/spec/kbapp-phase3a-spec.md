# kbapp-phase3a Spec（Phase 3–4 细化 + 首批 P3-a1/a2/a3 + U18-a，2027-01-01）

- 依据：方案 v1.6 §3.5/§7.7；`docs/phase3-4-implementation-plan-2027-01-01.md` v1.0；ADR-D5；用户指令「细化 Phase 3（P3-a–d）/ Phase 4（U18–U22）未开工，按方案 §4 + D5 ADR 待下一批 方案，调用九步交付技能实施」（作为本批 Spec 批准门通过）。
- 缺口清单与处置（详见 REPORT §2）：

| 编号 | 缺口 | 处置 | 开关/默认 |
|---|---|---|---|
| F-P3A-01 | kb-app memory 缺 forgotten / admin tasks 管理路由 | `internal/memory` 3 转发 handler + 路由注册（沿用 memAdminAuth） | 无 |
| F-P3A-02 | `MEM_ADMIN_KEY` 未接线 | `MemAdminKey()` 链 `KB_MEM_ADMIN_KEY`→`MEM_ADMIN_KEY`；入站门控接受独立管理钥匙 | 钥匙 env；未配保持现状 |
| F-P3A-03 | 任务取消未接入 adminkb | `allowedOperations["rag"]+=cancel` + `RagAdapter.submitCancel` | 无 |
| F-P3A-04 | uid 无 kb-app 应用契约（U18 前置） | `appContractRegistry` 增 `kb-app`（platform-admin/ops-read，platform 档不可直授） | 无 |
| F-P3A-05 | Phase 3–4 无细化可执行清单 | `docs/phase3-4-implementation-plan-2027-01-01.md`（14 WP + 波次/开关/验收/风险） | — |

## 验收与取舍

- 验收=单测 + kb-app `go-gate.sh` 全绿 + uid 相关套件全绿（REPORT §3、TC-PHASE3A 11 例）。
- 取舍：① 本批只落 P3-a 低耦合首三块与 U18 前置契约；P3-a4/a5、P3-b/c/d、Phase 4 其余 WP 明细已冻结待下一批（R6-P3-02）。② `/api/v1/admin/tasks` 用 memory 面既有 `{code:0,message:true,data}` 信封（R6-P3-04）。③ rag cancel 沿用 rag 幂等语义（R6-P3-05）。
- 未做：生产部署/实测（R6-P3-01/03）。
- 归档：`tests/e2e-tests/reports/REPORT-phase3a-u18-2027-01-01.md`、`outline/kbapp-phase3a-recon.md`、`cases/kbapp-phase3a/TC-PHASE3A.md`。
