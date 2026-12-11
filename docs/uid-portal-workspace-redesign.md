# UID 门户 UI 调整设计方案——工作台 TAB 化与左侧菜单收敛

- 日期：2026-12-10
- 状态：**草案，供确认**（文末 §8 为拍板项）
- 代码基线：`simon` @ `d98fb24` 之后（含配置中心 P1 与 v0.8.0 合流）
- 涉及模块：`src/pages/portal/*`（门户 /uid）、`src/features/uid/manifest.ts`

---

## 1. 需求解读

| # | 需求原文 | 设计目标 |
|---|---|---|
| R1 | UID 每一个正式用户都可以访问，但能看左边哪些菜单的内容根据其角色和访问权限而定 | 门户入口对全部正式用户开放（零权限点门槛）；左侧菜单项按 `/api/me` 的 permissions + orgScope 过滤（机制已有，补全边界态与基线权限要求） |
| R2 | 我的工作台放在第二个菜单位置；「快捷入口」不再跳转相应页面，而是直接在下面显示页面内容（类似 TAB 页） | 菜单排序调整 + 我的工作台页改为 TAB 容器，入口按钮变内联内容 |
| R3 | UID 左侧菜单栏不需要单独有 个人资料、我的成员、我的邀请 等二级菜单 | 从左侧菜单移除这三项；内容并入「我的工作台」TAB |
| R4 | 我的项目也不跳转到 开发→项目管理，而是在下面显示已经加入或管理的项目列表 | 工作台内联项目列表（已加入/我管理），不再跳 `/dev/projects` |

## 2. 现状盘点（代码事实）

### 2.1 架构与门控链

```
顶栏「门户」入口（/uid）
  └─ 门控①部署级：features['intellect-uid']（UID_AUTH_MODE 等四要素，fail-closed，
      uid/manifest.ts nav 声明）——与用户角色无关，全实例开关
  └─ PortalLayout → UidScope：GET /api/me（person + permissions + scopes）
       ├─ 401 → 「会话失效」态（UNAUTHORIZED_EVENT，不重查防循环）
       ├─ 非 401 错误 → ErrorState
       └─ 成功 → HubLayout 左菜单 = visibleNav(me)（16 项按 permission/orgScope 过滤）
```

- 权限点常量：`src/services/uid/shared/permissions.ts`（PERM，与 uid/domain/access.go 镜像；运行时事实源=后端 `/api/role-permissions`）。
- `hasPermission(me.permissions, code)` + `me.scopes.some(s => s.all)`（orgScope）过滤（`portal/index.tsx:146-159`）。
- **门户布局本身不要求任何权限点**——R1 的「正式用户可访问」在布局层已满足；缺的是「未绑定/非正式用户」的友好态（现状 ErrorState 裸错误）。

### 2.2 左侧菜单现状（16 项）

| 顺序 | 菜单 | 权限点 | 说明 |
|---|---|---|---|
| 1 | 工作台 dashboard | 无 | 管理聚合视图 |
| 2 | 组织 units | unit:read | |
| 3 | 角色 roles | role:admin + orgScope | |
| 4 | 应用 apps | role:admin + orgScope | |
| 5 | 人员 persons | person:read | |
| 6 | **我的** my-workspace | project:read:member | 我的工作台（本需求主角） |
| 7 | **我的成员** my-memberships | project:read:member | 部门/团队/项目成员关系表（meMemberships） |
| 8 | **我的邀请** my-invitations | project:read:member | 待处理邀请（meInvitations） |
| 9-15 | 班级/字典/同步/对账/审计/导入/SMTP | 各自权限点 | 管理类 |
| 16 | **个人资料** profile | 无 | |

### 2.3 我的工作台页现状（my-workspace.tsx）

