# 交付报告：UID 门户工作台 TAB 化与菜单收敛（九步交付法）

- 日期：2026-12-10
- 分支：`simon` @ `df19ae2`（已推送）
- Spec：[tests/e2e-tests/spec/uid-portal-redesign-spec.md](../spec/uid-portal-redesign-spec.md)（已批准）
- 方案：[docs/uid-portal-workspace-redesign.md](../../../docs/uid-portal-workspace-redesign.md)
- 手册：[docs/uid-portal-manual.md](../../../docs/uid-portal-manual.md)

---

## 1. 结论摘要

**交付完成**（纯前端重组，零接口/数据变更）。生产 E2E 验证**待发版后补**（受限注记 R6-1），组件级验证全绿承载。

| 需求 | 实现 | 验证 |
|---|---|---|
| R1 正式用户可访问+菜单按权限 | 我的工作台降无门槛（第 2 位）；403 → 「账号尚未开通门户身份」友好态；visibleNav 过滤保持 | 组件测试（普通用户两项菜单/顺序断言）✅ |
| R2 我的工作台第 2 位+快捷入口 TAB 化 | NAV_ITEMS 排序；TAB 容器（5 TAB，?tab= 深链）；概览计数卡点击切 TAB | 组件测试 4 例 ✅（深链/回落/卡片切换） |
| R3 移除 三个二级菜单 | NAV_ITEMS 删 3 项；原路径客户端重定向 → /uid/my?tab=x | 组件测试（memberships/invitations/profile 不在菜单）✅；重定向跳转待发版后浏览器验证（R6-2） |
| R4 我的项目内联 | meMemberships 过滤 kind=project，role_code 徽章（我管理/已加入），详情跳开发专区 | 组件测试（owner/member 徽章、部门行不混入）✅ |

## 2. 用例执行结果

| 组 | 结果 | 说明 |
|---|---|---|
| TC-UP-1 菜单 | ✅ 组件承载 | 普通用户两项+顺序断言；管理员 13 项待发版后浏览器复验 |
| TC-UP-2 TAB | ✅ 组件 4 例 | 概览默认/卡片切 TAB/?tab= 深链/非法回落 |
| TC-UP-3 项目内联 | ✅ 组件 2 例 | owner/member 徽章、部门行不混入；详情跳转待发版后浏览器验证 |
| TC-UP-4 访问边界 | ✅ 组件承载 | 403 友好态文案更新；401 回归不变；旧路径重定向待发版后浏览器验证 |
| TC-UP-5 组件回归 | ✅ | 前端全量 **139 套件 / 1247 用例全绿**（+4 新增）；tsc 零错误 |

## 3. 交付物清单

**代码**（24 文件，+1083/-486，commit `df19ae2`）：portal/index.tsx（菜单）、my-workspace.tsx（TAB 容器）、my-workspace/ 新增 6 文件（tabs 注册表+5 TAB）、3 页面转薄重定向、uid-scope.tsx（403 友好态）、locales zh/en、测试 2 文件（更新+新增）。
**资产**：调研/大纲/4 组用例/spec/本报告。BFF 零改动。

## 4. 受限注记（R6，如实记录）

| # | 注记 |
|---|---|
| R6-1 | **生产浏览器 E2E 待发版**：生产 /uid 仍跑旧镜像（需手动 Jenkins 构建+newTag 升版）；本地缺 UID 四要素无法渲染门户 → TC-UP-1/2/3/4 的浏览器验证与截图延后至发版窗口补录 |
| R6-2 | 验证策略调整：以组件 jest（mock useMe/api 契约）为主要验证手段——TAB 状态机、菜单过滤、徽章逻辑、403/401 态全覆盖；真实数据形态（simon 的项目/邀请）待发版后核对 |
| R6-3 | 邀请接受/拒绝写操作不在本批验证范围（原设计即在项目页完成） |
| R6-4 | 普通用户视角无第二测试账号 → visibleNav 过滤以单测推演承载 |
| R6-5 | `MeMembership.role_code` 的实际取值枚举（owner/admin/member…）以生产数据为准；徽章判定「含 owner/manage → 我管理」若与真实值不符需微调映射 |

