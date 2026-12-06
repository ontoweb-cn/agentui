# 模型中心真实可写前端实施方案

> 版本：v1.1
>
> 日期：2026-12-05
>
> 状态：已实施并通过单元测试、构建和真实浏览器/API 自检
>
> 实施范围：AgentUI 前端、AgentUI BFF 配置与代理校验  
> 明确禁止：不修改 intellect-aistack、intellect-aidevops 或 tgc-aihub-backend

## 1. 目标

把当前“只读展示”的模型管理页面改造成真实可操作的前端，覆盖：

1. 模型服务。
2. 部署及实例。
3. 路由及路由目标。
4. 提供商。
5. 推理后端。
6. 缓存加速。

最终页面上：

1. 不显示“当前 AIStack 管理服务为只读连接”提示。
2. 不显示“只读模式”徽标。
3. 不再为了只读模式统一禁用新增、编辑、删除、启停按钮。
4. 所有可见写操作必须连接 AIStack 真实 API。
5. 没有真实 API 支持的操作不保留假按钮。
6. 不修改 AIStack 后端代码，只调用其现有 OpenAPI。

## 2. 密钥与当前失败原因

使用 AgentUI BFF 当前保存的管理员 AIStack API Key 做了无副作用验证：

| 验证 | 结果 | 结论 |
| --- | --- | --- |
| 直接 `GET /v2/models` | 200 | 管理 Key 可正常读取 |
| 直接 `POST /v2/model-providers`，请求体为空 | 422，缺少 `name/config` | 请求已通过鉴权并进入业务参数校验 |

因此当前写操作失败不是 AIStack 管理 Key 无权限，而是 AgentUI BFF 的写保护：

```text
AISTACK_ALLOW_WRITE=false
```

实施时需要在本地 `bff/.env` 改为：

```env
AISTACK_ALLOW_WRITE=true
```

这只修改 AgentUI BFF 配置，不修改 AIStack 后端。

密钥不得：

1. 写入前端源码。
2. 写入 Git。
3. 输出到浏览器日志。
4. 出现在页面、toast 或错误详情中。

## 3. 数据调用链

```text
React 页面
  -> model-center/service-api mutation
  -> AgentUI BFF /api/bff/aistack
  -> AIStack 现有 /v2/* API
```

前端不直接访问 AIStack，不引入 AIStack 前端包，不复制 AIStack React 组件。

## 4. 已核实的 AIStack 写接口

以下路径均为 AIStack OpenAPI 中已有接口。AgentUI BFF 调用时去掉公共 `/aistack` 前缀，继续使用 `/api/bff/aistack/v2/*`。

### 4.1 部署与实例

| 操作 | 方法与路径 | 请求模型 |
| --- | --- | --- |
| 部署模型 | `POST /v2/models` | `ModelCreate` |
| 编辑部署 | `PUT /v2/models/{id}` | `ModelUpdate` |
| 删除部署 | `DELETE /v2/models/{id}` | 无 |
| 重启部署 | `POST /v2/models/{id}/restart` | 无 |
| 创建实例 | `POST /v2/model-instances` | `ModelInstanceCreate` |
| 编辑实例 | `PUT /v2/model-instances/{id}` | `ModelInstanceUpdate` |
| 删除/停止实例 | `DELETE /v2/model-instances/{id}` | 无 |
| 停止预检 | `POST /v2/model-instances/{id}/stop-confirmation` | 无 |

`ModelCreate` 和 `ModelUpdate` 必填：

```text
source, name
```

可配置字段包括：

```text
cluster_id, categories, replicas, ready_replicas, backend, backend_version,
image_name, env, backend_parameters, run_command, access_policy, placement_strategy,
worker_selector, gpu_selector, gpu_type_selector, distributable,
distributed_inference_across_workers, restart_on_error, revision_history_limit,
huggingface_repo_id, huggingface_filename, model_scope_model_id,
model_scope_file_path, local_path
```

`source` 枚举：

```text
huggingface | model_scope | local_path
```

`access_policy` 枚举：

```text
public | authed | allowed_principals
```

`placement_strategy` 枚举：

```text
spread | binpack
```

### 4.2 路由

| 操作 | 方法与路径 | 请求模型 |
| --- | --- | --- |
| 新建路由 | `POST /v2/model-routes` | `ModelRouteCreate` |
| 编辑路由 | `PUT /v2/model-routes/{id}` | `ModelRouteUpdate` |
| 删除路由 | `DELETE /v2/model-routes/{id}` | 无 |
| 添加目标 | `POST /v2/model-routes/{id}/add-targets` | target array |
| 编辑目标 | `PUT /v2/model-route-targets/{id}` | `ModelRouteTargetUpdateWithPlugins` |
| 删除目标 | `DELETE /v2/model-route-targets/{id}` | 无 |
| 修改访问策略 | `POST /v2/model-routes/{id}/access` | `ModelAuthorizationUpdate` |
| 设置 fallback | `POST /v2/model-route-targets/{id}/set-fallback` | 无 |

