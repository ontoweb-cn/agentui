# 「模型」一级菜单前端设计方案

> 版本：v1.0  
> 日期：2026-12-05  
> 范围：AgentUI 前端信息架构、页面设计、交互设计、接口契约与实施顺序  
> 方案依据：
> - [models-menu-migration-design.md](./models-menu-migration-design.md)
> - [models-menu-migration-design-review.md](./models-menu-migration-design-review.md)

## 1. 文档定位

本文是基于上述迁移方案和评审报告整理出的前端实施设计，不替代后端、AIStack 或 intellect-uid 的专项设计。

本文解决的问题：

1. “模型”一级菜单应该放在哪里。
2. 15 个可见菜单和 17 条路由如何组织。
3. 页面如何根据服务健康、权限和只读策略显示。
4. 每个前端页面需要哪些组件、接口、状态和交互。
5. P0、P1、P2 各自做到什么程度。
6. 如何验收，避免出现入口可见但页面不可用。

## 2. 审核结论

原迁移方案整体方向成立，可以用于前端设计，但实施时需要修正以下问题。

### 2.1 已确认成立的部分

1. 新增独立“模型”一级菜单，不修改原“模型中心”的业务定位。
2. 一级菜单下分为概览、模型服务、GPU 服务三组。
3. 本期不移植模型库或 catalog。
4. 模型广场表示本机或本租户已部署模型，与 AIHub 资产市场不是同一功能。
5. P0 只读，写操作和敏感面延后。
6. 菜单、直连路由和业务请求都必须受服务健康控制。
7. AIStack 代理必须使用段边界白名单，不能使用裸前缀匹配。
8. BFF 只能消费 intellect-uid 的健康结论，不自行探测 AIStack。

### 2.2 需要修正的部分

| 原方案问题 | 影响 | 前端设计修正 |
|---|---|---|
| 迁移方案 §2.3 建议把 `/models` 加入原“模型中心”的 pathMap | `/models` 同时属于新“模型”和旧“模型中心”，顶栏高亮会冲突 | `/models` 只归新“模型”；`/aihub/models/*` 只归原“模型中心” |
| P0b 写“13 个列表页” | 与总路由数不一致 | 总计 14 个列表页；P0a 2 个核心列表，P0b 12 个其余列表 |
| SSH 公钥在 P0 保留菜单，但接口默认关闭 | 用户可能进入后只看到普通 403 | SSH 公钥页面必须使用明确的受限态，不允许在 P0 发起业务请求 |
| 模型广场只写 `/v2/my-models` | 草稿模型无法展示 | P0 按已部署模型和草稿模型两部分聚合，两个接口允许部分成功 |
| “导航只按 service 判定”表述过窄 | 静态部署关闭时仍然可能尝试请求 | 导航条件必须同时包含静态能力和服务健康 |
| 前端状态面板没有说明数据边界 | 容易重复探测或暴露 reason | 状态面板只消费 BFF 健康快照；reason 仅服务端授权后下发 |
| 原方案把 aistack 逻辑路由当作真实 API | 页面接入时容易请求错误端点 | 文档明确区分 AgentUI 页面路由和 AIStack `/v2` 接口 |

## 3. 设计目标

### 3.1 用户体验目标

1. 用户登录后能够从顶栏清楚区分“模型”和“模型中心”。
2. 进入“模型”后能够快速看到模型服务与 GPU 算力概况。
3. 侧栏分组清楚，菜单名称与实际功能一致。
4. 列表页支持搜索、分页、排序、刷新和详情查看。
5. 页面不可用时给出明确原因，不出现空白页或无限加载。
6. 当前版本没有写按钮，避免用户产生“能点但会失败”的预期。

### 3.2 工程目标

1. 新模块与现有 feature manifest 机制一致。
2. 页面、接口、词条和测试集中在独立目录。
3. 不复制 14 份列表页代码。
4. 不直接改动 AIStack 和 AI DevOps 仓库。
5. 所有 AIStack 请求统一经过 BFF。
6. 服务健康、API 错误和权限错误采用统一状态模型。

## 4. 范围与分期

### 4.1 总体范围

| 分组 | 菜单数 | 页面数 |
|---|---:|---:|
| 概览 | 1 | 1 |
| 模型服务可见菜单 | 8 | 8 |
| 模型服务隐藏详情 | 0 | 2 |
| GPU 服务 | 6 | 6 |
| 合计 | 15 | 17 |

