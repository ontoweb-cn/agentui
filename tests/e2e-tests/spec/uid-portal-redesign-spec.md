# Spec：UID 门户工作台 TAB 化与菜单收敛（提请批准）

- 日期：2026-12-10
- 状态：**待用户批准**（九步交付批准门）
- 方案：[docs/uid-portal-workspace-redesign.md](../../../docs/uid-portal-workspace-redesign.md)
- 调研：[outline/uid-portal-redesign-research.md](../outline/uid-portal-redesign-research.md)
- 手册：[docs/uid-portal-manual.md](../../../docs/uid-portal-manual.md)
- 用例：[outline/uid-portal-redesign.md](../outline/uid-portal-redesign.md)（TC-UP-1~4）

---

## 1. 实施范围（纯前端）

| 项 | 内容 |
|---|---|
| R1 | 我的工作台降为无门槛（删 project:read:member 依赖）；UidScope 新增 `me.bound=false`「未开通」友好态；菜单权限过滤机制保持 |
| R2 | NAV_ITEMS：my-workspace 移至第 2 位；我的工作台重写为 TAB 容器（概览/我的项目/我的成员/我的邀请/个人资料，`?tab=` 深链），概览计数卡点击切 TAB |
| R3 | 左侧菜单移除 我的成员/我的邀请/个人资料 三项；三个页面转 TAB 组件；原路由薄重定向 → `/uid/my?tab=x` |
| R4 | projects TAB 内联项目列表（meMemberships 过滤 kind=project，role_code 徽章区分我管理/已加入；详情跳 /dev/projects/:id） |

## 2. 决策点采纳（按方案 §8 建议值，未另行拍板即按此实施）

D1 工作台第 1/我的工作台第 2；D2 个人资料 TAB 不加改密；D3 role_code 徽章（契约已核实有字段）；D4 未开通态默认文案；D5 管理菜单不加分组。

## 3. 文件改动清单

- `src/pages/portal/index.tsx`：NAV_ITEMS 排序与删减
- `src/pages/portal/my-workspace.tsx`：重写为 TAB 容器
- `src/pages/portal/my-workspace/`（新增目录）：overview/projects/members/invitations/profile 五个 TAB 组件
- `my-memberships.tsx` / `my-invitations.tsx` / `profile.tsx`：转薄重定向
- `src/pages/portal/components/uid-scope.tsx`：bound=false 友好态
- `src/routes.tsx`：三条路由重定向
- `src/locales/zh.ts` / `en.ts`：portal 词条收敛 + 未开通文案
- 测试：portal 组件测试（TAB 状态机/菜单过滤/bound 态）+ 既有 uid-scope 测试回归

## 4. 验收口径

| 全测 | 受限（R6） | 不测 |
|---|---|---|
| TC-UP-1~4（生产 /uid 真会话，只读）；组件 jest（TAB 状态机/bound 态/401 回归）；BFF 不涉及（纯前端）；前端全量 jest 回归 | 普通用户视角（无第二账号）→ visibleNav 单测推演；邀请接受/拒绝写操作不执行；本地门户（四要素缺失）受限 | uid 后端角色基线核实（域外，列遗留） |

## 5. 报告与归档路径

- 截图：`tests/e2e-tests/results/uid-portal-redesign/2026-12-10/`
- 报告：`tests/e2e-tests/reports/REPORT-uid-portal-redesign-2026-12-10.md`

## 6. 风险与回退

- 纯前端重组：git revert 单提交即回滚；无接口/数据变更；
- 主要风险：TAB 化遗漏原页面边缘交互（接受/拒绝邀请按钮逻辑）——迁移时保持逻辑零改动，仅去外壳；
- 旧路径重定向保证书签/收藏无损。