路由创建必填：

```text
name
```

可配置字段：

```text
description, categories, generic_proxy, meta, plugins, targets
```

目标可配置：

```text
model_id, provider_id, overridden_model_name, weight,
max_running_requests, plugins
```

### 4.3 提供商

| 操作 | 方法与路径 | 请求模型 |
| --- | --- | --- |
| 新建 Provider | `POST /v2/model-providers` | `ModelProviderCreate` |
| 编辑 Provider | `PUT /v2/model-providers/{id}` | `ModelProviderUpdate` |
| 删除 Provider | `DELETE /v2/model-providers/{id}` | 无 |
| 获取可用模型 | `POST /v2/model-providers/{id}/get-models` | Provider 配置 |
| 测试模型 | `POST /v2/model-providers/{id}/test-model` | `TestProviderModelInput` |

Provider 创建和更新必填：

```text
name, config
```

可配置字段：

```text
description, timeout, proxy_timeout, proxy_url, models, api_tokens
```

API Key 规则：

1. 新建时可以输入。
2. 编辑时不回显。
3. 留空表示保持原 Key。
4. 只在显式填写新 Key 时提交替换。
5. 不把 token、hash、secret 放进 React Query 缓存或日志。

### 4.4 推理后端

| 操作 | 方法与路径 | 请求模型 |
| --- | --- | --- |
| 新建后端 | `POST /v2/inference-backends` | `InferenceBackendCreate` |
| 编辑后端 | `PUT /v2/inference-backends/{id}` | `InferenceBackendUpdate` |
| 删除后端 | `DELETE /v2/inference-backends/{id}` | 无 |
| 导入 YAML | `POST /v2/inference-backends/from-yaml` | YAML 输入 |

创建和更新必填：

```text
backend_name
```

可配置字段：

```text
backend_source, description, enabled, default_version, version_configs,
default_backend_param, default_env, default_run_command, default_entrypoint,
common_parameters, parameter_format, health_check_path, icon
```

启用和停用通过更新 `enabled` 字段完成，不新增虚构的 `/enable` 或 `/disable` 接口。

内置后端：

1. 可以编辑允许修改的配置。
2. 不允许删除。
3. 页面显示“内置”视觉标签，但不显示只读模式。

### 4.5 缓存加速

| 操作 | 方法与路径 | 请求模型 |
| --- | --- | --- |
| 新建缓存服务 | `POST /v2/cache-services` | `CacheServiceCreate` |
| 编辑缓存服务 | `PUT /v2/cache-services/{id}` | `CacheServiceUpdate` |
| 删除缓存服务 | `DELETE /v2/cache-services/{id}` | 无 |
| 删除缓存实例 | `DELETE /v2/cache-services/{id}/instances/{instance_id}` | 无 |

创建和更新必填：

```text
name, provider_name, cluster_id
```

可配置字段：

```text
provider_version, worker_id, worker_selector, config,
restart_on_error, state, state_message, healthy, last_check_at
```

AIStack OpenAPI 中 `cache-providers` 只有 GET 查询接口，没有新增、编辑或删除接口。因此：

1. 当前“Provider 设置”不实现为可写弹窗。
2. Provider 信息作为创建/编辑缓存服务时的选择项和详情展示。
3. 如果后续 AIStack 增加 Provider 写接口，再单独接入。
4. 不保留点击后无行为的 Provider 设置按钮。

## 5. 页面改造

### 5.1 移除只读展示

删除：

1. `ServiceReadOnlyNotice` 组件的页面调用。
2. `ServiceToolbar` 中的只读徽标。
3. `readOnly`、`readOnlyDescription` 国际化词条。
4. 所有以只读原因为由设置的 `disabled` 和 title。

保留合理禁用：

1. 提交中的按钮。
2. 当前状态不允许的动作，例如运行中不可重复启动。
3. 当前没有编辑权限的用户看不到管理页面。

### 5.2 部署页面

工具栏：

1. 部署模型：打开创建表单。
2. 刷新：保留。
3. 批量操作：仅在勾选模型后启用。

部署表单：

1. 基本信息：名称、类别、描述。
2. 来源：Hugging Face、ModelScope、本地路径。
3. 来源详情：仓库 ID、文件路径或本地路径。
4. 运行配置：集群、副本数、后端、版本、镜像。
5. 参数：环境变量、启动命令、后端参数。
6. 调度：spread/binpack、Worker Selector、GPU Selector。
7. 访问策略：public/authed/allowed_principals。
8. 高级配置：重启策略、历史版本数、分布式推理。

行操作：

1. 详情。
2. 编辑。
3. 重启。
4. 停止实例。
5. 删除部署。