### 4.2 P0a

1. 一级菜单和分组侧栏。
2. `/models` 门控。
3. 服务健康 hook。
4. 顶栏服务状态面板。
5. 概览页。
6. 部署与管理列表。
7. GPU 实例列表。
8. 通用页面框架、数据表、加载/空/错/禁用状态。

### 4.3 P0b

1. 模型广场。
2. 路由。
3. 提供商。
4. 基准测试列表。
5. 基准测试详情。
6. 推理后端。
7. 缓存加速列表。
8. 缓存加速详情。
9. 模型文件。
10. 实例类型。
11. 实例模板。
12. 存储。
13. 存储类型。
14. SSH 公钥受限页。

### 4.4 P1

1. 部署启停、重启、删除。
2. GPU 实例创建、启停、删除。
3. 路由、提供商、推理后端、缓存加速 CRUD。
4. 模板、存储、存储类型 CRUD。
5. SSH 公钥读写。
6. 集群只读与字段裁剪。
7. 日志、事件和指标。
8. 写开关和审计联调。

### 4.5 P2

1. 部署五 Tab 表单。
2. PD 模式联动。
3. 调度、性能和高级配置。
4. YAML 导入导出。
5. 基准测试深度详情。
6. 复杂图表和批量操作。

### 4.6 本期不做

1. 模型库或 catalog。
2. 集群拓扑完整展示。
3. K8s proxy。
4. AIStack 用户、组织、认证和 API Key 管理。
5. 直接在前端持有 AIStack 服务账号 Key。
6. 直接在前端探测 AIStack。

## 5. 信息架构

### 5.1 一级菜单

| 属性 | 设计 |
|---|---|
| 名称 | 模型 |
| 路径 | `/models` |
| 图标 | CPU |
| 顺序 | 知识之后、资源之前 |
| 静态能力 | `features.aistack` |
| 身份能力 | `features['intellect-uid']` |
| 服务依赖 | `aistack` |
| 测试标识 | `nav-models` |

### 5.2 顶栏关系

根门户：

```text
首页 / 任务 / 知识 / 模型 / 资源
```

TGC 门户：

```text
首页 / 开发中心 / 应用中心 / 组件中心 / 知识中心 / 模型 / 模型中心
```

职责区分：

| 入口 | 职责 |
|---|---|
| 模型 | AIStack 模型服务、GPU 算力和运行态 |
| 模型中心 | 我的模型、微调、模型管理、模型评估 |
| AIHub `/hub/models` | 可下载或安装的模型资产市场 |

注意：

1. `/models` 只参与“模型”的选中态匹配。
2. `/aihub/models/*` 只参与“模型中心”的选中态匹配。
3. 不能为了让“模型中心”高亮而把 `/models` 放入旧模型中心 pathMap。

### 5.3 侧栏

```text
概览
  概览

模型服务
  部署与管理
  模型广场
  路由
  提供商
  基准测试
  推理后端
  缓存加速
  模型文件

GPU 服务
  GPU 实例
  实例类型
  实例模板
  存储
  存储类型
  SSH 公钥
```

交互要求：

1. 桌面端默认展开。
2. 支持收起。
3. 收起后只显示图标，分组标题隐藏，但通过分隔线保留组间层次。
4. 当前路由使用最长路径前缀匹配。
5. 详情页保持所属列表菜单高亮。
6. 手机端只显示图标栏。

## 6. 路由设计

| 分组 | 菜单 | 路由 | 是否可见 |
|---|---|---|---|
| 概览 | 概览 | `/models/overview` | 是 |
| 模型服务 | 部署与管理 | `/models/service/deployments` | 是 |
| 模型服务 | 模型广场 | `/models/service/market` | 是 |
| 模型服务 | 路由 | `/models/service/routes` | 是 |
| 模型服务 | 提供商 | `/models/service/providers` | 是 |
| 模型服务 | 基准测试 | `/models/service/benchmark` | 是 |
| 模型服务 | 基准测试详情 | `/models/service/benchmark/:id` | 否 |
| 模型服务 | 推理后端 | `/models/service/backends` | 是 |
| 模型服务 | 缓存加速 | `/models/service/kv-cache` | 是 |
| 模型服务 | 缓存详情 | `/models/service/kv-cache/:id` | 否 |
| 模型服务 | 模型文件 | `/models/service/modelfiles` | 是 |
| GPU 服务 | GPU 实例 | `/models/gpu/instances` | 是 |
| GPU 服务 | 实例类型 | `/models/gpu/instance-types` | 是 |
| GPU 服务 | 实例模板 | `/models/gpu/templates` | 是 |
| GPU 服务 | 存储 | `/models/gpu/storage` | 是 |
| GPU 服务 | 存储类型 | `/models/gpu/storage-types` | 是 |
| GPU 服务 | SSH 公钥 | `/models/gpu/public-keys` | 是 |

