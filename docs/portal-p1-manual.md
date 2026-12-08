# 门户（P1）用户手册

- 版本：2026-12-05（portal-p1）
- 适用：已开启 `INTELLECT_UID_ENABLED`（能力键 `intellect-uid`）的 agentui 部署
- 术语：门户=agentui 一级菜单「门户」；`INTELLECT_UID_ENABLED` 为能力总闸环境变量；uid=intellect-uid 统一身份服务

## 1. 个人资料（Profile）

### 1.1 入口
门户侧栏底部/列表「个人资料」（路径 `/portal/profile`），任意已登录且有门户访问权的用户可见。

### 1.2 页面内容
| 区块 | 内容 | 说明 |
|---|---|---|
| 页头 | 手机号/姓名摘要、退出登录按钮 | 退出登录走 agentui 统一登出（同时清理 IdP 会话） |
| 账号信息 | 绑定状态、姓名、人员类型、人员编号、组织编码、工号、学号、PII 权限 | 未绑定统一身份时显示「未绑定统一身份」徽标 |
| IdP 控制台 | 「打开控制台」链接 | 仅当后端返回 `https://` 开头地址时渲染，新窗口打开 |
| 数据范围 | 全校 / 部门名称、路径、含下级部门/仅本部门 | 无范围时显示空态「无数据范围」 |
| 权限点 | 权限码列表与数量 | 无权限时显示空态「无权限点」 |

### 1.3 异常路径
- 会话过期（401）：跳转登录页并保留回跳。
- 能力关闭（`intellect-uid=false`）：不展示门户菜单；直链显示「门户能力未启用」。
- `/api/me` 失败：页面内错误态 + 重试，不白屏。

## 2. 角色详情（RoleDetail）

### 2.1 入口
「门户 → 角色与授权」列表每行「详情」进入 `/portal/roles/:code`；也可直接访问深链。

### 2.2 能力
| 能力 | 行为 |
|---|---|
| 查看 | 角色名称、编码、描述、状态、权限点分组（按应用/平台）、数据范围 |
| 编辑保存 | 修改名称/描述/权限点/范围后保存；并发冲突（ETag 409）提示刷新后重试 |
| 新建 | 列表「新建角色」仍为内联创建；创建成功进入该角色详情 |
| 停用/启用 | 二次确认，提示已分配人员将立即失去权限；重新启用恢复 |
| 分配记录 | 分页查看（默认 20 条/页）；可按需撤销单条分配，撤销后列表刷新 |
| 只读用户 | 无 `role:admin` 或无校级范围时只读，隐藏保存/撤销按钮 |

### 2.3 异常路径
- 无权限（403）：展示无权限占位，不渲染编辑控件。
- 角色不存在（404）：提示「角色不存在或已删除」并返回列表。
- 保存冲突（409/ETag）：提示内容已在别处修改，需刷新。

## 3. 普通用户门户（我的）

### 3.1 适用对象与落点

- 适用：**未分配管理角色**、但已完成统一身份（SSO）登录的师生。
- 入口：门户二级菜单「我的工作台 / 我的成员 / 我的邀请」（要求 uid 基线权限 `project:read:member`）。
- 落点：仅有基线权限时，访问 `/uid` 或 `/uid/dashboard` 会自动落到「我的工作台」；持有任一管理读权限的用户仍进入管理面工作台。
- 未配置基线权限时（默认）：菜单不出现，接口仍返回 403（fail-closed）。

### 3.2 页面

| 页面 | 路径 | 内容 |
|---|---|---|
| 我的工作台 | `/uid/my` | 我的项目/我的部门/待处理邀请计数 + 快捷入口；数据来自 `GET /api/me/summary` |
| 我的成员 | `/uid/my/memberships` | 任职部门（unit）、团队（team）、项目（project）三类成员关系 |
| 我的邀请 | `/uid/my/invitations` | 发给本人且**未过期**的 open 邀请（不含邀请 token） |
| 我的项目 | `/uid/projects` | 仅列出本人为 active 成员的项目；详情页对成员开放成员列表 |

### 3.3 权限与数据边界

