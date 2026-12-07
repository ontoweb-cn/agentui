# 模型中心四模块修复完善方案

- 制定日期：2026-12-06
- 依据文档：`model-center-four-module-functional-point-audit-2026-12-06.md`
- 适用分支：`huzhao`
- 实施边界：可修改 AgentUI 前端、AgentUI BFF、TGC 后端适配层；不修改 AIStack 和 AideVops
- 当前覆盖：已体现 15 项、部分体现 41 项、未体现 5 项，共 61 项

## 1. 修复目标

本轮不以“把按钮显示出来”为目标，而以每个功能点的真实闭环为目标：

1. 用户填写的字段必须进入请求载荷。
2. 页面操作必须对应真实 API。
3. 前端展示的状态必须来自可靠数据源。
4. 上游没有的数据不伪造，不能闭环的项必须明确降级原因。
5. 创建者、只读用户和服务端权限必须一致。
6. 每期完成后单独自检、测试、记录问题，再进入下一期。

## 2. 总体顺序

建议按以下顺序推进：

```text
契约确认
  -> P0 数据与权限修复
  -> 接口文档与模型详情
  -> 日志、发布和结果闭环
  -> 模型管理体验与会话持久化
  -> 全量验收
```

不能先做大范围 UI 重做。当前最高风险是用户填写的数据没有提交、接口契约错误和创建者限制未体现，这些问题优先于视觉优化。

## 3. 关键决策

### 3.1 任务版本和任务描述

当前 AideVops Portal 创建接口只接受：

```text
template, name, creator, client_request_id, project, args, resources
```

`llama-factory-sft` 和 `model-evaluation` 模板参数中没有“任务版本”和“任务描述”，未知 `args` 会被模板校验忽略。因此不能简单把这两个字段塞进 `args` 并宣称已保存。

推荐方案：

1. 在 TGC 后端新增任务元数据存储，不修改 AideVops。
2. 建议新增 `task_portal_meta` 表，字段为 `tenant_id`、`task_uid`、`version`、`description`、`created_at`、`updated_at`。
3. `POST /api/v1/tasks/jobs` 创建上游任务成功后，按 `devops:workflow:{task_id}` 写入元数据。
4. 任务列表和详情返回前，将元数据合并到 `extra.portalVersion`、`extra.portalDescription`。
5. 同 `client_request_id` 重试时更新或复用同一元数据记录。

备选方案：

1. 暂不修改 TGC 后端，删除任务版本和任务描述字段，避免用户误以为已经保存。
2. 只在前端 localStorage 保存，不作为正式方案，因为跨设备、跨用户不可靠。

建议采用推荐方案。

### 3.2 只读用户权限

当前前端 `viewer` 可以进入微调、评估并显示创建/操作按钮，但 TGC 后端 `CreateJob` 明确拒绝 `viewer`。

推荐策略：

1. `viewer` 可以查看微调、评估列表、详情、日志和结果。
2. `viewer` 不显示创建、启动、停止、删除按钮。
3. `member` 和 `admin` 可以执行写操作。
4. 如产品坚持只读用户可以创建任务，则必须修改 TGC 后端角色策略，并在服务端审计，不能只改前端按钮。

该决策应在实施前确认，避免前端继续展示必然返回 403 的按钮。

### 3.3 创建者权限

需求表要求模型删除、上架、下架只有创建者可以操作。当前前端只判断角色，没有可靠判断当前用户是否为模型创建者。

建议按以下顺序处理：

1. 先确认 AIStack 模型详情是否稳定返回创建者 ID，而不只是展示名。
2. 如果存在稳定 ID，在前端 `ModelRecord` 增加 `ownerId`，与当前会话成员 ID 比较。
3. 如果 AIStack 管理 Key 会绕过用户所有权，需要在 AgentUI BFF 增加写请求所有权校验。
4. 如果没有稳定 ID，前端不能按用户名猜测，应暂时隐藏“仅创建者可操作”的承诺并标记上游能力不足。

### 3.4 模型市场路由

当前 `CatalogModelPage` 和 `pages/management.tsx` 存在，但真实路由没有挂载，用户进入管理页时默认看到模型服务。

建议二选一：

1. 如果需求中的“模型管理”继续以 AIStack 模型服务为主，删除未挂载的模型市场页面或在后续需求中重新登记入口。
2. 如果“已发布模型卡片市场”必须保留，增加正式子路由和导航项，并明确它与模型服务的区别。

