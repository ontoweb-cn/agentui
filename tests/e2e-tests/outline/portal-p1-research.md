# 门户 P1 调研笔记（portal-p1）

- 日期：2026-12-05
- 范围：agentui 门户（intellect-uid 内置）剩余 P1 —— Profile、RoleDetail、en 词条、部署 env 清理
- 环境基线：本地未启动 agentui dev server / BFF / uid API（3000、5173、8000、8080 均未监听），E2E UI 执行受限，按 R6 记录

## 1. 前端组件树

| 目标 | 现状 | 证据 |
|---|---|---|
| Profile | **缺失**：门户无个人资料页、无侧栏入口；uid 独立前端有 131 行 `Profile.tsx`（账号信息/数据范围/权限点/退出登录） | `/Users/simon/workspace/intellect-uid/web/src/pages/Profile.tsx:1-131` |
| RoleDetail | **缺失深链**：门户 `roles.tsx` 已内置 `RoleEditor`（含权限网格、分配记录分页/撤销、停用启用、ETag），但仅支持列表内联打开，无 `/portal/roles/:code` 路由 | `src/pages/portal/roles.tsx:342,375-390,847-880`；uid `web/src/pages/RoleDetail.tsx:1-668` |
| 一级菜单 | 已注册「门户」，`feature: intellect-uid`，`labelKey: header.portal` | `src/features/uid/manifest.ts` |
| 二级侧栏 | 13 项，label 为**硬编码中文**，无 i18n | `src/pages/portal/index.tsx:34-70` |
| 登出 | agentui 统一登出 hook `useLogout()`（BFF `/auth/logout` + IdP 清理）；uid 页面用独立 `logoutURL()` | `src/hooks/use-login-request.ts:201-225`；`src/pages/user-setting/sidebar/index.tsx:84` |
| i18n | `header.portal` 已加 zh/en；其余语言未加（回退 en）；侧栏未接入 `useTranslation` | `src/locales/zh.ts:125-137`、`src/locales/en.ts` |
| 角色页能力 | 与 uid RoleDetail 基本对齐（api.role / rolePermissions / appPermissions / upsertRole / roleAssignmentsByRole / revokeRoleAssignment） | `src/pages/portal/roles.tsx` |

## 2. 后端接口（复用，无新增）

- `GET /api/me`（Profile）、`GET /api/roles/:code`、`GET /api/roles/:code/permissions`、`GET /api/apps`、`GET /api/apps/:code/permissions`、`PUT /api/roles/:code`、`GET /api/roles/:code/assignments`、`DELETE /api/roles/:code/assignments/:id`
- 均经 `/api/bff/uid/*` → `X-UID-Assertion`，无契约变更

## 3. 部署配置

| 文件 | 残留 | 影响 |
|---|---|---|
| `deploy/k8s/agentui.yaml:90-108` | `INTELLECT_AUTH_ENABLED`、`HIEDU_AUTH_MODE`、`HIEDU_BASE_URL`、`HIEDU_ORG_CODE`、`HIEDU_BFF_ASSERT_*` | 新 BFF 仅识别 `INTELLECT_UID_*` / `UID_*`，按现清单部署会导致能力恒为 false |
| `deploy/k8s/README.md:40-47,97-98` | 同上，且 secret 名 `agentui-hiedu-assertion` | 运维按文档配置会失败 |
| `deploy/gateway/*`、`deploy/ai-wust-gateway-cutover.md` | `hiedu-portal`、`hiedu-oauth2-proxy`（旧独立门户基础设施） | 属旧门户退役范围，**不在本次 P1**（R6 注记） |

## 4. 行为差异清单（手册↔代码双向检视）

| # | 差异 | 处理 |
|---|---|---|
| D-01 | 无个人资料页/入口 | 新增 `pages/portal/profile.tsx` + `/portal/profile` + 侧栏入口 |
| D-02 | 无角色详情深链 | 新增 `/portal/roles/:code` 包装页复用 `RoleEditor`；列表增加「详情」入口 |
| D-03 | 侧栏 13 项硬编码中文、en 无词条 | `portal.nav.*` i18n（zh/en），侧栏改用 `t()` |
| D-04 | 部署清单/文档仍用 `INTELLECT_AUTH_*`、`HIEDU_*` | 改为 `INTELLECT_UID_ENABLED`、`UID_*`，secret 名同步 |
| D-05 | Profile 若照搬 uid 将使用独立门户 `logoutURL()` | 改用宿主 `useLogout()`，避免双登录态 |
| D-06 | uid `RoleDetail.tsx` 668 行与门户 `RoleEditor` 能力重叠 | 复用现有 `RoleEditor` + 路由包装，不复制第二套实现（设计取舍） |

## 5. 受限注记

- R6-01：本次执行无运行中的 agentui/BFF/uid 环境，UI 用例（步骤 5）无法按 R1 真实操作取证；以静态核对 + 类型检查 + 构建 + 单测替代，报告中单列。
- R6-02：旧 `hiedu-portal` 网关/Ingress 文档属退役资产，不做改名，避免误导运维修改历史回滚脚本。
