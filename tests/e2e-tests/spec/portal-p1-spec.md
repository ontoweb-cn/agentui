# 门户 P1 修复 Spec（portal-p1）——待批准

- 日期：2026-12-05
- 输入：`outline/portal-p1-research.md`、`outline/portal-p1.md`、`cases/portal-p1/*`
- 执行结论：6 条缺陷（D-01~D-06），其中 D-06 为设计取舍；UI 用例因无运行环境全部受限（R6-01）

## 1. 缺陷与修复方案

| 编号 | 缺陷 | 修复方案 | 取舍说明 |
|---|---|---|---|
| D-01 | 无个人资料页/入口 | 新增 `src/pages/portal/profile.tsx`（基于 uid Profile 改写为 Tailwind/门户组件），新增 `Routes.PortalProfile='/portal/profile'`、路由与侧栏入口（所有门户用户可见） | 登出不使用 uid 的 `logoutURL()`，改用宿主 `useLogout()`（同时解决 D-05） |
| D-02 | 无角色详情深链 | 新增 `src/pages/portal/role-detail.tsx`：`useParams` 取 `code`，复用现有 `RoleEditor`（`onClose` 返回列表、`onSaved` 失效缓存、`onCreated` 跳详情）；`roles.tsx` 行内增加「详情」入口；新增 `Routes.PortalRoleDetail='/portal/roles/:code'` | 不移植 uid 668 行 `RoleDetail.tsx`（D-06）：门户 `RoleEditor` 已覆盖权限网格/分配/停用/ETag，避免双实现 |
| D-03 | 侧栏中文硬编码 | 侧栏 `NAV_ITEMS` 改 `labelKey`，接入 `useTranslation`；新增 `portal.nav.*` zh/en 词条（13 项 + 个人资料） | 已迁移业务页正文仍中文（阶段一，R6-03 注记）；其他语言回退 en |
| D-04 | 部署 env 漂移 | `deploy/k8s/agentui.yaml`：`INTELLECT_AUTH_ENABLED`→`INTELLECT_UID_ENABLED`，`HIEDU_*`→`UID_*`，Secret `agentui-hiedu-assertion`→`agentui-uid-assertion`；`deploy/k8s/README.md` 同步变量表/开启步骤 | `UID_BASE_URL` 默认值按集群服务名待运维确认，暂用 `http://intellect-uid:8099` 并在 README 标注需核对 |
| D-05 | Profile 登出双态 | 使用 `useLogout()`（BFF `/auth/logout` + IdP 清理） | 同 D-01 |
| D-06 | RoleDetail 重复实现 | 采用复用方案 | 不新增第二套角色编辑逻辑 |

## 2. 变更范围（文件级）

新增：
- `src/pages/portal/profile.tsx`
- `src/pages/portal/role-detail.tsx`

修改：
- `src/constants/routes.ts`（`PortalProfile`、`PortalRoleDetail`）
- `src/routes.tsx`（两条子路由）
- `src/pages/portal/index.tsx`（侧栏 i18n + 个人资料入口）
- `src/pages/portal/roles.tsx`（行内「详情」入口）
- `src/locales/zh.ts`、`src/locales/en.ts`（`portal.nav.*`、页头词条）
- `deploy/k8s/agentui.yaml`、`deploy/k8s/README.md`

不修改：BFF/后端、旧 hiedu 网关文档、业务页正文 i18n。

## 3. 验收标准

1. `npm run type-check`、`npm run build` 通过；`jest` 导航相关用例通过（无运行环境，无法产出 UI 截图，R6-01）。
2. `/portal/profile`、`/portal/roles/:code` 路由存在且受 `intellect-uid` 能力与登录态门控。
3. 侧栏 13+1 项全部走 i18n，zh/en 无 key 裸露；其他语言回退 en。
4. `git grep "HIEDU_\\|INTELLECT_AUTH_ENABLED" deploy/k8s` 无输出；文档变量表与 `bff/.env.example` 一致。
5. 角色详情复用 `RoleEditor`，无重复实现；不改变现有接口契约。

## 4. 风险与取舍

- 无运行环境，UI 行为仅能静态验证；报告将 R6-01 列为受限注记，不做“通过”声明。
- `UID_BASE_URL` 集群服务名需运维确认；文档中以占位值 + 待核对提示处理。
- en 词条仅覆盖菜单与新页面页头；业务页正文翻译列为后续项。

## 5. 交付与归档

- 修复后执行步骤 7-9：类型检查/构建/单测 → 回归静态用例 → 报告
- 报告：`tests/e2e-tests/reports/REPORT-portal-p1-2026-12-05.md`
- 截图目录：`tests/e2e-tests/results/portal-p1/`（本次受限，无截图）

**请批准后开始实施（步骤 6）。**