运行中模型停止时先请求 stop-confirmation，再执行删除实例；不能只改前端状态。

### 5.3 路由页面

1. 新建路由。
2. 编辑名称、描述、类别、generic proxy。
3. 添加、编辑、删除目标。
4. 修改目标权重和最大并发请求数。
5. 修改访问策略和用户/主体白名单。
6. 设置 fallback。
7. 删除路由前确认。

### 5.4 提供商页面

1. 新建 Provider。
2. 编辑 Provider。
3. 删除 Provider。
4. 获取模型列表。
5. 测试模型。
6. 显示模型数、类型、地址、超时。
7. 所有密钥字段使用 password input。

### 5.5 推理后端页面

1. 新建自定义后端。
2. 编辑配置。
3. 启用/停用。
4. 查看版本配置。
5. 删除自定义后端。
6. 内置后端不可删除。
7. 支持从 YAML 导入后端配置。

### 5.6 缓存加速页面

1. 新建缓存服务。
2. 编辑缓存服务。
3. 删除缓存服务。
4. 查看实例和状态。
5. 删除指定实例。
6. 配置 Worker Selector 和重启策略。
7. Provider 信息使用查询结果，不提供不存在的 Provider 写入口。

## 6. 前端数据层

扩展 `model-center/service-api`：

```text
deployments.ts
routes.ts
providers.ts
backends.ts
cache.ts
mutations.ts
```

统一提供：

1. `createDeployment`
2. `updateDeployment`
3. `deleteDeployment`
4. `restartDeployment`
5. `stopModelInstance`
6. `createRoute`
7. `updateRoute`
8. `deleteRoute`
9. `addRouteTargets`
10. `updateRouteTarget`
11. `deleteRouteTarget`
12. `updateRouteAccess`
13. `createProvider`
14. `updateProvider`
15. `deleteProvider`
16. `testProviderModel`
17. `createBackend`
18. `updateBackend`
19. `deleteBackend`
20. `createCacheService`
21. `updateCacheService`
22. `deleteCacheService`

成功后的缓存刷新：

1. 对应列表 Query Key。
2. 当前详情 Query Key。
3. 路由目标列表。
4. 部署实例列表。
5. 概览统计和模型服务模型卡片。

## 7. BFF 写能力与安全

### 7.1 写开关

本地 `bff/.env`：

```env
AISTACK_ALLOW_WRITE=true
```

### 7.2 角色校验

BFF 对写请求增加最终权限校验：

1. `admin`、`owner`：允许。
2. `member`：按当前产品矩阵允许。
3. `viewer/readonly/guest`：返回 403。
4. 未登录：返回 401。

前端隐藏入口不能代替 BFF 校验，BFF 必须阻止手工 POST/PUT/DELETE。

### 7.3 不修改 AIStack

本方案只使用 AIStack OpenAPI 现有接口。

如果 AIStack 返回 404、405、422 或 403，AgentUI 显示真实错误并记录请求 ID，不通过修改 AIStack 代码绕过。

## 8. 交互和错误处理

每个写操作必须支持：

1. idle。
2. submitting。
3. success。
4. field validation error。
5. 401 session expired。
6. 403 permission denied。
7. 409 conflict。
8. 422 upstream validation。
9. 503 AIStack unavailable。
10. network error。

界面规则：

1. 提交期间按钮 loading 并禁止重复点击。
2. 成功 toast 并刷新真实列表。
3. 删除、停止服务、修改访问策略必须有确认。
4. 服务端字段错误尽量回填到对应表单项。
5. 不使用本地乐观假数据。

## 9. 实施顺序

### 阶段 1：写权限验证

1. 开启 BFF 写开关。
2. 增加 BFF 管理员/成员写角色校验。
3. 用临时 Provider 完成创建、更新、删除验证。
4. 确认 API Key 写权限保持可用。

### 阶段 2：共享写能力

1. 扩展 mutation client。
2. 增加通用确认弹窗、提交状态和错误映射。
3. 删除所有只读文案和统一禁用逻辑。

### 阶段 3：页面写操作

1. 部署和实例。
2. 路由和目标。
3. Provider。
4. 推理后端。
5. 缓存服务。

### 阶段 4：真实自测

1. 临时 Provider：创建、编辑、测试、删除。
2. 临时路由：创建、加目标、改权重、删除。
3. 临时缓存服务：创建、编辑、删除。
4. 后端配置：更新非敏感字段。
5. 部署：编辑已有模型配置；真实 GPU 部署由用户确认后测试。

## 10. 验收标准