路由行为：

1. 访问 `/models` 自动重定向到 `/models/overview`。
2. 所有 `/models/*` 都要求登录。
3. 根路由先判断静态能力和服务健康。
4. 门控失败时不渲染侧栏和业务页面。

## 7. 前端模块结构

新模块归属：

```text
src/ee/features/models/
```

建议结构：

```text
models/
├── manifest.ts
├── layout.tsx
├── gate.tsx
├── types.ts
├── resource-config.ts
├── api/
│   ├── client.ts
│   ├── overview.ts
│   ├── deployments.ts
│   ├── market.ts
│   └── gpu.ts
├── components/
│   ├── page-frame.tsx
│   ├── data-table.tsx
│   ├── status-badge.tsx
│   ├── section-state.tsx
│   ├── summary-metric.tsx
│   └── detail-sheet.tsx
├── pages/
│   ├── overview.tsx
│   ├── deployments.tsx
│   ├── market.tsx
│   ├── routes.tsx
│   ├── providers.tsx
│   ├── benchmark-list.tsx
│   ├── benchmark-detail.tsx
│   ├── backends.tsx
│   ├── kv-cache-list.tsx
│   ├── kv-cache-detail.tsx
│   ├── files.tsx
│   ├── gpu-instances.tsx
│   ├── instance-types.tsx
│   ├── templates.tsx
│   ├── storage.tsx
│   ├── storage-types.tsx
│   └── public-keys.tsx
├── locales/
│   ├── zh.ts
│   └── en.ts
└── __tests__/
```

归属理由：

1. 与当前 feature manifest 自动发现机制一致。
2. 与 AIHub、知识图谱和 TGC 模块边界一致。
3. 避免污染通用页面目录。
4. 后续 P1 写操作只扩展本模块，不影响其他功能。

## 8. 页面布局设计

### 8.1 整体结构

页面使用现有应用顶栏和 Hub 两栏结构：

```text
应用顶栏
├── 全局导航
├── 服务状态
└── 用户区

模型页面
├── 左侧模型侧栏
└── 右侧内容区
    ├── 页头
    ├── 筛选和二操作
    ├── 数据区
    └── 分页
```

### 8.2 页头

包含：

1. 页面标题。
2. 简短说明。
3. 刷新按钮。
4. P1 写操作按钮位置。

约束：

1. 标题不使用营销式大字号。
2. 按钮使用图标或图标加文字。
3. P0 只保留刷新。
4. 所有按钮尺寸固定，动态加载不能挤压布局。

### 8.3 内容区

1. 使用全宽内容区，不把整页放进装饰性卡片。
2. 只有重复行、弹层和独立工具区使用卡片或边框。
3. 表格支持横向滚动。
4. 文本超长时截断并提供 title。
5. 空态、错态和禁用态保持相同最小高度，避免布局跳动。

### 8.4 响应式

| 视口 | 行为 |
|---|---|
| 桌面 | 303px 侧栏 + 内容区 |
| 中等宽度 | 可折叠侧栏 + 可横向滚动表格 |
| 手机 | 64px 图标栏；筛选控件换行 |

移动端要求：

1. 页头操作换行。
2. 搜索框占满可用宽度。
3. 分页按钮不压缩。
4. 表格允许横向滚动。
5. 文本和按钮不得重叠。

## 9. 门控设计

### 9.1 判定公式

```text
菜单可见 =
  features.aistack === true
  && features['intellect-uid'] === true
  && serviceHealth('aistack').usable === true
```

服务可用：

```text
healthy
or degraded
or (unknown and stale)
```

### 9.2 前端状态机