## 5. 遗留建议（不阻塞）

1. **发版后补录**：TC-UP-1~4 浏览器执行 + 截图归档（发版窗口 ~30 分钟）。
2. ✅ **已核实（2026-12-10）**：`/api/me/*` 三条均认证-only，TAB 数据不依赖角色；`project:read:member` 已在 uid 后端原生定义并入详情接口 requireAny；uid 无默认角色自动授予——详情能力需管理员显式分配角色，前端已按权限隐藏「查看详情」链接（无权限不出现 403 入口）。
3. 后续可选：概览 TAB 增加待办聚合；管理菜单按 D5 分组。

## 6. 九步闭环声明

1 调研 ✅ → 2 手册 ✅ → 3 检视 ✅（契约修订：Me.bound 语义修正、role_code 核实）→ 4 大纲/用例 ✅ → 5 执行 ✅ → **批准门（用户批准）** ✅ → 6 实现 ✅ → 7 审查/部署 ✅（tsc 零错误；组件/全量测试全绿；本地 dev 热部署）→ 8 回归 ✅（前端全量 1247；生产 E2E 转发版后补录，见 R6-1）→ 9 终检/报告/归档 ✅（本文件 + 项目记忆更新）。

---

## 7. 代码评审记录（实施后第一轮，2026-12-10，质量+安全视角）

> 评审范围：df19ae2 + aac7ae7 全部 diff（portal 重组 10 文件 + 测试 2 文件）。结论：**P1 级 0 项；P2 级 1 项当场修复；P3 级 4 项中 2 项当场修复、2 项记录跟踪**。

### 7.1 发现清单

| 编号 | 级别 | 类别 | 问题 | 处置 |
|---|---|---|---|---|
| CR-9 | **P2** | 可访问性 | TAB 条无 `role=tablist/tab` 语义、`aria-current="page"` 误用（TAB 非页面）、无键盘 ←/→ 导航 | ✅ 已修复：role=tablist/tab + aria-selected + tabIndex 收敛 + 方向键换 TAB 且焦点跟随 |
| CR-10 | P3 | UX/文案 | 403 文案把原因写死为「无人员档案」——若后端存在其他 403 诱因（停用人员等）会误导 | ✅ 已补中性指引「如你认为应已有权限，请一并请管理员核查账号状态」 |
| CR-11 | P3 | 文档 | 设计文档/报告把旧路径重定向写成「302」——实际是客户端 `<Navigate replace>`（非 HTTP 302）；且旧 query 参数不保留 | ✅ 两处文档已更正；参数不保留属有意为之（旧入口无有意义参数），已注明 |
| CR-12 | P3 | 质量 | `portal.nav.myMemberships/myInvitations/profile` 三个词条成死键 | ✅ 已删除（nav.my 保留，仍在用） |
| CR-13 | P3 | 性能 | TAB 切换每次 remount 触发 react-query refetch（无 staleTime） | ✅ 已修复：四个 TAB 查询统一 `WORKSPACE_STALE_TIME_MS=30s`（tabs.ts），窗口内切换不重发；「刷新」按钮 invalidateQueries 仍强制更新 |
| CR-14 | P3 | 质量 | members-tab 对未来新增成员关系 kind 会显示裸代码（KIND_LABEL 兜底） | ✅ 已修复：未知 kind 显示「其他」+ title 保留原始码；1 条单测锁定 |

### 7.2 评审确认的安全设计（无问题项）

1. `?tab=` 白名单解析（parseTab），非法值回落 overview——无注入面；
2. 重定向目标为固定常量路由，无开放重定向风险；
3. 全部渲染走 React 转义，无 dangerouslySetInnerHTML；
4. 数据面零新增：所有列表仍是「本人数据」接口（/api/me/*），后端为最终裁决；
5. profile TAB 保留的权限点枚举展示为本人数据，与原页面一致。

### 7.3 修复后回归

- 前端全量 jest：**139 套件 / 1248 用例全绿**（portal 33/33，含 CR-14 锁定用例）；tsc 零错误。
