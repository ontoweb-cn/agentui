# 模型中心前端权限审查与整改方案

## 1. 审查结论

模型中心后续只在前端层实现，不修改 `tgc-aihub-backend`，也不扩展
`agentui/bff` 的上游能力。

当前主要问题：

1. 模型管理、外部 Provider 和模型写操作未按登录账户角色门控。
2. 侧边栏、路由和页签只按 feature flag 显示，没有按角色过滤。
3. 页面动作主要依赖接口返回的 `readOnly`，没有使用登录会话中的角色。
4. 为实现测试便利扩展了 AgentUI BFF 的 AIStack `/v1/*` 白名单，超出前端范围。
5. 在 `tgc-aihub-backend` 中修改了 AidevOps 适配器，超出本项目边界。

## 2. 权限来源

角色优先级：

1. `/auth/me` 返回的 `role`。
2. 登录时写入 localStorage 的 `userInfo.role`。
3. `is_superuser === true` 视为管理员。
4. 无法识别角色时按 `viewer` 处理，默认最小权限。

角色归一化：

| 原始角色 | 归一化角色 |
|---|---|
| owner | admin |
| admin / administrator / super_admin | admin |
| member / user | member |
| viewer / readonly / guest | viewer |
| 缺失或未知 | viewer |

## 3. 功能可见性矩阵

| 功能 | owner/admin | member | viewer |
|---|---:|---:|---:|
| 我的模型 | 可见 | 可见 | 可见 |
| 平台模型管理 | 可增删改 | 可增删改 | 只读 |
| 外部 Provider | 可见、可配置 | 可见、可配置 | 隐藏 |
| 模型微调 | 可见 | 可见 | 可见 |
| 创建/停止微调任务 | 可操作 | 可操作 | 可操作 |
| 模型评估 | 可见 | 可见 | 可见 |
| 创建/停止评估任务 | 可操作 | 可操作 | 可操作 |
| 模型管理 | 可见 | 可见 | 隐藏 |
| 模型市场与模型服务 | 可见 | 可见 | 隐藏 |
| 模型编辑、文件、发布、服务配置 | 可操作 | 可操作 | 隐藏 |
| Playground | 可见 | 可见 | 可见 |

直接访问无权限路由时，重定向到当前角色可访问的第一个模块，不能仅依赖隐藏菜单。

## 4. 实施设计

新增纯函数权限模块：

- 角色归一化。
- 功能权限矩阵。
- 当前路径访问判断。
- 首个可访问路由选择。

新增 `useModelCenterPermissions`：

- 读取登录用户资料。
- 兼容企业版用户信息和本地登录会话。
- 输出稳定的权限对象和角色。

修改范围：

- 模型中心 layout：过滤侧边栏，拦截直接路由访问。
- 我的模型：按角色显示平台管理、外部 Provider 和增删改。
- 模型详情：按角色控制文件、发布、调试和编辑。
- 微调/评估：按角色控制创建和任务操作。
- 模型管理：只允许管理员进入。

## 5. 越界改动处理

1. 撤销 `tgc-aihub-backend/internal/tasks/adapter/aidevops` 的未提交修改。
2. 恢复 `agentui/bff/src/routes/aistack.ts` 和测试文件到前端任务开始前的白名单与超时行为。
3. 不再为模型中心新增 BFF 路由；前端通过已有 BFF 能力工作，能力未开放时展示不可用状态。

## 6. 验证清单

- 权限矩阵单元测试覆盖 owner/admin/member/viewer/未知角色。
- layout 测试覆盖侧边栏过滤和管理页直达拦截。
- 我的模型测试覆盖管理员操作和普通成员只读。
- 微调/评估测试覆盖可操作角色与不可访问角色。
- TypeScript、ESLint、相关 Jest、生产构建全部通过。