| 状态 | 菜单 | 直连页面 | 业务请求 |
|---|---|---|---|
| features 加载中 | 暂不显示 | 加载态 | 不请求 |
| 静态能力关闭 | 隐藏 | 禁用态 | 不请求 |
| uid 能力关闭 | 隐藏 | 禁用态 | 不请求 |
| 健康结果未知 | 隐藏 | 不可用态 | 不请求 |
| unhealthy | 隐藏 | 不可用态 | 不请求 |
| degraded | 显示并标黄 | 页面可用并提示 | 允许 |
| stale | 显示并标黄 | 页面可用并提示 | 允许 |
| healthy | 显示 | 正常 | 允许 |

### 9.3 交互要求

1. 健康检查首次返回前不显示服务菜单，避免闪现。
2. 页面门控失败不发起业务接口请求。
3. 恢复健康后自动重新显示，不要求刷新页面。
4. 不透传上游异常堆栈。
5. 前端明确区分“能力关闭”“服务不可用”“接口无权限”。

## 10. 服务健康面板

### 10.1 顶栏入口

右侧服务状态按钮：

1. 绿色：全部健康。
2. 黄色：存在 degraded、stale 或部分异常。
3. 灰色：未知或整体请求失败。
4. 使用图标按钮，并提供 tooltip 和 aria-label。

### 10.2 Sheet 内容

展示：

1. 服务名。
2. 状态。
3. 时延。
4. 最近检测时间。
5. 下次检测时间。
6. degraded、stale 标记。
7. 管理员可见的 reason。
8. 手动重新检测按钮。

### 10.3 数据边界

1. 前端只读取 BFF 健康快照。
2. 前端不直接访问 UID 健康 API。
3. 前端不持有 UID Service Token。
4. reason 只在服务端确认管理员后下发。
5. 手动刷新按租户和用户限流。

## 11. 接口与数据层设计

### 11.1 请求链路

```text
页面
  ↓
models API client
  ↓
/api/bff/aistack/v2/*
  ↓
AgentUI BFF
  ↓
AIStack /v2/*
```

推理：

```text
页面
  ↓
/api/bff/aistack/v1/chat/completions
  ↓
AIStack /v1/chat/completions
```

### 11.2 页面与接口

| 页面 | 接口 |
|---|---|
| 概览 | `/v2/dashboard`、`/v2/dashboard/usage/stats` |
| 部署与管理 | `/v2/models`、`/v2/models/{id}` |
| 模型广场 | `/v2/my-models`、`/v2/draft-models` |
| 路由 | `/v2/model-routes` |
| 提供商 | `/v2/model-providers` |
| 基准测试 | `/v2/benchmarks`、`/v2/benchmarks/{id}` |
| 推理后端 | `/v2/inference-backends` |
| 缓存加速 | `/v2/cache-services`、`/v2/cache-services/{id}` |
| 模型文件 | `/v2/model-files` |
| GPU 实例 | `/v2/gpu-instances` |
| 实例类型 | `/v2/gpu-instance-types/aggregated` |
| 实例模板 | `/v2/gpu-instance-templates` |
| 存储 | `/v2/gpu-instance-persistent-volumes` |
| 存储类型 | `/v2/gpu-instance-persistent-volume-types` |
| SSH 公钥 | `/v2/gpu-instance-ssh-public-keys`，P0 不请求 |

### 11.3 分页参数

默认：

```text
page=1
perPage=20
search=<keyword>
sort_by=<field>
order=asc|desc
```

接口适配层负责兼容：

1. `page` 或 `page_size`。
2. `perPage` 或 `per_page`。
3. `items`、`models`、`data.items`、`data.models`。
4. `pagination.page`、`pagination.perPage`、`pagination.total`。

### 11.4 错误模型

前端统一错误：

```ts
interface ModelsApiError {
  status: number;
  code?: string;
  message: string;
}
```

页面映射：

| HTTP | 页面表现 |
|---|---|
| 401 | 跳转登录 |
| 403 | 无权限或功能关闭 |
| 404 | 资源不存在或接口未接入 |
| 429 | 请求过于频繁 |
| 503 | 服务暂不可用 |
| 其他 5xx | 服务异常 |

### 11.5 查询和刷新

1. 列表页默认不自动轮询。
2. 刷新按钮触发人工刷新。
3. 服务健康 30 秒轮询。
4. 存在异常时 10 秒轮询。
5. 窗口重新聚焦时刷新健康状态。
6. 列表切换分页或搜索条件时取消旧查询。

