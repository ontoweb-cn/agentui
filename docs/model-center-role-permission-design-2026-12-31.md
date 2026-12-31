# 模型中心角色与权限方案（2026-12-31）

> 背景：生产 `https://ai.wust.edu.cn/models/my-models` 普通用户（全局角色 `member`）可见「新建模型」按钮。
> 根因：前端权限矩阵曾将 `member` 与 `admin` 等同（2026-12-05 权限调整），且 BFF AIStack 写门控白名单包含 `member/user`。
> 本方案取代 2026-12-05「管理员权限向普通用户开放」的临时口径，恢复按角色分级授权。

## 1. 角色来源与归一化

角色来自企业版身份链路：`/api/bff/auth/me` 返回 `intellect-team` 成员全局角色，前端 `useModelCenterPermissions` 读取并归一化：

| 原始角色 | 归一化角色 | 说明 |
|---|---|---|
| `owner` / `admin` / `administrator` / `super_admin` / `superadmin`，或 `is_superuser=true` | `admin` | 平台管理员（模型域最高权限） |
| `member` / `user` | `member` | 普通成员（默认登录角色） |
| `viewer` / `readonly` / `read_only` / `guest`，或缺失/未知角色 | `viewer` | 只读访客（fail-closed 到最小权限） |

角色是**全局角色**，不使用 Team 级 `teamAdmin` 提升模型域权限：模型部署/服务配置是组织级共享资源。

## 2. 能力矩阵

| 能力（`ModelCenterPermissions`） | admin（owner/admin） | member | viewer |
|---|---:|---:|---:|
| 查看概览与"我的模型"（`canAccessMyModels`） | ✅ | ✅ | ✅ |
| 查看模型微调/评估任务（`canAccessFineTuning` / `canAccessEvaluation`） | ✅ | ✅ | ✅ |
| 模型体验 Playground（`canUsePlayground`） | ✅ | ✅ | ❌ |
| 进入模型管理（`canAccessManagement`） | ✅ | ❌ | ❌ |
| 新建/编辑/删除/发布模型、模型文件（`canManageModels`） | ✅ | ❌ | ❌ |
| 配置外部模型 Provider（`canConfigureProviders`） | ✅ | ❌ | ❌ |
| 操作微调/评估任务（取消等，`canOperateJobs`） | ✅ | ❌ | ❌ |
| 服务目录/部署/路由/推理后端/缓存配置（`canManageCatalog`） | ✅ | ❌ | ❌ |

说明：

- `member` 仍可浏览模型列表并体验已上线模型，但页面显示只读提示，不渲染「新建模型」、删除、编辑、发布、文件、调试、外部 Provider 页签及服务管理入口；
- `viewer/guest` 仅浏览，不能使用 Playground（对应团队 RBAC 中 `guest` 只有 `read` 无 `chat`）；
- 直接访问无权路由（如 `/models/management/*`）会由 `ModelCenterLayout` 重定向到当前角色可访问的默认页。

## 3. 分层执行（前后端一致）

1. **前端展示/路由层**：`src/ee/features/models/center/permissions.ts` 输出能力对象；侧栏过滤、路由兜底、按钮与对话框渲染统一消费能力对象，不在组件内散落角色判断。
2. **BFF 写门控（最终授权）**：`bff/src/routes/aistack.ts` 的 `AISTACK_WRITE_ROLES` 与管理员 Key 口径统一，仅 `owner/admin/administrator/super_admin/superadmin` 允许非 GET 写操作；`member/viewer/guest` 在访问上游前返回 `403 AISTACK_WRITE_FORBIDDEN`（fail-closed，角色解析失败同样 403）。
3. **上游服务账号分档**：管理员使用 `AISTACK_ADMIN_API_KEY`；其他角色仅能拿到只读 `AISTACK_API_KEY`（双保险）。
4. **身份侧**：角色分配由 `intellect-team`（/登录身份源）管理，模型域不新增伪角色。

## 4. 如何授予/回收模型管理权限

- 授予：在团队/身份管理中将成员全局角色调整为 `admin`（或 `owner`，仅限组织所有者）；
- 回收：调回 `member`；用户刷新页面或重新调用 `/api/bff/auth/me` 后生效；
- 普通成员默认 `member`，无需额外配置即只读浏览模型。

## 5. 后续扩展（更细粒度）

若业务需要「可创建模型但不可改服务配置」等组合权限：

- 身份侧（intellect-team / uid RBAC）下发能力点（如 `model:create`、`model:manage`、`model:service`）；
- 在 `permissions.ts` 中把身份能力点映射为 `ModelCenterPermissions`，保留管理员默认全集；
- 组件层继续只消费能力对象；BFF aistack 按同一能力点放行写请求。
- 禁止仅隐藏按钮而不加服务端校验。
