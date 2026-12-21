# spec：uid-owner-upstream（Phase 3：tenant owner 上游化 + #20 并档）2026-12-21

> 九步交付。依据=uid-identity-gap-remediation-plan §5（3a/3b/3c）+ 产线实证（Phase 0/绑定回填）。
> 批准门=用户指令即批（「评估并实施 Phase 3」）。仓=intellect-uid + intellect-kb-app。

## 0. 范围裁定（3a 已随发版窗批完成）

- **3a**：身份统一已成立——simon/1303027 等 external_identity 绑定 + simon 落投影（75→99）。
- **3b 本批代码**：uid `person.tenant_role`（owner/admin/normal；NULL=派生）全链路：
  迁移 0021（pg/mysql）→ domain+词表校验 → PUT /api/persons/{id} 白名单（只允许 active，
  非投影字段，变更历史+审计）→ syncfeed personEntry 携带（Store 装饰器自动进变更日志）；
  kb 侧 identity_user.tenant_role 列（ensureIdentityUserColumns 自动补齐）→ uid_source
  解析（脏载荷降级空）→ upsertUserMirror CASE 保留语义 → 租户档派生双路（全量+refresh）
  **max(显式,派生) 只升不降**，显式授予者无派生关系也落行（owner 常态即此）。
- **3c 本批数据**：产线 owner 授予 person 1(simon)/3(1303027) → 同步 → kb uid 行 owner 核验
  → 两条人工行（a4e3d7e1…/3c53f7c5…）停用（kb_user_ext.enabled_local=0）+ 其 local owner
  membership 软删 + 冲突销账。**范围裁定**：另两条 local 行（Admin/intellect 系统成员，非
  uid person）保留——系统账号不在 uid 主数据域，owner 仍由 local 行承载（R6 登记）。

## 1. 用例（TC-UOU）

| 编号 | 断言 | 仓 |
|---|---|---|
| 1-1 | PUT tenant_role owner：写档+审计 person.update+字段历史 | uid |
| 1-2 | 非法词表拒绝且不落库；清除("")合法 | uid |
| 1-3 | pending_account 拒绝授予 | uid |
| 1-4 | person 变更载荷携带 tenant_role（sync_change） | uid |
| 1-5 | kb 全量派生：显式 owner 无派生关系落 owner 行；显式 admin+派生 member→admin；未显式→normal | kb |
| 1-6 | kb 增量 refresh：显式升级 admin→owner 生效 | kb |
| 1-7 | 产线：owner 写入→增量轮→kb uid 行 owner；人工行停用后 effective 视图无 local owner、dsl 消费面 owner 由 uid 行承载 | 产线 |

## 2. 发版

uid v0.6.12 走 **Jenkins**（推 tag→GWT 触发核验→invoke 直点兜底）+ argocd sync（migrate init
容器自动应用 0021）；kb 走发布中心四仓同 tag（release-tags.sh 顺序 rag→dsl→mem→kb-app）
+ helm 锚点自动 bump + argocd intellect-kb-app-prod 手动 sync。

## 3. 报告

reports/REPORT-uid-owner-upstream-2026-12-21.md
