# 调研笔记：UID 门户工作台 TAB 化与菜单收敛

- 日期：2026-12-10
- 模块：`uid-portal-redesign`（/uid 门户前端重组，纯前端）
- 方案：[docs/uid-portal-workspace-redesign.md](../../../docs/uid-portal-workspace-redesign.md)（含 D1-D5 待确认项）

## 1. 架构与文件级改动定位

| 文件 | 现状 | 改动 |
|---|---|---|
| `src/pages/portal/index.tsx`（192 行） | `NAV_ITEMS` 16 项 + `visibleNav(me)` 过滤 + HubLayout | my-workspace 移至第 2 位并删 permission；删 myMemberships/myInvitations/profile 三项 |
| `src/pages/portal/my-workspace.tsx`（121 行） | 问候 + 3 计数卡（跳路由）+ 快捷入口 4 按钮 | 重写为 TAB 容器（`useSearchParams` ?tab=） |
| `my-memberships.tsx`（103 行）/`my-invitations.tsx`（103 行）/`profile.tsx`（160 行） | 独立页面 | 逻辑迁入 TAB 组件；原路径薄重定向 → `/uid/my?tab=x` |
| `src/pages/portal/components/uid-scope.tsx` | 401→会话失效；其他错误→ErrorState | 新增 `me.bound === false` → 「未开通」友好态 |
| `src/routes.tsx:186-260` | Portal 子路由（含 projects 302 → dev 先例） | 三条 my*/profile 路由改薄重定向 |
| `src/services/uid/shared/contract.ts` | 只读契约 | **不动**（Me.bound ✓、MeMembership.role_code ✓） |
| locales（portal.* 在 src/locales/zh.ts/en.ts） | portal.nav.* 词条 | 删 3 项 + 新增 TAB 标题/未开通文案 |

## 2. 契约事实（决定设计可行性）

- `Me.bound: boolean`（contract.ts:37）——未开通态判定字段，无需靠 403/404 推断；
- `MeMembership = {kind:'unit'|'project', id, scope_id, name?, role_code?, status}`（contract.ts:50-56）——**role_code 在**，D3「我管理/已加入」零新增接口；
- `MeSummary = {units, projects, invitations}`（contract.ts:43-47）——概览计数卡数据不变；
- `MeInvitation`：含 status/expires_at，不含 token（接受走独立接口，沿用原页逻辑）。

## 3. 权限模型事实

- `hasPermission(me.permissions, code)`（services/uid/format.ts）+ `me.scopes.some(s=>s.all)`（orgScope）；
- 后端 `/api/role-permissions` 为运行时事实源；前端 PERM 常量仅标签/分组；
- **后端基线要求**（uid 域待核实，不改本仓）：正式用户默认角色须含 `project:read:member`，否则我的工作台 TAB 数据 403。

## 4. 运行库与验证

- 本地 dev：9391/9390（tsx watch + vite）；门户需 `features['intellect-uid']`（本地 .env **UID 四要素未配** → 入口隐藏）；
- **验证环境抉择**：本地无法渲染门户（四要素缺失）→ E2E 主体在生产 `ai.wust.edu.cn/uid`（用户已登录会话可用）+ 组件级 jest 承载；
- 现有测试：`portal/__tests__/uid-scope.test.tsx` 仅 1 个文件——TAB 容器需补组件测试。

## 5. 约束适用

- R1：业务操作走真实 UI（生产门户）；诊断性只读 GET 允许；
- R3/R5：不制造 uid 数据（邀请接受/拒绝属用户真实数据——**只读验证**，写操作不执行）；
- R6 预告：本地四要素缺失 → 本地 E2E 受限降级；生产 TAB 数据依赖用户真实身份（simon 的真实项目/邀请）→ 只读断言。