1. 页面 DOM 中不存在“只读模式”和“AIStack 管理服务为只读连接”。
2. 新增、编辑、删除、启停按钮不是只读占位。
3. 临时 Provider 能通过页面创建、编辑并删除。
4. 临时路由能通过页面创建、编辑目标并删除。
5. 临时缓存服务能通过页面创建、编辑并删除。
6. 推理后端支持编辑和启停。
7. BFF 对 viewer 的写请求返回 403。
8. 所有写请求可在浏览器 Network 中看到真实 POST/PUT/DELETE。
9. 写成功后列表自动刷新并显示服务端数据。
10. 类型检查、lint、测试、生产构建通过。

## 11. 风险与边界

1. 真实 GPU 模型创建可能占用大量算力，不作为自动测试项。
2. 删除模型、删除路由和停止服务属于破坏性操作，必须二次确认。
3. `cache-providers` 无写接口，“Provider 设置”不会伪装成可保存表单。
4. AIStack 若因上游策略拒绝管理 Key，页面显示真实错误，不切换到前端假成功。
5. 本方案不修改 AIStack、不修改 AidevOps、不修改 tgc-aihub-backend。

## 12. 实施与自检记录

### 12.1 已实施范围

1. 模型服务、部署、路由、提供商、推理后端、缓存加速页面均已接入真实写接口。
2. 页面已移除“只读模式”“只读连接”“只读管理服务”等提示和徽标。
3. 新增、编辑、删除、重启、启停等操作均调用 AIStack 现有 `/v2/*` API。
4. BFF 写请求增加角色校验，`viewer` 等只读角色在访问上游前返回 403。
5. Provider API Key 和缓存配置不在 GET 响应、React Query 或浏览器状态中明文暴露。
6. 编辑 Provider 未填写新 Key 时，由 BFF 读取当前资源并在服务端保留原 `api_tokens`。
7. 编辑缓存服务未填写新配置时，由 BFF 读取当前资源并在服务端保留原 `config`。
8. 自定义推理后端名称自动补齐 AIStack 要求的 `-custom` 后缀。
9. 路由更新会先读取当前目标并随 PUT 回传，避免 AIStack 因缺少 `targets` 返回 500。
10. 部署副本数按数值发送，避免数字输入框值类型与 API 契约不一致。

### 12.2 实测接口契约

| 资源 | 实测结果 |
| --- | --- |
| Provider | 创建、编辑、测试、删除成功；空 Key 编辑由 BFF 保留原凭据 |
| Route | 创建、访问策略、添加/编辑/删除目标、编辑/删除路由成功 |
| Deployment | 创建、编辑、重启、删除成功；`replicas: 0` 可正确透传 |
| Instance | 停止实例接口已接入并校验资源路径 |
| Inference Backend | 创建、编辑、停用、删除成功；内置后端不展示删除 |
| Cache Service | 创建、编辑、删除成功；空配置编辑保留 AIStack 规范化后的原配置 |

关键边界：

1. Provider 创建必须提供非空 API Token，Token 输入结构为 `{ "input": "..." }`。
2. Provider 更新遗漏 `api_tokens` 会导致上游凭据丢失或资源序列化异常，因此必须由 BFF 保留。
3. Cache Provider 只有查询接口，不提供伪造的新增、编辑、删除入口。
4. 自定义推理后端名称必须以 `-custom` 结尾。
5. 本实现不接受“本地假成功”，上游错误原样映射为前端错误状态。

### 12.3 自动化验证

| 检查                 | 结果                                        |
| -------------------- | ------------------------------------------- |
| `npm run type-check` | 通过                                        |
| BFF 全量 Vitest      | 90 个测试文件、1602 项通过                  |
| 模型中心 Jest        | 11 个测试文件、76 项通过                    |
| `npm run lint`       | 0 error；仅保留仓库既有 warning             |
| `npm run build`      | 通过；仅保留既有体积和依赖 warning          |
| BFF 定向测试         | 29 项通过，覆盖凭据保留、读取脱敏和角色权限 |

### 12.4 真实浏览器与接口验证

使用真实账户登录后，在 1440px 和 390px 视口检查：

1. `/aihub/models/management`。
2. `/aihub/models/management/deployments`。
3. `/aihub/models/management/routes`。
4. `/aihub/models/management/providers`。
5. `/aihub/models/management/inference-backends`。
6. `/aihub/models/management/cache-services`。

结果：

1. 六个路由均成功渲染真实 AIStack 数据。
2. DOM 中不存在“只读模式”和“只读连接”。
3. 桌面与移动视口均无页面级横向溢出。
4. 真实临时 Provider 完成创建、无 Key 编辑和删除，均返回 200。
5. 真实临时缓存服务完成创建、无配置编辑和删除，均返回 200。
6. 清理后按 `codex-e2e-` 搜索 Provider 和缓存服务，结果均为 0。

浏览器日志中的 `/api/bff/proxy/v1/system/config`、`/api/bff/proxy/v1/users/me` 等 503 来自旧后端代理，不属于模型中心 `/api/bff/aistack/*` 链路；模型中心页面和写接口均正常。