- 问候语 + 3 张计数卡（`api.meSummary()`：我的项目/我的部门/待处理邀请）——**三张卡全部跳转**（→ /dev/projects、我的成员、我的邀请）；
- 「快捷入口」Panel：4 个跳转按钮（我的项目→开发专区、我的成员、我的邀请、个人资料）。
- 数据源：`api.meSummary()` / `api.meMemberships()`（成员关系含类型 unit/team/**project**，即已含"已加入的项目"与关系角色）/ `api.meInvitations()`。

## 3. 目标信息架构

### 3.1 左侧菜单（before → after）

**管理员视角（有 orgScope + 各权限点）——16 项收敛为 13 项：**

```
1. 工作台            （dashboard，无门槛）
2. 我的工作台        （my-workspace，project:read:member）★ 移到第 2 位
3. 组织   4. 角色   5. 应用   6. 人员   7. 班级   8. 字典
9. 同步  10. 对账  11. 审计  12. 导入  13. SMTP 设置
（移除：我的成员 ✂、我的邀请 ✂、个人资料 ✂ —— 内容并入我的工作台 TAB）
```

**普通正式用户视角（仅基线权限 project:read:member）：**

```
1. 工作台
2. 我的工作台
```

### 3.2 我的工作台页 = TAB 容器（5 个 TAB）

```
┌──────────────────────────────────────────────────────┐
│ 你好，{name}                          [刷新]           │
├──────────────────────────────────────────────────────┤
│ [概览] [我的项目] [我的成员] [我的邀请] [个人资料]        │  ← TAB 条（URL ?tab= 同步）
├──────────────────────────────────────────────────────┤
│ 概览：三张计数卡（数字不变，点击改为切换到对应 TAB）        │
│ 我的项目：已加入/我管理的项目内联列表（R4）                │
│ 我的成员：部门/团队任职关系表（原我的成员页内容）           │
│ 我的邀请：待处理邀请列表+接受/拒绝（原我的邀请页内容）       │
│ 个人资料：个人资料表单（原 profile 页内容）                │
└──────────────────────────────────────────────────────┘
```

- 默认 TAB=概览；TAB 切换同步 `?tab=projects|members|invitations|profile`（支持深链/刷新保持）。

## 4. 设计明细

### 4.1 R1 访问与菜单权限门控

| 层 | 现状 | 调整 |
|---|---|---|
| 入口可见性（顶栏门户菜单） | 部署级 `features['intellect-uid']` | **保持不变**（UID 四要素是服务端前提，属部署裁决；用户级差异体现在进入后的菜单过滤） |
| 门户布局 | 无权限点要求 | **保持不变**（正式用户零门槛进入） |
| 二级菜单过滤 | visibleNav 按 permission/orgScope | **保持不变**（R1 的核心机制已在位） |
| 「我的工作台」门槛 | `project:read:member` | **降为无门槛**：`/api/me` 拉到 person 即渲染（工作台是纯个人自助视图，不该依赖项目权限点）；普通正式用户必然可见第 1、2 项 |
| **新增：未绑定/非正式用户态** | UidScope 非 401 错误 → 裸 ErrorState | 新增「未开通」友好态：契约已有 `Me.bound` 字段（contract.ts:37）——`bound=false` 时展示「你的账号尚未开通门户身份，请联系管理员」+ 返回首页按钮；401 仍走会话失效态 |

**后端基线核实结论（2026-12-10，intellect-uid @ origin/main v0.6.10）**：
- `/api/me/summary|memberships|invitations` 三条路由均 `requireAuthenticated`（零权限点）→ 工作台五 TAB 对**无任何角色**的正式用户完全可用，基线要求解除；
- `project:read:member` 已在 uid 后端原生定义（access.go:21-22「普通用户基线权限」），且 `/api/projects/{id}` 详情的 requireAny 已收录——普通用户**分配了含该权限点的角色**即可查看详情；
- uid 域**无默认角色自动授予机制**（建档/绑定不调 AssignRole，迁移无种子）——新用户 permissions=[]，此时项目 TAB 正常但「查看详情」链接已被前端按权限隐藏（避免 403）；需要详情能力的用户由管理员显式分配含 `project:read:member` 的角色。

### 4.2 R2+R3 菜单收敛与排序

`NAV_ITEMS`（portal/index.tsx）调整：

1. `my-workspace` 移到数组第 2 位，`permission` 字段删除（无门槛）；
2. 删除 `myMemberships` / `myInvitations` / `profile` 三个 NAV_ITEM；
3. 其余管理菜单顺序不变（工作台、我的工作台之后按现有顺序排列）。

### 4.3 我的工作台 TAB 化

**组件结构**（文件级）：

```
my-workspace.tsx            → TAB 容器（问候头 + TAB 条 + 内容分发；?tab= 状态）
my-workspace/
  overview-tab.tsx          → 概览（原计数卡；点击卡片=切 TAB 而非跳路由）
  projects-tab.tsx          → 我的项目内联列表（R4，见 4.4）
  members-tab.tsx           → 原 my-memberships.tsx 内容（部门/团队任职表；项目行移除→归 projects-tab）
  invitations-tab.tsx       → 原 my-invitations.tsx 内容
  profile-tab.tsx           → 原 profile.tsx 内容
```

- 原 3 个页面文件**转为 TAB 内容组件**（逻辑零改动，仅去掉 PageHeader 外壳——标题由容器统一承载）；
- TAB 状态用 `useSearchParams`（`?tab=`），默认 `overview`；非法值回落 overview；
- 深链兼容见 §6。

### 4.4 R4 我的项目内联列表

`projects-tab.tsx` 数据源与形态：

- **数据**：复用 `api.meMemberships()`，过滤 `type === 'project'` 的成员关系——每行含项目标识 + 成员关系角色（owner=我管理 / member=已加入，字段以 meMemberships 返回契约为准）；
- **形态**：两段式或带角色徽章的单表（`我管理` / `已加入` 徽章 + 项目名 + 简述）；行尾「查看详情」仍跳 `/dev/projects/:id`（项目管理本体留在开发专区，本需求只要求列表内联，不迁移管理功能）；
- **空态**：无项目时展示「尚未加入任何项目」+ 指引文案（邀请 TAB 有待处理邀请时提示去处理）；
- 概览 TAB 的「我的项目」计数卡点击 → 切到本 TAB。

### 4.5 概览 TAB 交互变化

三张计数卡（我的项目/我的部门/待处理邀请）：保留数字卡片形态，点击行为从「跳路由」改为「切 TAB」（projects/members/invitations）——满足「不再跳转相应的页面，直接在下面显示内容」。

## 5. 改动文件清单（预计）

| 文件 | 改动 |
|---|---|
| `src/pages/portal/index.tsx` | NAV_ITEMS 排序/删除 3 项/工作台降门槛 |
| `src/pages/portal/my-workspace.tsx` | 重写为 TAB 容器（?tab= 状态机） |
| `src/pages/portal/my-workspace/*.tsx`（新增 5 个） | overview/projects/members/invitations/profile TAB 组件 |
| `src/pages/portal/my-memberships.tsx`、`my-invitations.tsx`、`profile.tsx` | 改为薄重定向组件（→ /uid/my?tab=x）保书签 |
| `src/routes.tsx` | PortalMyMemberships/MyInvitations/Profile 三条路由指向重定向组件（或直接 loader redirect，二选一） |
| `src/pages/portal/components/uid-scope.tsx` | 新增「未开通」友好态（403/404 分支） |
| `src/locales/zh.ts` / `en.ts` | portal.nav 词条收敛 + TAB 标题 + 未开通文案 |
| 测试 | portal `__tests__` 更新（菜单过滤/TAB 切换/深链） |

不动：HubLayout、uid 后端接口、权限点体系、开发专区项目管理。

## 6. 兼容性

| 场景 | 处理 |
|---|---|
| 旧书签 `/uid/my/memberships` 等 | 路由层客户端重定向（`<Navigate replace>`，非 HTTP 302）→ `/uid/my?tab=memberships`；旧 query 参数不保留（评审 CR-11） |
| `/uid/my`（原我的工作台） | 路径不变，页面内默认概览 TAB |
| 「我的项目」跳开发专区 | 列表内联后，详情行仍可跳 `/dev/projects/:id`（管理功能不迁移） |
| 回滚 | git revert 单提交即可；TAB 化为纯前端重组，无接口/数据变更 |

## 7. 测试要点（实施时）

1. 管理员：13 项菜单按权限出现，我的工作台第 2 位；
2. 普通正式用户（仅基线权限）：只见 工作台+我的工作台；五 TAB 数据正常；
3. 未绑定用户：友好「未开通」态而非裸错误；
4. TAB 深链：`?tab=profile` 刷新保持；三个旧路径 302 正确带 tab；
5. 我的项目列表：owner/member 徽章正确；空态指引；详情跳转可达；
6. 既有权限回归：orgScope 门控（角色/应用/SMTP）不因排序调整受影响。

## 8. 待确认项（拍板后进入实施）

| # | 问题 | 建议 |
|---|---|---|
| D1 | 第 1 位菜单保持「工作台」（管理聚合视图）？还是把「我的工作台」放第 1、原工作台后移？ | 按需求原文：工作台第 1、我的工作台第 2 |
| D2 | 个人资料 TAB 化后，是否同时在该 TAB 提供「修改密码」入口（现网密码重置走管理员）？ | 本期不加，保持原 profile 内容 |
| D3 | 「我管理的项目」判定口径：meMemberships 关系角色=owner？还是 `project:read:own` 权限下的独立查询？ | **已核实契约**：`MeMembership.role_code` 字段存在（contract.ts:54）——按 role_code 区分「我管理/已加入」，零新增接口 |
| D4 | 未开通态文案与跳转（返回首页 / 联系管理员提示语） | 按 §4.1 默认文案，可后调 |
| D5 | 管理类菜单（13 项中的 11 项）是否需要按角色分组显示分组标题（HubLayout 已支持 group）？ | **2026-12-11 已实施，形态升级为分组页**：不是加分组标题，而是把 10 个管理菜单收敛为 3 个分组子菜单（系统设置/机构与人员/运行维护），组内功能以 TAB 内联（`?tab=` 深链）；导入导出保持独立，单 TAB 分组仍显示 TAB 条。注册表 `src/pages/portal/nav-groups.ts` + 容器 `group-page.tsx`，旧路径 loader 302，权限语义零变化；详见用户手册 §4 与 `__tests__/portal-route-redirects.test.tsx` |
