# Spec：agentui 门户「管理员重置成员密码」（uid-portal-password-reset，2026-12-22）

> 九步交付。依据=docs/uid-sync-guard-r6-notes-analysis 与产线 persons 页缺口分析
> （后端 uid 全链已实作+产线授权已就绪；缺口=agentui 门户前端未接线）。
> 批准门=用户指令即批。仓=agentui（portal 前端单页改动）。

## 0. 缺陷清单

| ID | 级别 | 缺陷 | 证据 |
|---|---|---|---|
| F-UPR-01 | P2 | 门户 person-detail 页缺「重置密码」动作——管理员无法经门户重置成员密码（uid 后端 POST /api/persons/{id}/password-reset 全链已实作+platform_admin 已授权 scope_all，产能闲置） | 产线 /uid/org?tab=persons 实查无入口；api 客户端/contract/权限目录三件已在位（resources.ts:762/contract.ts:132/permissions.ts:13） |

## 1. 修复方案

person-detail.tsx 单页改动（对齐 uid 仓 PersonDetail 参考实现语义）：

1. DialogState 增 `{ kind: 'reset' }`；动作区（page-actions）增「重置密码」按钮，
   门控=canResetPassword && person.status==='active' && me.person.id !== person.id
   （三条件与后端校验同构：权限点/active/自重置拒绝 S3）。
2. AppModal reset 对话框双态：确认态（警示语：新密码立即生效+旧密码作废+邮件/单次展示
   交付说明）→ 结果态双分支：
   - notify==='done' → 邮件送达提示 + email_masked 展示；
   - notify!=='done' → 一次性密码**单次展示**（等宽字体+复制按钮+「关闭后不再显示」警示）。
3. 错误处理：ApiError.code==='force_change_pending' → 专属提示（密码已生效但标记未落，
   重试出新密码），对话框保持可重试态；其余错误走既有 writeErrorMessage。
4. api 客户端：resetPersonPassword 已在位（resources.ts:762），contract
   PasswordResetResult 已在位——零新增。
5. i18n：portal.personDetail.reset.* 键（zh/en 双语）。

## 2. 验证计划

- 单测（portal/__tests__/person-detail-reset.test.tsx，jest+RTL，mock useMe/i18n/api）：
  按钮门控三分支（有权限 active 显示/无权限隐藏/本人隐藏）、确认后 API 调用、
  结果双态渲染（done 邮箱态/未达一次性密码态）、force_change_pending 错误保持可重试。
- 三闸：type-check + jest（portal 目录）+ eslint（pre-commit）。
- 发布=0.8.7 班车（与 BFF 断言链 Phase 2 同窗）；产线验证口径=管理员登录→人员详情→
  重置→一次性密码→登录页实测→强制改密页（后端已武装，断言链自绑两段式就绪）。

## 3. 报告与归档

REPORT=tests/e2e-tests/reports/REPORT-uid-portal-password-reset-2026-12-22.md。
R6 注记预登记：后端零改动（uid 全链+产线授权已就绪=分析批结论）；产线 UI 实测留
0.8.7 发版窗（本批交付=代码+单测，随班车发布）。