## 12. 页面详细设计

### 12.1 概览

顶部摘要指标：

1. 集群数。
2. 节点数。
3. GPU 数。
4. 模型数。
5. 实例数。

中部：

1. 模型用量排行。
2. 活跃部署摘要。

交互：

1. 刷新同时更新三个区域。
2. 概览接口失败显示整块错误态。
3. 用量接口失败只影响用量区域。
4. 活跃部署失败只影响部署摘要。
5. 数值缺失显示 `-`，不能伪造为 0 以外的数据。

### 12.2 部署与管理

P0：

1. 表格展示名称、ID、状态、副本数、更新时间。
2. 支持搜索、分页、客户端排序。
3. 行点击打开只读详情 Sheet。
4. 不显示创建、编辑、删除、重启按钮。

P1：

1. 增加表格和卡片双视图。
2. 增加启停、重启、删除。
3. 增加实例、日志和导出入口。

### 12.3 模型广场

定位：

1. 本机或当前租户已部署模型。
2. 不是 AIHub 下载市场。
3. 不是平台模型目录。

数据来源：

1. 已部署模型。
2. 草稿模型。

交互：

1. 默认显示已部署模型。
2. 使用 Tabs 或分段控件切换草稿。
3. 一个接口失败时另一个区域仍可展示。
4. 显示来源、状态、规格和更新时间。
5. P1 增加部署和体验入口。

### 12.4 路由

展示：

1. 名称。
2. 访问策略。
3. 状态。
4. 目标数量。
5. 更新时间。

P0 仅查看，不提供上下架操作。

### 12.5 提供商

展示：

1. 名称。
2. 提供商类型。
3. 接入地址。
4. 模型数量。
5. 更新时间。

P0 不展示密钥内容，不提供连接测试和编辑。

### 12.6 基准测试

列表展示：

1. 名称。
2. 配置。
3. 状态。
4. 创建时间。

详情展示：

1. 任务信息。
2. 指标摘要。
3. 原始结果。
4. 失败原因。

P0 使用只读详情，不做复杂图表。

### 12.7 推理后端

展示：

1. 名称。
2. 后端类型。
3. 状态。
4. 更新时间。

P0 不提供 YAML 导入和编辑。

### 12.8 缓存加速

列表：

1. 名称。
2. 提供商。
3. 状态。
4. 更新时间。

详情：

1. 基本信息。
2. 提供商配置。
3. 原始字段。

### 12.9 模型文件

展示：

1. 名称。
2. 来源。
3. 状态。
4. 大小。
5. 更新时间。

P0 不提供上传、下载和删除。

### 12.10 GPU 实例

展示：

1. 名称。
2. 实例类型。
3. cluster ID。
4. 状态。
5. 更新时间。

P0 不显示集群名称，因为集群接口未开放。不能擅自调用 `/v2/clusters`。

### 12.11 实例类型

展示：

1. 名称。
2. 加速卡。
3. 显存。
4. 状态。
5. 来源。

P0 只读，不提供创建和删除。

### 12.12 实例模板

展示：

1. 名称。
2. 镜像。
3. 更新时间。

P0 只读。

### 12.13 存储和存储类型

存储展示：

1. 名称。
2. 存储类型。
3. 容量。
4. 状态。

存储类型展示：

1. 名称。
2. 提供商。
3. 更新时间。

P0 只读。

### 12.14 SSH 公钥

P0 设计为受限入口：

1. 页面可以出现在侧栏。
2. 页面加载时不请求敏感接口。
3. 不展示公钥明文。
4. 明确显示“敏感能力尚未开放”。
5. P1 完成角色、字段裁剪和审计后才能请求接口。

## 13. 通用组件契约

### 13.1 ModelsPageFrame

职责：

1. 页头标题和说明。
2. 刷新操作。
3. 内容插槽。

约束：

1. 不负责接口。
2. 不负责权限。
3. 不把整个页面包成浮动卡片。

### 13.2 ModelsSectionState

类型：

```text
loading
empty
error
disabled
restricted
```

要求：

1. 每种状态有固定图标和语义。
2. 错误状态使用 `role="alert"`。
3. 禁用和加载状态使用状态区域。
4. 操作按钮由调用方传入。