推荐先保持现有导航不变，完成模型服务页的功能修复；模型市场路由单独评估。

## 4. 第一期：P0 数据与权限修复

### 4.1 修复外部模型 Token 请求

目标文件：

```text
src/ee/features/tgc-aihub/model-center/api.ts
```

修改逻辑：

1. 将 `api_tokens: [{ input: payload.apiKey, hash: null }]` 改为 `api_tokens: [{ input: payload.apiKey }]`。
2. 编辑外部 Provider 时，不填写新 Key 则省略 `api_tokens`，由 BFF 保留旧 Token。
3. 创建和编辑失败时展示上游错误，不显示本地假成功。
4. 对 Provider 响应继续保持 Token 脱敏。

验收：

1. 临时 Provider 创建返回 200。
2. Provider 列表可立即读取新 Provider。
3. 编辑描述但不填 Key 后，模型仍可测试。
4. 删除临时 Provider 后无残留。

### 4.2 修复微调和评估创建载荷

目标文件：

```text
src/ee/features/tgc-aihub/model-center/components/job-create-dialog.tsx
src/ee/features/tgc-aihub/tasks/api.ts
tgc-aihub-backend/internal/tasks/adapter/adapter.go
tgc-aihub-backend/internal/tasks/adapter/aidevops/adapter.go
```

修改逻辑：

1. 表单数值字段提交为 number，布尔指标提交为 boolean，不能在 payload 中保留字符串。
2. 任务名称按 AideVops 规则 `^[a-z][a-z0-9-]{2,54}$` 校验，并在表单中提示格式。
3. 增加模型选择器，数据来自现有模型列表；仍保留手工路径输入作为高级模式。
4. 增加数据集和版本选择器，复用 `datasets` 和 `datasets/versions-api` 已有查询能力。
5. 训练阶段从模板 schema 读取 `choice`；当前只有一个选项时显示只读枚举，而不是在代码中硬编码。
6. 任务版本和描述按 3.1 的 TGC 元数据方案保存和回显。

验收：

1. 表单填写的版本和描述能在任务详情中回显。
2. 模型和数据集选择后能产生模板需要的路径或名称。
3. 非法任务名称在前端被阻止。
4. 保存草稿使用 `start=false`。
5. 创建并启动使用 `start=true`。
6. 失败时保留表单内容并展示具体上游错误。

### 4.3 统一权限矩阵

目标文件：

```text
src/ee/features/tgc-aihub/model-center/permissions.ts
src/ee/features/tgc-aihub/model-center/use-permissions.ts
src/ee/features/tgc-aihub/model-center/components/job-page.tsx
tgc-aihub-backend/internal/tasks/service/service.go
```

修改逻辑：

1. 按 3.2 的决定统一前端与服务端角色能力。
2. 前端隐藏无权限按钮，服务端仍执行最终校验。
3. 对直接访问路由继续使用布局门禁。
4. 对无权限的微调和评估页面提供只读页面，不显示必然失败的提交按钮。

验收：

1. viewer 可查看页面和数据，但不能触发写请求。
2. member/admin 的按钮和服务端允许角色一致。
3. 手工用 viewer 调用写接口仍返回 403。

### 4.4 创建者操作限制

目标文件：

```text
src/ee/features/tgc-aihub/model-center/api.ts
src/ee/features/tgc-aihub/model-center/types.ts
src/ee/features/tgc-aihub/model-center/components/platform-model-page.tsx
src/ee/features/tgc-aihub/model-center/components/model-detail-sheet.tsx
```

修改逻辑：

1. 模型归一化增加 `ownerId`，来源只接受稳定 ID 字段。
2. 当前用户是创建者时才显示删除、发布和下架。
3. 非创建者可以查看详情和调用模型，但不能看到不可执行的操作。
4. 如果 AIStack 返回不了稳定 ID，停止该子项，不按用户名推断。
5. 如需服务端保护，在 BFF 写请求中增加所有权校验。

验收：

1. 创建者能看到自己的管理操作。
2. 非创建者看不到删除、发布、下架。
3. 直接构造写请求时仍由服务端拒绝。

### 4.5 P0 自检

每项完成后执行：

1. 类型检查。
2. 请求载荷单元测试。
3. 临时资源真实创建、编辑、删除。
4. 浏览器检查错误提示和按钮状态。
5. 记录问题、修复后重跑，不在失败状态下进入下一期。

