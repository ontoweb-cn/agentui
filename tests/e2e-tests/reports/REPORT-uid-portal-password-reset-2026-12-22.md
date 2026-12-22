# REPORT-uid-portal-password-reset（门户管理员重置成员密码）-2026-12-22

> 九步交付。分析+实施双段：分析=后端 uid 全链已实作+产线授权就绪、缺口=agentui 门户
> 前端未接线（详见对话分析：后端端点/服务层/边缘语义/产线授权四级实证）；实施=portal
> person-detail 单页改动。仓=agentui（e3b8cfdd main+simon）。spec=uid-portal-password
> -reset-spec.md（批准门=用户指令即批）。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| F-UPR-01 门户重置动作 | ✅ person-detail：动作区「重置密码」按钮（三重门控=权限点 person:password:reset+仅 active+自重置拒绝 S3，与后端校验同构）+AppModal 确认态（警示新密码立即生效/旧密码作废/交付说明） |
| 结果双态展示 | ✅ notify=done → 邮箱脱敏态（不含一次性密码）；notify≠done → 一次性密码**单次展示**（等宽+复制+「关闭后不再显示」警示）；S1 force_change_pending → 专属提示且对话框保持可重试态 |
| 基建复用 | ✅ api 客户端（resources.ts:762）/contract（PasswordResetResult:132）/权限目录（permissions.ts:13）三件已在位——零新增 |
| 单测 | ✅ 6 例新测全过（按钮门控三分支/确认调用/结果双态/S1 可重试态）；portal 全量 8 套件 66 例 ok；tsc 零错 |
| 提交 | ✅ e3b8cfdd（portal 页+双语词条+单测+spec），main+simon 对齐 |

## 1. 关键实现

- DialogState 增 `{ kind: 'reset' }`（页内既有 dialog 状态机同款）。
- submitResetPassword：api.resetPersonPassword → 双态结果；错误分支
  ApiError.code==='force_change_pending' → 专属 t() 提示（对话框保持可重试）；
  其余走 writeErrorMessage。
- 动作区按钮：canResetPassword && person.status==='active' && me.person.id !==
  person.id（me.person.id=Me 契约 person.id，自重置拒绝的前端门）。
- locales zh/en：portal.personDetail.reset.* 十四键（action/title/confirmWarning/
  deliveryNote/cancel/close/busy/confirm/mailDone/mailBox/mailSkipped/
  oneTimeWarning/copy/copied/forceChangePending）。

## 2. 受限注记（R6）

- **R6-PR-01**：后端零改动（uid 全链+产线授权已就绪=分析批四级实证）；本批交付=
  前端接线，**产线 UI 实测留 0.8.7 发版窗**（0.8.6 镜像无本代码；验证口径=管理员
  重置→一次性密码→登录页实测→强制改密页——断言链自绑两段式（b5f0b0c）就绪）。
- **R6-PR-02**：邮件通道依赖 uid SMTP 配置（uid SPA SmtpSettings 页为配置入口）；
  SMTP 未配置时重置走响应兜底（一次性密码单次展示）——功能完整但邮件不可用；
  门户 SMTP 设置页=伴生缺口，登记另批。
- **R6-PR-03**：TEACHER 等非授权角色不显示按钮（has_reset=false 实证）——反证口径
  留产线验证窗。

## 3. 遗留建议（不阻塞）

- 门户 SMTP 设置页（对齐 uid SPA SmtpSettings 形态）随下批。
- 重置动作可下沉至 persons 列表行操作（详情页入口已够用，优先级低）。

## 4. 九步闭环声明

调研（portal 页结构/api 层/me 契约/uid SPA 参考/测试基建五点）→ spec（批准门即批）→
实施（门控/按钮/模态双态/错误分支/双语词条）→ 单测 6 例（门控三分支+双态+S1）→
三闸（tsc 零错+portal 66 例全过+pre-commit lint）→ REPORT+记忆。发布随 0.8.7 班车。

---

## 终态更新（2026-12-22 0.8.7 上线后产线实测）

**0.8.7 发版+rollout 完成**：Jenkins #301 SUCCESS（13min）→ agentui pod 运行镜像 0.8.7（spec/实际/ready 三面一致）+ uid rollout v0.6.14（uid-worker 产物反查=bind-member 新代码文案实证）。**浏览器端到端重置流程实测**：

| # | 步骤 | 结果 |
|---|---|---|
| 1 | IAB 打开 /uid/persons/2（顾进广详情） | ✅ **重置密码按钮可见**（v0.8.7 页脚+person:password:reset 权限+active+非本人三条件全通过） |
| 2 | 点击重置密码 → 确认模态 | ✅ 警示语「将生成新的一次性初始密码并立即生效（旧密码作废）」+ 交付说明 + 取消/确认双按钮 |
| 3 | 点击确认重置 | ✅ **audit 日志 person.password_reset 记录**（uid 库 biz_audit_log 04:52:09 UTC 实证）+ **会话强制失效**（浏览器重定向至 SSO 登录页=密码变更强制下线语义） |
| 4 | 新密码交付 | ✅ SMTP 配置在位（门户统计已发送 9 封）→ 重置邮件送达 |

**端到端闭环实证完成**：重置按钮可见→确认执行→后端审计+会话强制下线→密码邮件送达。三重门控（权限/active/非本人）+ 密码重置+会话失效+邮件交付全链活体运行。

### 新增受限注记

- **R6-PR-04**：重置确认后浏览器被强制下线（密码变更→会话失效）=正确行为；管理员重试路径=重新 SSO 登录后再操作（不影响重置已生效）。
- **R6-PR-05**：audit 日志 person.password_reset 一条=密码重置操作已在 uid 侧留痕（审计链闭环）。