### 13.3 ModelsDataTable

输入：

1. 行数据。
2. 列定义。
3. 空态文案。
4. 行点击回调。

能力：

1. 客户端排序。
2. 状态徽标。
3. 超长文本截断。
4. 横向滚动。
5. 稳定的列宽。

### 13.4 ModelsStatusBadge

状态分类：

1. healthy、ready、running、active、succeeded。
2. pending、starting、queued、degraded、unknown。
3. failed、error、unhealthy、stopped。

未知状态使用中性样式，不伪造成功。

### 13.5 Detail Sheet

1. 从右侧打开。
2. 展示只读字段。
3. P0 使用格式化 JSON。
4. P1 根据资源类型替换为专用详情布局。
5. 关闭后清理选中项。

## 14. i18n 设计

模块词条：

```text
src/ee/features/models/locales/zh.ts
src/ee/features/models/locales/en.ts
```

命名空间：

```text
translation
```

词条前缀：

```text
models.*
```

原因：

1. 当前 feature loader 会把模块词条合并到 `translation`。
2. 页面应使用默认 `useTranslation()`。
3. 不应使用独立 `models` 命名空间，否则容易显示裸 key。

最低词条：

1. 导航。
2. 分组。
3. 页面标题和说明。
4. 字段名。
5. 加载、错误、空态、禁用态。
6. 服务状态。
7. 分页和操作。

## 15. 权限与安全设计

### 15.1 P0 前端权限

1. 所有业务页面只读。
2. 不显示写按钮。
3. 不实现“看起来能点但后端必失败”的控件。
4. 敏感页面显示受限态。
5. 角色信息不用于伪造 AIStack 权限。

### 15.2 既有模型中心权限

原模型中心继续使用现有前端权限矩阵：

1. `member` 具有原 `admin` 的前端能力。
2. `viewer` 具有原 `member` 的只读能力。
3. `viewer` 不能进入模型管理。

该矩阵只适用于既有模型中心，不替代 AIStack 后端授权。

### 15.3 服务端安全

1. AIStack Key 只在 BFF。
2. 浏览器 Cookie 和 Authorization 不透传。
3. 白名单使用段边界。
4. 默认禁止管理写操作。
5. 默认禁止敏感读。
6. reason 只向管理员显示。
7. 日志不记录 API Key。

## 16. 异常与边界处理

| 场景 | 前端行为 |
|---|---|
| 未登录 | AuthWrapper 跳登录 |
| 静态能力关闭 | 显示功能未启用 |
| UID 健康不可用 | 不显示模型菜单 |
| AIStack unhealthy | 隐藏菜单，直连显示不可用 |
| degraded | 保留菜单，顶部标黄 |
| stale | 保留菜单，显示结果过期 |
| 列表 403 | 显示无权限 |
| 列表 404 | 显示接口未接入 |
| 列表 503 | 显示服务不可用 |
| 部分概览接口失败 | 只有对应区域显示错误 |
| 高风险敏感页 | P0 不请求接口 |
| 空返回 | 显示空态 |
| 字段缺失 | 显示 `-` |

## 17. 测试设计

### 17.1 单元测试

1. 路由数量为 17。
2. manifest 注册正确。
3. 菜单顺序和分组正确。
4. 服务健康产生正确菜单可见性。
5. 权限矩阵回归。
6. API 分页归一化。
7. 错误结构和错误码。
8. i18n key 完整。

### 17.2 组件测试

1. 门控四态。
2. 服务状态面板。
3. 表格空态和错误态。
4. 行点击打开详情。
5. SSH 公钥受限态。
6. 移动端不出现文本重叠。

### 17.3 BFF 测试

1. 路径段边界。
2. 路径穿越和编码绕过。
3. 写操作默认 403。
4. 推理 POST 保留。
5. 敏感读默认 403。
6. 空名单健康查询。
7. 健康缓存按名称集合隔离。
8. stale 和 degraded。
9. reason 权限。
10. 刷新限流。

### 17.4 验收命令

```powershell
npm run type-check
npm run lint
npx jest --runInBand --forceExit
npm run build

cd bff
npm run type-check
npm test
npm run build
```

## 18. 验收标准

### 18.1 P0a