## 5. 第二期：模型接口文档与详情完善

### 5.1 统一 API 文档数据结构

建议在模型 `meta.apiDocument` 中保存：

```json
{
  "url": "/v1/chat/completions",
  "method": "POST",
  "contentType": "application/json",
  "requestParameters": [],
  "responseParameters": [],
  "requestExample": {},
  "responseExample": {},
  "pythonExample": ""
}
```

保存链：

```text
API 文档编辑器
  -> ModelRecord.meta.apiDocument
  -> PUT /v2/models/{id}
  -> BFF
  -> AIStack meta
```

前提：

1. 先用真实 AIStack 模型验证 `meta` 子对象在创建、编辑、发布和重新读取后不会丢失。
2. 如果 AIStack 不接受或会重写该子对象，则改为 TGC 后端存储，不直接硬写。

### 5.2 参数树编辑器

目标页面：

```text
ModelDetailSheet -> API 文档
```

功能：

1. 请求参数和响应参数分栏。
2. 每行编辑字段名、类型、必填、默认值、说明。
3. object/array 支持子字段缩进。
4. 支持新增、删除和复制参数行。
5. 提供 JSON/OpenAPI 原始视图和表单视图切换。
6. 保存前校验字段名重复、object 必须有子字段、array 必须有元素类型。

### 5.3 示例和调用代码

功能：

1. 请求示例由请求参数和用户编辑值生成。
2. 响应示例由响应参数生成。
3. Python 示例使用 `requests` 展示 URL、Header、Body 和响应处理。
4. cURL 示例保留。
5. 调试成功后允许把请求和响应写入示例，但先脱敏 Authorization 和 API Key。

### 5.4 模型概述和参数

1. 补模型标签展示。
2. 增加 HTTP 接口地址；当前所有模型可统一展示 BFF chat completions 入口。
3. SSH 只有上游提供实例连接信息时才展示，不拼接猜测。
4. 对缺失字段显示明确“上游未提供”，不显示空白。

### 5.5 第二期验收

1. 接口文档可保存后刷新仍存在。
2. object/array 子参数可以正确回显。
3. Python、cURL、请求和响应示例一致。
4. 标签、HTTP 和可用状态显示完整。
5. 文档编辑不影响模型运行状态和访问策略。

## 6. 第三期：日志、发布记录和结果闭环

### 6.1 访问日志

AIStack 当前只提供聚合 usage，不能直接得到逐请求日志。建议分两步：

第一步，先让现有页面口径准确：

1. 将标题改为“调用统计”，明确是日期聚合。
2. 增加开始日期、结束日期、模型、用户、请求数和 Token。
3. 对缺失的时长、状态、消息正文明确标记“上游未提供”。

第二步，如需完整逐请求日志，在 AgentUI BFF 增加推理审计：

1. 对 `/v1/chat/completions` 生成 request ID。
2. 记录用户、模型、开始时间、耗时、HTTP 状态、请求预览和响应预览。
3. 请求和响应预览限长并脱敏。
4. 提供 BFF 日志查询接口，模型详情只查询当前用户有权限的记录。
5. 设置保留期和清理任务，避免无限增长。

该阶段涉及 BFF 存储和安全，应单独评审。

### 6.2 发布记录

优先级：

1. 补发布人、发布说明、模型状态。
2. 操作按 capability 显示：开启、停止、删除、复制访问令牌、打开控制台。
3. 复制令牌只复制用户自己的短期令牌，不能复制 BFF 服务账号 Key。
4. 删除发布记录前确认目标路由和模型实例。

如果上游没有开启、停止或删除发布记录的接口，该项保持不可用并显示原因。

### 6.3 构建日志

1. 先核实 AIStack revision 或 deployment 是否提供日志端点。
2. 有日志端点时，在发布记录行增加“查看构建日志”。
3. 没有日志端点时，不创建假日志面板，只显示当前发布状态和 AIStack 控制台入口。

### 6.4 训练和评估结果

1. 结果对象统一解析 `outputs`、`resultRef`、`metricsRef`、`tasks`。
2. URL 类型结果提供打开和下载。
3. Git 类型结果提供克隆命令，不自动执行命令。
4. 文件系统路径提供复制路径，不伪造浏览器下载。
5. SSH/HTTP 只在任务详情返回连接信息时展示。
6. 指标结果支持结构化表格，不能只输出 JSON。

### 6.5 第三期验收