- 三个「我的」接口仅要求已认证，不要求权限点或数据范围；服务端按当前人员过滤，**只返回本人数据**。
- `project:read:member` 只带来"本人参与的项目"可见性，不放开部门/人员/班级等管理面，也不授予任何 scope。
- 邀请列表不返回 `token_hash`；接受邀请仍通过邀请链接完成（服务端强制 invitee=本人）。
- 普通成员可查看所在项目的成员列表（仅 person_id/角色/状态，无 PII）。

### 3.4 依赖与排障

| 前置 | 说明 |
|---|---|
| uid `UID_BASELINE_PERMISSIONS` | 建议 `project:read:member,invitation:accept`；缺省为空=关闭 |
| AgentUI `BFF_IDP_PASSTHROUGH_ENABLED=true` | 自动绑定前提：BFF 在 IdP 登录回调保存 `idp_sub`，并通过断言传给 uid |
| uid `person.idp_user_uuid` 已回填 | 建号/同步后由 uid 写入；为空时自动绑定不会命中，需人工绑定 |

首次访问仍 403 时，按下表定位（详见 intellect-uid `docs/ops/portal-regular-user.md` §5）：

| 后端信息 | 含义 | 处置 |
|---|---|---|
| `external identity not bound` | 未绑定且自动绑定未生效 | 确认 BFF 已开启 IdP 登录、断言含 `idp_sub` |
| `person not matched` | member 键映射不到本地人员 | 核对 `external_identity` / `idp_unified_id` |
| `person not active` | 人员离职/毕业/停用 | 预期拒绝 |
| 能登录但页面 403 | 缺权限点 | 确认 uid 已配置基线权限并重启 |

## 4. 门户多语言（zh / en）

- 一级菜单「门户 / Portal」与二级侧栏（含新增的「我的」三项）随界面语言切换。
- 本次仅覆盖菜单与新页面页头/主要动作；已迁移业务页正文仍为中文（阶段一，R6 注记）。
- en 缺失词条回退英文；其他语言回退 en。

## 5. 部署配置（运维）

| 旧变量/名称 | 新变量/名称 | 说明 |
|---|---|---|
| `INTELLECT_AUTH_ENABLED` | `INTELLECT_UID_ENABLED` | 门户能力总闸，默认 true（未设置亦为开启，显式 false 关闭） |
| `HIEDU_AUTH_MODE` | `UID_AUTH_MODE` | 仅 `gateway` 启用断言代理 |
| `HIEDU_BASE_URL` | `UID_BASE_URL` | uid API 基址 |
| `HIEDU_ORG_CODE` | `UID_ASSERT_ORG_CODE` | 默认 `wust`，须与 uid 侧组织一致 |
| `HIEDU_BFF_ASSERT_KID` / `..._PRIVATE_KEY_PEM` | `UID_BFF_ASSERT_KID` / `UID_BFF_ASSERT_PRIVATE_KEY_PEM` | 与 uid `UID_AUTH_PUBLIC_KEYS` 配对 |
| `UID_TIMEOUT_MS` | 上游请求超时（毫秒，1000-120000，默认 15000） |
| `UID_TENANT_ORG_MAP` | 租户（`X-Backend-Id`）→ 组织编码映射，如 `t1=org1,t2=org2`；为空时仅允许默认租户（空/`0`） |
| — | `BFF_IDP_PASSTHROUGH_ENABLED` | **uid 侧**开关：BFF 自有 IdP 登录（保存 `idp_sub`/`loginName`），是普通用户自动绑定的前提 |
| — | uid `UID_BASELINE_PERMISSIONS` | **uid 侧**基线权限（如 `project:read:member,invitation:accept`）；缺省空=普通用户不可访问门户 |
| Secret `agentui-hiedu-assertion` | `agentui-uid-assertion` | kid/私钥挂载 |

开启步骤：配置上述 uid 断言变量与 Secret → 确认 `INTELLECT_UID_ENABLED` 未被显式置 false（缺省开启）→ 重启 BFF → `GET /api/bff/features` 返回 `"intellect-uid": true` → 门户菜单出现。
关闭：置 false 并重启，菜单隐藏、`/api/bff/uid/*` 返回 503。