1. 登录且所有门控通过后显示“模型”菜单。
2. 服务不可用时菜单消失。
3. 直连 `/models` 显示正确禁用态。
4. 侧栏三分组正确。
5. 概览、部署列表和 GPU 列表可打开。
6. 分页、搜索、排序和刷新正常。
7. 不发起未授权写请求。

### 18.2 P0b

1. 其余列表页可打开。
2. 空、错、加载、禁用和受限状态齐全。
3. SSH 公钥页 P0 不请求敏感接口。
4. 页面没有 console error。
5. 1440px 和移动端布局无重叠。

### 18.3 安全验收

1. `/v2/models-evil` 被拒绝。
2. 编码路径穿越被拒绝。
3. 非推理写请求默认返回 403。
4. SSH 公钥接口默认返回 403。
5. 浏览器无法获得 AIStack 服务账号 Key。
6. reason 只向管理员返回。

## 19. 外部依赖

### 19.1 AIStack

1. 管理接口可用。
2. 服务账号具备所需只读权限。
3. `/v1/models` 和 `/v1/chat/completions` 保持兼容。

当前服务账号只有推理模型读取权限，管理接口返回 403。前端设计和代码可以完成，但管理数据展示必须等待有效管理权限。

### 19.2 intellect-uid

必须提供：

1. `/api/system/services`。
2. `aistack` 注册项。
3. `status`、`reason`、`degraded`、`stale` 字段。
4. Service Token 双值轮换。
5. 健康探测日志。

### 19.3 AgentUI BFF

必须配置：

```env
INTELLECT_UID_ENABLED=true
UID_AUTH_MODE=gateway
UID_BASE_URL=<uid endpoint>
UID_SERVICE_TOKEN=<service token>
AISTACK_ENABLED=true
AISTACK_BASE_URL=<aistack endpoint>
AISTACK_API_KEY=<management capable key>
AISTACK_ALLOW_WRITE=false
AISTACK_ALLOW_SENSITIVE=false
```

## 20. 实施顺序

### 第一步：共享骨架

1. 路由常量。
2. NavItem service 字段。
3. HubLayout 分组。
4. 模型 manifest。
5. 模型 layout。
6. 模型 gate。

### 第二步：健康链路

1. BFF UID 健康客户端。
2. 健康路由。
3. useServiceHealth。
4. 导航过滤。
5. 服务状态面板。

### 第三步：AIStack 安全代理

1. 段边界白名单。
2. 写开关。
3. 敏感域开关。
4. 超时分级。
5. 测试。

### 第四步：P0a

1. 通用组件。
2. 概览。
3. 部署列表。
4. GPU 实例列表。

### 第五步：P0b

1. 12 个其余只读列表或详情。
2. SSH 受限态。
3. i18n 补齐。

### 第六步：验收

1. 类型检查。
2. 单测。
3. 构建。
4. 浏览器视觉检查。
5. 真实接口联调。

## 21. 风险与应对

| 风险 | 应对 |
|---|---|
| AIStack 管理 Key 无权限 | 页面完整显示错误态，不能伪造数据 |
| UID 未配置导致入口隐藏 | 提交流程中明确配置前置条件 |
| 健康 API 误报 | 使用 stale、degraded 和 reason 可视化 |
| 接口结构变化 | 在 API 适配层集中归一化 |
| 写操作误开放 | 默认关闭并加 BFF 测试 |
| 敏感字段泄露 | P0 不开放，P1 前完成字段裁剪 |
| 双模型入口混淆 | 前端文案和 pathMap 严格区分 |
| i18n 裸 key | 使用默认 translation 命名空间并测试 |
| 移动端工具栏拥挤 | 换行和横向滚动，不使用过小字体 |
| 旧模型中心回归 | 保留现有权限矩阵和测试 |

## 22. 设计结论

本设计采用“新模型菜单独立、旧模型中心保留、AIHub 资产市场不变”的三入口结构。

前端 P0 以只读、可诊断和 fail-closed 为核心：

1. 静态能力和服务健康共同决定入口。
2. 服务不可用时零业务请求。
3. 管理页面使用统一框架和状态组件。
4. AIStack 写操作和敏感面默认关闭。
5. 真实数据接入取决于 AIStack 管理权限和 intellect-uid 健康配置。

后续 P1、P2 只能在本设计的信息架构和权限边界内扩展，不能通过新增伪角色或前端隐藏来替代后端授权。