1. 调用统计口径不误导为用户逐请求日志。
2. 发布记录字段和可用操作真实。
3. 结果 URL、Git 路径和文件路径采用不同交互。
4. 日志和结果不泄漏 Token、Cookie 或模型输入中的敏感信息。

## 7. 第四期：模型管理体验与 Playground

### 7.1 已发布模型清单

1. 明确模型服务页展示全部运行模型，还是仅展示已发布模型。
2. 如仅展示已发布模型，需要在列表阶段批量获得路由发布状态，避免每张卡片逐条请求。
3. 增加“已发布/未发布/运行中/失败”状态筛选。
4. 保留当前卡片字段：名称、简述、标签、状态、更新时间、详情和体验。

### 7.2 标签来源

1. 如果已有标签管理 API，标签筛选改为从标签管理读取。
2. 如果没有标签管理 API，明确当前标签来自模型分类聚合，并把“标签来自标签管理”标为上游依赖。
3. 多选筛选仍由前端状态保存并发送到列表接口。

### 7.3 Playground 历史持久化

1. 当前会话列表保存在组件内，关闭后丢失。
2. 使用 IndexedDB 或 localStorage 保存会话，按用户和模型隔离。
3. 只保存必要消息和参数，不保存服务账号 Token。
4. 增加清空会话和删除单个会话。
5. 如以后有服务端会话 API，再迁移到服务端。

### 7.4 Playground 参数验证

1. temperature、top_p、max_tokens、repetition_penalty 增加范围校验。
2. 自定义 JSON 在发送前校验必须是对象。
3. 流式请求失败后保留用户输入，允许重试。
4. reasoning/content 继续分开显示。

### 7.5 模型市场路由处理

1. 如果保留模型市场，增加正式路由和导航，不继续保留未挂载页面。
2. 如果模型服务已经承担需求，删除未使用管理页与市场页，减少误判。
3. 决策完成后同步主 SPA 和 `aihub.html` 路由，二者不能不一致。

## 8. 第五期：统一验收

### 8.1 单元和契约测试

必须覆盖：

1. 外部 Provider Token 请求结构。
2. Provider 编辑不传 Token 时 BFF 保留旧 Token。
3. 微调/评估请求的完整 JSON 载荷。
4. 模型、数据集和版本选择器值映射。
5. viewer/member/admin 权限矩阵。
6. 创建者权限判断。
7. API 文档 meta 的保存、读取和更新。
8. 结果字段和日志字段归一化。

测试文件是否提交到远程仓库按你的发布要求单独处理；本地执行结果仍需记录。

### 8.2 真实接口测试

1. 临时 Provider：创建、编辑、测试、删除。
2. 微调：创建草稿、编辑/启动能力、停止、删除。
3. 评估：创建草稿、启动能力、停止、删除。
4. Playground：普通 JSON 响应、SSE 响应、停止生成、reasoning-only。
5. 模型详情：文件、发布状态、API 文档和日志。
6. 测试后清理所有临时资源。

### 8.3 浏览器验收

检查以下地址：

```text
/aihub/models/my-models
/aihub/dev/fine-tuning
/aihub/models/evaluation
/aihub/models/management/service
/aihub/models/management/deployments
/aihub/models/management/routes
/aihub/models/management/providers
/aihub/models/management/inference-backends
/aihub/models/management/cache-services
```

桌面和移动端检查：

1. 页面无横向溢出。
2. 表单字段完整可见。
3. 按钮禁用和错误提示符合权限与状态。
4. 无旧只读提示。
5. Network 中能看到真实请求。
6. 页面刷新后数据和文档元数据仍存在。

### 8.4 每期自检记录

每期结束后在方案或实施记录中增加：

| 阶段 | 已修改项 | 测试结果 | 发现问题 | 修复结果 | 是否允许进入下一期 |
| ---- | -------- | -------- | -------- | -------- | ------------------ |

发现问题后先修复并重跑相关测试，再进入下一期。

## 9. 建议的提交拆分

为降低审查和回滚风险，建议拆成独立提交：

1. `fix(model-center): correct provider token payload`
2. `fix(jobs): persist task metadata and selected model/dataset`
3. `fix(permissions): align model-center write capabilities`
4. `feat(model-detail): add editable API documentation`
5. `feat(model-center): improve release, logs, and result links`
6. `feat(playground): persist sessions and validate parameters`

测试文件是否随提交推送按用户要求单独处理。

## 10. 完成标准

本轮完成后应达到：

