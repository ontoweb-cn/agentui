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

## 3. 门户多语言（zh / en）

- 一级菜单「门户 / Portal」与二级侧栏 13 项随界面语言切换。
- 本次仅覆盖菜单与新页面页头/主要动作；已迁移业务页正文仍为中文（阶段一，R6 注记）。
- en 缺失词条回退英文；其他语言回退 en。

## 4. 部署配置（运维）

| 旧变量/名称 | 新变量/名称 | 说明 |
|---|---|---|
| `INTELLECT_AUTH_ENABLED` | `INTELLECT_UID_ENABLED` | 门户能力总闸，默认 true（未设置亦为开启，显式 false 关闭） |
| `HIEDU_AUTH_MODE` | `UID_AUTH_MODE` | 仅 `gateway` 启用断言代理 |
| `HIEDU_BASE_URL` | `UID_BASE_URL` | uid API 基址 |
| `HIEDU_ORG_CODE` | `UID_ASSERT_ORG_CODE` | 默认 `wust`，须与 uid 侧组织一致 |
| `HIEDU_BFF_ASSERT_KID` / `..._PRIVATE_KEY_PEM` | `UID_BFF_ASSERT_KID` / `UID_BFF_ASSERT_PRIVATE_KEY_PEM` | 与 uid `UID_AUTH_PUBLIC_KEYS` 配对 |
| `UID_TIMEOUT_MS` | 上游请求超时（毫秒，1000-120000，默认 15000） |
| `UID_TENANT_ORG_MAP` | 租户（`X-Backend-Id`）→ 组织编码映射，如 `t1=org1,t2=org2`；为空时仅允许默认租户（空/`0`） |
| Secret `agentui-hiedu-assertion` | `agentui-uid-assertion` | kid/私钥挂载 |

开启步骤：配置上述 uid 断言变量与 Secret → 确认 `INTELLECT_UID_ENABLED` 未被显式置 false（缺省开启）→ 重启 BFF → `GET /api/bff/features` 返回 `"intellect-uid": true` → 门户菜单出现。
关闭：置 false 并重启，菜单隐藏、`/api/bff/uid/*` 返回 503。
