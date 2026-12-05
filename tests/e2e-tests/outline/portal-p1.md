# 门户 P1 测试大纲（portal-p1）

- 关联：`outline/portal-p1-research.md`、`docs/portal-p1-manual.md`
- 执行基线：无运行中的 agentui/BFF/uid 服务（R6-01），UI 用例标记「受限」，静态用例按代码核对执行
- 截图目录：`results/portal-p1/`（受限，本次无截图）
- 隔离声明：本模块用例不写业务数据；角色保存用例如后续在有环境执行，使用 `e2e-p1-` 前缀角色并事后删除（R3/R5）
- 原生弹窗：停用/启用、未保存切换确认使用浏览器 `confirm`，自动化需预先 `handle_dialog(accept)`

## 用例矩阵

| 用例 | 主题 | 类型 | 关联手册 | 预期 | 当前状态 |
|---|---|---|---|---|---|
| TC-P1-01-01 | 个人资料入口与信息展示 | UI/静态 | 1.1-1.2 | 侧栏可见「个人资料」，信息/范围/权限完整 | 静态通过 / UI 受限（R6-01） |
| TC-P1-01-02 | 个人资料退出登录 | UI | 1.1/1.3 | 调 agentui 登出并清理 IdP 会话 | UI 受限（R6-01） |
| TC-P1-02-01 | 角色详情深链与保存 | UI/静态 | 2.1-2.3 | `/portal/roles/:code` 可直达、编辑保存成功 | 静态通过 / UI 受限（R6-01） |
| TC-P1-02-02 | 分配记录分页与撤销 | UI | 2.2 | 分页 20 条、撤销后刷新 | UI 受限（R6-01） |
| TC-P1-03-01 | 侧栏中英切换 | UI/静态 | 3 | 13 项二级与一级菜单随语言切换 | 静态通过 / UI 受限（R6-01） |
| TC-P1-03-02 | 部署 env 与门控 | 静态/运维 | 4 | 清单/文档全部为 `INTELLECT_UID_*`/`UID_*`，开关生效路径正确 | 静态通过 |

## 缺陷清单（步骤 5 产出）

| 编号 | 描述 | 严重度 | 归属 |
|---|---|---|---|
| D-01 | 门户无个人资料页与入口 | P1 | 本次修复 |
| D-02 | 无角色详情深链路由，列表无法直达详情 | P1 | 本次修复 |
| D-03 | 二级侧栏文案硬编码中文，en 无词条 | P2 | 本次修复 |
| D-04 | 部署清单/README 仍用 `INTELLECT_AUTH_ENABLED`、`HIEDU_*`，按文档部署能力恒 false | P1 | 本次修复 |
| D-05 | Profile 若照搬 uid 会使用独立门户登出地址，产生双登录态 | P1 | 本次修复（改用 `useLogout`） |
| D-06 | uid `RoleDetail` 668 行与门户 `RoleEditor` 重叠 | 观察项 | 复用现有实现，不重复移植 |

## 受限注记

- R6-01：无运行环境，步骤 5/7/8 的 UI 操作与截图无法执行；以 `type-check`、`build`、`jest`、静态 grep 替代，报告中单列。
- R6-02：旧 hiedu 网关/Ingress 文档不纳入本次改名。

## 执行与回归记录（2026-12-05）

- 修复：D-01~D-05 全部落地（新增 profile/role-detail 页面与路由、侧栏 i18n、部署 env 改名）。
- 回归：
  - `npm run type-check` 通过（color tokens / providers / tsc）
  - `npm run build` 通过（1m24s）
  - `npx jest` 93 套件 / 991 用例通过
  - `git grep "HIEDU_\\|INTELLECT_AUTH_ENABLED" -- deploy/k8s` 无输出
- 报告：`reports/REPORT-portal-p1-2026-12-05.md`