1. 用户填写字段不会静默丢失。
2. 外部模型创建不再因 Token 结构失败。
3. 前端权限与后端权限一致。
4. 创建者专属操作有可靠判断依据。
5. 接口文档、请求响应示例和 Python 示例形成可用闭环。
6. 日志、发布记录和任务结果区分“真实数据”和“上游未提供”。
7. Playground 会话不会因关闭面板立即丢失。
8. 所有真实写操作均有清理方案和验收记录。
9. 不修改 AIStack、不修改 AideVops。
10. 不影响当前已经通过的模型服务、部署、路由、Provider、推理后端和缓存管理能力。

## 11. 本轮实施记录

### 11.1 已实施

1. 外部 Provider 创建改为 AIStack 正确的 `api_tokens: [{ input }]` 结构。
2. 外部 Provider 编辑不传 Key 时由 AgentUI BFF 保留原 Token。
3. 模型创建和编辑增加 `cluster_id`，修复 AIStack 创建模型返回 400 的问题。
4. 微调和评估创建表单提交任务版本与描述。
5. TGC 后端新增 `task_portal_meta` 表，按租户和任务 UID 保存门户独有元数据。
6. 任务列表和详情合并 `extra.portalVersion`、`extra.portalDescription`。
7. 任务名称按 AideVops `^[a-z][a-z0-9-]{2,54}$` 规则校验。
8. 训练和评估参数中的数值、布尔值按真实类型提交。
9. 模型和数据集输入增加候选项；数据集版本根据已选数据集加载。
10. `viewer` 保留微调/评估查看能力，但不再显示创建、启动、停止和删除按钮。
11. 模型归一化保留 AIStack `owner_principal_id`，在能够取得当前 principal ID 时限制创建者操作。
12. 模型详情新增可编辑接口文档，支持请求/响应参数树、object/array 子字段、JSON 示例和 Python 示例。
13. 接口文档保存在模型 `meta.api_document`，刷新后可恢复。
14. 模型概述补充标签和 HTTP 调用地址。
15. 发布记录补充发布人、发布说明。
16. 访问日志明确改为“调用统计”，标注当前为日期聚合数据。
17. 训练/评估结果按 URL、Git 和本地路径区分打开、下载、复制克隆命令和复制路径操作。
18. Playground 增加会话持久化、参数范围校验、自定义 JSON 对象校验和清空历史。

### 11.2 真实接口验证

| 验证                               | 结果                   |
| ---------------------------------- | ---------------------- |
| 外部 Provider 创建                 | 成功                   |
| Provider 编辑不传 Key              | 成功，BFF 保留原 Token |
| Provider 删除与残留检查            | 成功，残留 0           |
| 临时模型写入 `meta.api_document`   | 成功                   |
| 重新读取接口文档参数和 Python 示例 | 成功                   |
| 临时模型删除与残留检查             | 成功，残留 0           |
| 任务门户元数据写入 MySQL           | 成功                   |
| 任务列表合并门户元数据             | 成功                   |
| 任务详情合并门户元数据             | 成功                   |
| 临时任务元数据清理                 | 成功，残留 0           |

### 11.3 自动化验证

| 检查                             | 结果                 |
| -------------------------------- | -------------------- |
| AgentUI `npm run type-check`     | 通过                 |
| 模型中心 Jest                    | 12 个套件、81 项通过 |
| AgentUI ESLint / oxlint          | 0 error              |
| TGC 后端 `go test ./...`         | 全部通过             |
| Playwright 真实登录和页面操作    | 通过                 |
| Playwright 桌面/移动端横向溢出   | 未发现               |
| 模型接口文档页面浏览器验收       | 通过                 |
| 微调任务表单和名称校验浏览器验收 | 通过                 |

### 11.4 仍受上游限制

1. 逐请求访问日志仍需要 BFF 审计存储、保留期和隐私策略，当前只展示 AIStack 聚合用量。
2. 发布记录开启、停止、删除和控制台操作需要 AIStack 对应 revision 操作接口。
3. 构建日志需要 AIStack 提供 revision/deployment 日志端点。
4. SSH 地址只在任务详情返回连接信息时才能展示。
5. 标签筛选数据源仍受标签管理接口限制。
6. 模型市场是否恢复独立路由仍需产品确认。
7. 当前登录账户没有 principal ID 时，创建者权限只能展示 owner principal，不能可靠完成前端比较；服务端仍应作为最终授权边界。
