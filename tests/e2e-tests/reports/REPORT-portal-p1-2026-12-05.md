# 门户 P1 交付报告（portal-p1）

- 日期：2026-12-05
- 模块：agentui 门户（intellect-uid 内置）P1 剩余项
- 范围：个人资料、角色详情深链、侧栏 zh/en 词条、部署 env 清理

## 1. 结论摘要

| 缺陷 | 修复 | 验收证据 |
|---|---|---|
| D-01 无个人资料页/入口 | 新增 `pages/portal/profile.tsx`、`/portal/profile`、侧栏「个人资料」 | 路由与菜单代码核对；type-check/build 通过 |
| D-02 无角色详情深链 | 新增 `/portal/roles/:code` 复用 `RoleEditor`；列表增加「详情」 | 路由代码核对；type-check/build 通过 |
| D-03 侧栏硬编码中文 | 13+1 项改 `portal.nav.*`，zh/en 词条；`useTranslation` 接入 | 词条与渲染代码核对 |
| D-04 部署 env 漂移 | `deploy/k8s/agentui.yaml`、`README.md` 改为 `INTELLECT_UID_*`/`UID_*`，Secret 改名 | `git grep HIEDU_/INTELLECT_AUTH_ENABLED deploy/k8s` 无输出 |
| D-05 Profile 登出双态 | 改用宿主 `useLogout()` | 代码核对 |
| D-06 角色详情重复实现 | 复用 `RoleEditor`，不移植 uid 668 行 | 代码规模与引用核对 |

## 2. 用例执行结果

| 用例 | 结果 | 说明 |
|---|---|---|
| TC-P1-01-01 个人资料入口与展示 | 静态通过 / UI 受限 | 路由、侧栏、字段渲染代码齐全；无运行环境（R6-01） |
| TC-P1-01-02 退出登录 | UI 受限 | 使用 `useLogout`（BFF `/auth/logout` + IdP 清理） |
| TC-P1-02-01 角色详情深链与保存 | 静态通过 / UI 受限 | `/portal/roles/:code`、列表「详情」、ETag 逻辑复用 |
| TC-P1-02-02 分配记录 | UI 受限 | 复用 `RoleEditor` 既有分页/撤销能力 |
| TC-P1-03-01 侧栏中英切换 | 静态通过 / UI 受限 | 词条与渲染点核对；其他语言回退 en |
| TC-P1-03-02 部署 env 与门控 | 静态通过 | 清单/文档无旧变量；BFF 单测覆盖门控 |

## 3. 交付物

- 代码：`src/pages/portal/profile.tsx`、`src/pages/portal/role-detail.tsx`、`src/pages/portal/roles.tsx`、`src/pages/portal/index.tsx`、`src/constants/routes.ts`、`src/routes.tsx`、`src/locales/{zh,en}.ts`
- 部署：`deploy/k8s/agentui.yaml`、`deploy/k8s/README.md`
- 文档：`docs/portal-p1-manual.md`、`tests/e2e-tests/outline/portal-p1*.md`、`cases/portal-p1/*`、`spec/portal-p1-spec.md`

## 4. 受限注记

- R6-01：本地无运行中的 agentui/BFF/uid 服务（3000/5173/8000/8080 未监听），全部 UI 用例未做真实操作与截图，仅以静态核对 + 类型检查 + 构建 + 单测替代。
- R6-02：`deploy/gateway/*`、`deploy/ai-wust-gateway-cutover.md` 中 `hiedu-portal` 属旧独立门户退役资产，未改名。
- R6-03：已迁移业务页正文仍为中文（本次 en 仅覆盖菜单与新页页头）。

## 5. 遗留建议

1. 运维确认 `UID_BASE_URL` 实际 Service 名（清单示例 `http://intellect-uid:8099`）。
2. 后续迭代补齐门户业务页正文 en 词条。
3. 旧 hiedu 网关/Ingress 资产随旧门户下线一并清理。

## 6. 验证命令与结果

- `npm run type-check`：通过（color tokens / providers / tsc）
- `npm run build`：通过（1m24s，仅既有 chunk 体积告警）
- `npx jest`：93 套件 / 991 用例全部通过
- `git grep "HIEDU_\\|INTELLECT_AUTH_ENABLED" -- deploy/k8s`：无输出

## 7. 九步闭环声明

步骤 1–4 已产出调研/手册/大纲/用例；步骤 5 因无运行环境受限（R6-01）并以静态执行替代；步骤 6 修复落地；步骤 7 构建与代码核对通过（无部署环境，未部署）；步骤 8 以全量单测 + 静态用例回归；步骤 9 报告与归档完成。

## 8. 评审修复（2026-12-05）

针对质量与安全评审的 8 项问题已完成修复：

| # | 修复 | 证据 |
|---|---|---|
| 1 | 上游 fetch 增加 `AbortSignal.timeout`（`UID_TIMEOUT_MS`，默认 15000），超时返回 504 | `uid.ts`；`UID_TIMEOUT_MS` 解析与单测 |
| 2 | 会话缺失/失效改返回 401（前端可触发重新登录），身份缺失/租户不允许保持 403 | `uid.ts` reject 改造；路由单测 |
| 3 | 请求体增加流式字节计数（`limitBodyStream`），chunked/无长度超限返回 413 | `uid.ts`；流超限单测 |
| 4 | 断言 org 支持租户映射（`UID_TENANT_ORG_MAP`），未映射的非默认租户 403 `tenant_not_allowed` | `uid-assertion.ts`、`uid.ts`；映射/拒绝单测 |
| 5 | 角色详情深链复用 `role:admin` + 校级范围门控 | `role-detail.tsx` |
| 6 | 上游 fetch `redirect:'manual'`，3xx 统一 502 `UID_UPSTREAM_REDIRECT` | `uid.ts`；重定向单测 |
| 7 | `downloadFile` 复用 `fetchWithTimeout` | `client.ts` |
| 8 | 部署清单/README 增加超时、租户映射与 https/NetworkPolicy 约束说明 | `agentui.yaml`、`README.md`、`.env.example` |

回归：BFF `tsc --noEmit` 通过、`vitest` 88 文件 / 1579 用例通过；前端 `type-check` + `build` 通过，导航相关 jest 4 套件 / 33 用例通过。
