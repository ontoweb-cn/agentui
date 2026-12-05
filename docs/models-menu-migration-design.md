# AgentUI「模型」一级菜单设计方案（v0.8）

> 目标：在 AgentUI 新增一级菜单「模型」，移植 intellect-aistack-ui 的「概览 / 模型服务 / GPU 服务」三个模块及其子模块，信息架构参考 aistack-ui，视觉与组件按 AgentUI 风格重构。
>
> 版本：v0.8（新增 uid 对接要求与跨仓文档） · 日期：2026-12-05 · 评审记录：[models-menu-migration-design-review.md](./models-menu-migration-design-review.md) · uid 对接文档：`intellect-uid/docs/analysis/2026-12-05-agentui-service-health-integration.md`

## 变更记录

| 版本 | 变更 |
|---|---|
| v0.1 | 初稿：信息架构、组件重建映射、代码结构、分期 |
| v0.2 | ①**模型库（catalog）暂不移植**，后续单独评估与 AIHUB 的重叠；②明确「模型广场 = 本机/本租户已部署模型」，与 AIHUB 无功能重叠，保留；③代理白名单改为「域 × 方法 × 角色」模型，修正 `/v2/usage` 误标；④补齐段边界匹配、K8s proxy 结构化规则、读超时改造、能力关闭 404 语义、大对象通道；⑤P0 拆为 P0a/P0b，角色门控明确「P0 不引入伪角色」；⑥补类型归一、轮询并发、图表令牌、测试口径、多租户与子路径部署 |
| v0.3 | ①门控升级为「`INTELLECT_UID_ENABLED` 为 true **且** intellect-aistack 服务健康」双条件，`features.aistack` 叠加运行时探测；②新增 §5.7 健康探测设计（探针端点、周期、滞回、恢复、审计）；③新增 §5.8 k8s 环境服务地址清单（实测 service/namespace/port/base_path/NodePort/公网口径）；④补 P0a 探测与清单任务、D12/D13 决策、风险与台账 |
| v0.4 | ①健康探测**下沉至 intellect-uid**：uid 实现探测循环并对外提供 `GET /api/system/services`，agentui BFF 只消费结论（不再自带探测）；②新增 uid 侧 API 契约、鉴权（Service Token / 断言）、实现落点与单测要求；③BFF 消费层（`uid-service-health.ts`）与双层缓存；④k8s 清单拆为「uid→aistack 探测链路」与「agentui→uid 结论链路」，NetworkPolicy 相应调整为两条；⑤更新 D12-D15、风险、台账 |
| v0.5 | ①探测范围从 aistack 扩展为**多服务注册表**（aistack / kb-app / rag / aidevops / uid / mem …）；②uid 发布**一组健康 API**（批量 / 单服务 / 聚合 / SSE 预留）；③agentui BFF 增加前端专用 `service-health` API 组；④**前端参与判定**：`useServiceHealth` 轮询 + 导航按 `service` 依赖过滤 + 状态灯/服务状态面板 + 页面 `ServiceGate` 降级；⑤补全各服务 k8s 地址与健康端点清单；⑥新增 D16-D19 |
| v0.6 | ①**移除 cognitive-wargame**（不纳入探测与导航）；②**intellect-rag 只探 Go 版**（`rag-go`），不再探测 Python API；③新增 **KB 统一探针迁移设计**（现状直探 kb-app/dsl/mem/rag，后续切 KB-APP 聚合探针，保留 `components` 子结构与影子对比）；④补 dsl-service（`8099 /healthz`）地址；⑤新增 D20-D23 与「Python 版仍在服务」风险 |
| v0.7 | 合并第二轮评审 7 项阻断：①删除 Prometheus 指标承诺（P0 日志 + `/status`）；②注册表定为 YAML 并新增 `gopkg.in/yaml.v3`、删除 JSON env 双轨；③`serviceTokenAuth` 中间件（常量时间/双值轮换/仅 `/api/system/*`/审计）；④前端落点明确到 `global-navbar`/`collectNav`/`NavItem.service` 与两个测试文件；⑤导航改为**单一判定源**（只看 `service-health`）；⑥`unknown` 90s 宽限 + `stale`；⑦失败分类 `dns_error`/`tls_error` + `degraded`；新增 D24-D28 与风险 18-19 |
| v0.8 | 新增 §5.12「对 intellect-uid 的接口要求（UID-R-01～R-10）」并抽取为跨仓对接文档 `intellect-uid/docs/analysis/2026-12-05-agentui-service-health-integration.md`（API 契约、注册表 Schema、状态机、鉴权、配置、部署、验收 DoD、待确认事项） |

---

## 0. 结论摘要（TL;DR）

1. **功能级重建，不做代码级移植**。aistack-ui 是 Umi Max + antd 6 + `@gpustack/core-ui` + echarts + LESS；AgentUI 是 Vite + React Router 7 + shadcn/ui + Tailwind + TanStack Query + `@antv/g2`。`@gpustack/core-ui`（SealTable / FilterBar / PageTools / NoResult / GaugeChart / IconFont）绑定 antd，重写成本低于适配成本。
2. **数据通道已存在但边界不够**：`bff/src/routes/aistack.ts` 已提供同源代理（服务账号 Key、熔断、审计、流式透传）；`features.aistack` 由 `AISTACK_ENABLED` + 配置完整性判定（`bff/src/services/features.ts:71-77`），能力关闭时 gate 返回 **404 `FEATURE_DISABLED`**（`bff/src/middleware/aistack-gate.ts:42-49`）。现有白名单只覆盖模型服务域，且是裸前缀匹配、固定 60s 硬超时——三处必须先改。
3. **菜单门控为双条件 + 探测下沉 + 前端参与**：`INTELLECT_UID_ENABLED` 为 true（未显式置 false）**且** 依赖服务健康，「模型」菜单才出现。健康探测由 **intellect-uid 统一实现**（服务注册表 + 后台探测 + 结论缓存；范围为 `aistack`、`kb` 组（`rag-go`/`app`/`dsl`/`mem`）、`aidevops`、`uid`；**不含 wargame 与 Python 版 rag**），并发布**一组健康 API**；agentui BFF 提供前端 `service-health` API；**前端以 `useServiceHealth` 作为导航可见性的唯一判定源**（`features` 仅表示部署启用/配置完整），`unknown` 有 90s 宽限避免 uid 重启导致入口整体消失。地址与清单见 §5.8，注册表与 API 组见 §5.9，前端交互见 §5.10，KB 统一探针迁移见 §5.11。
4. **范围调整**：一级「模型」下共 **15 个可见菜单 / 17 条路由**（含 2 个详情路由）。**模型库（catalog，`/model-sets`）本期不移植**；模型广场保留（本机部署模型，非资产市场）。
5. **授权策略**：P0/P1 一律**只读**（`AISTACK_ALLOW_WRITE=false`），前端隐藏全部写按钮；不引入「伪角色」。`/v2/clusters`、SSH 公钥、K8s proxy 属敏感面，P0 **不开放**，随角色来源定论与 P1 一起开放。
6. **代码归属**：`src/ee/features/models/`（私有集成，符合 ee overlay 约定）。
7. **分期**：P0a 骨架 + 健康探测 + 概览 + 两张核心列表；P0b 其余只读页；P1 生命周期操作与敏感面开放；P2 部署五 Tab 表单、基准测试详情、YAML 导入导出。

---

## 1. 调研基线

### 1.1 技术栈差异（影响：全部 UI 需重建）

| 维度 | intellect-aistack-ui | agentui | 影响 |
|---|---|---|---|
| 框架 | Umi Max 4（hash 路由） | Vite + React Router 7 | 路由重写为 `RouteObject` |
| 组件库 | antd 6 + `@gpustack/core-ui@^1.1.29` | shadcn/ui（锁定）+ 自有组件 | 全部重建 |
| 样式 | LESS + antd token + styled-components | Tailwind 3 + CSS 变量语义 token | token 映射 |
| 表格 | `SealTable` | `@tanstack/react-table` + shadcn Table | 自建 DataTable |
| 表单 | antd Form | react-hook-form + zod | 重写 schema |
| 弹窗 | Modal / Drawer | Dialog / Sheet | 交互重设计 |
| 图表 | echarts 5 | `@antv/g2` 5（已有） | 新建图表封装 |
| 请求 | jotai + `useTableFetch` | TanStack Query | query key 工厂 + 轮询 |
| 图标 | iconfont | lucide-react | 逐图标映射 |
| 权限 | umi `access.ts` | BFF `features` 开关 | 语义重定义 |

### 1.2 移植源清单

菜单定义：`intellect-aistack-ui/config/routes.ts:104-298`；中文词条：`src/locales/zh-CN/menu.ts`。

**概览**（`/dashboard`，单页四段式）
资源概览 5 指标卡（集群/节点/GPU/部署/实例）→ 系统负载（集群下拉 + CPU/RAM/GPU/VRAM 趋势 + 4 仪表盘）→ 用量（近 30 天按模型/按用户 Token 排行）→ 活跃部署表。

**模型服务**（aistack 9 个子页，本期移植 8 个）
部署与管理（ModelView/InstanceView 双视图）、模型广场、路由、提供商、基准测试（列表+详情）、推理后端、缓存加速（列表+详情）、模型文件；**模型库（catalog）本期不移植**。

**GPU 服务**（6 个子页）
GPU 实例（创建/编辑/启停/批量/日志/事件/指标轮询/SSH 连接信息）、实例类型、实例模板、存储（PV）、存储类型、SSH 公钥。

### 1.3 AgentUI 接入点

- 一级菜单：`src/layouts/components/global-navbar.tsx` ← `collectNav()`（`src/features/_registry.ts`）← 各 `manifest.nav[]`；现有 `feature` 字段为静态能力开关（缺省 false 隐藏），v0.7 起新增 `service` 字段，导航可见性由前端 `service-health` 判定（单一判定源，§5.10）。
- 路由：`manifest.routes` 经 `routes.tsx` 的 `collectRoutes()` 合并、懒加载、套 `AuthWrapper`。
- 二/三级菜单：现无全局机制。`/portal` 用横向 pill，`hub` 用 `HubLayout` 左侧栏 —— 后者最贴合本需求。
- 路径冲突核查：`/models` 未被占用；`Routes.Model='/model'` 是「设置 → 模型偏好」。

### 1.4 已有代理的能力与缺口（源码级）

已具备（`bff/src/routes/aistack.ts`）
- 路径白名单 + 服务账号 Key 注入（宿主 Cookie/Authorization 不透传，`:412`）
- 2s 连接超时 / **60s 固定读超时**（`:422-429`）
- 按租户熔断（3 次失败 / 30s 冷却，503 + `Retry-After`）
- 请求体上限 10MB（`:39`、`:350-360`）、路径穿越防护、访问审计、流式透传

**部署事实（k8s，已核对清单与后端代码）**
- Service `aistack-server`（namespace `aistack-system`），type **NodePort**，`port: 80 → targetPort: http`，`nodePort: 31826`（`deploy/kubernetes/aistack/base/server.yaml:33-57`）。
- 后端原生子路径：`GPUSTACK_BASE_PATH=/aistack`（`overlays/kustomization.yaml`），公开面挂 `/aistack`，**探针在 origin 根路径双挂**。
- 探针：`GET /healthz`、`GET /readyz`，均返回纯文本 `ok`，且**不校验数据库/网关**（`gpustack/routes/probes.py:7-18`）；公网 `/aistack/readyz` 为 404（探针不经 Ingress）。
- 对外地址：`GPUSTACK_SERVER_EXTERNAL_URL=https://ai.wust.edu.cn/aistack`。

**uid 侧事实（现状）**
- intellect-uid 为 Go 服务（`internal/api/server.go`，`net/http` mux + `slog`），已有 `/healthz`、`/readyz`，但**尚无对外服务健康查询接口**。
- 鉴权双模式：`static`（`X-API-Key`/`X-App-Key`）与 `gateway`（网关 Ed25519 断言 `X-UID-Assertion`）；生产为 gateway（`UID_AUTH_MODE=gateway`）。
- agentui BFF 已有 `UID_BASE_URL=http://intellect-uid:8099` 与断言签名能力（`services/uid-assertion.ts`），新增「读取健康结论」调用可复用同一通道。
- 结论：探测逻辑放 uid 合理（uid 是身份与门户底座、已在 `intellect` 命名空间内）；agentui 仍保留 agentui→aistack 的业务代理访问，但**健康探测不再由 agentui 发起**。

缺口（本方案需闭合）

| 缺口 | 证据 | 影响 |
|---|---|---|
| 白名单仅模型域 | `:45-61` | 概览/GPU 服务全部 404 |
| 裸前缀匹配 | `:75-80` | `/v2/modelsX` 也会放行 |
| 固定 60s 读超时 | `:422-429` | 日志下载/流式跟随必然中断 |
| 无写方法管控 | 全文 | 任何登录用户 = 管理员 |
| 无域级敏感面划分 | 头部注释 `:11-14` | clusters/SSH 公钥/K8s proxy 无差别开放即越权 |
| 子路径部署前缀未覆盖 | `:31` 仅 `/api/bff/aistack`、`/aistack` | `/tgc/api/bff/aistack/*` 会 404 |

### 1.5 不可直接复用的资产

`SealTable`（分页/sort/空态/列宽策略）、`FilterBar`、`PageTools`、`NoResult`、`GaugeChart`、`AutoTooltip`、`IconFont` 均绑定 antd 语义，重写优于适配。

后端契约形态：分页 `page/perPage` + `{items,total}`（部分 `{items,pagination}`），错误体为 FastAPI `{detail}` 或 `{error.message}`，与 AgentUI `{code,message,data}` 信封不同 —— 不能套 `registerNextServer`。

---

## 2. 信息架构设计

### 2.1 一级菜单

| 属性 | 取值 |
|---|---|
| 菜单名 | 模型 |
| 路径 | `/models` |
| 图标 | `LucideCpu` |
| 门控 | `feature: 'aistack'` ∧ `service: 'aistack'`（= uid 开关为 true ∧ 代理配置完整 ∧ 前端轮询到 aistack 健康；见 §5.7/§5.10） |
| 排序 | `order: 105`（知识 100 之后、资源 110 之前） |
| pathMap | `['/models']` |
| testId | `nav-models` |

> 范围说明：一级菜单名沿用需求「模型」，但内容覆盖「模型服务 + GPU 算力 + 概览」。侧栏以「概览 / 模型服务 / GPU 服务」三个分组消歧，页头副标题写明「模型服务与 GPU 算力」。

### 2.2 路由表（15 个可见菜单 / 17 条路由）

| 二级（分组） | 三级（菜单） | AgentUI 路由 | aistack 路由 |
|---|---|---|---|
| 概览 | 概览 | `/models/overview` | `/dashboard` |
| 模型服务 | 部署与管理 | `/models/service/deployments` | `/models/deployments` |
| 模型服务 | 模型广场 | `/models/service/market` | `/models/user-models` |
| 模型服务 | 路由 | `/models/service/routes` | `/models/routes` |
| 模型服务 | 提供商 | `/models/service/providers` | `/models/providers` |
| 模型服务 | 基准测试 | `/models/service/benchmark` | `/models/benchmark` |
| 模型服务 | 基准测试详情（隐藏） | `/models/service/benchmark/:id` | `/models/benchmark/detail` |
| 模型服务 | 推理后端 | `/models/service/backends` | `/models/backends` |
| 模型服务 | 缓存加速 | `/models/service/kv-cache` | `/models/kv-cache` |
| 模型服务 | 缓存加速详情（隐藏） | `/models/service/kv-cache/:id` | `/models/kv-cache/detail` |
| 模型服务 | 模型文件 | `/models/service/modelfiles` | `/models/modelfiles` |
| GPU 服务 | GPU 实例 | `/models/gpu/instances` | `/gpu-service/instances` |
| GPU 服务 | 实例类型 | `/models/gpu/instance-types` | `/gpu-service/instance-types` |
| GPU 服务 | 实例模板 | `/models/gpu/templates` | `/gpu-service/templates` |
| GPU 服务 | 存储 | `/models/gpu/storage` | `/gpu-service/storage` |
| GPU 服务 | 存储类型 | `/models/gpu/storage-types` | `/gpu-service/storage-types` |
| GPU 服务 | SSH 公钥 | `/models/gpu/public-keys` | `/gpu-service/public-keys` |

**延后项（本期不做）**

| 菜单 | aistack 路由 | 接口 | 原因 |
|---|---|---|---|
| 模型库 / 模型目录 | `/models/catalog` | `/v2/model-sets`、`/v2/model-sets/{id}/specs`、`/v2/model-evaluations` | 与 AIHUB 资产市场职责待评估；先不移植、不占白名单 |

### 2.3 与既有功能的关系

| 既有功能 | 关系 | 处理 |
|---|---|---|
| 用户设置 → 模型（`/user-setting/model`） | 聊天模型偏好 | 保持不变；文案改「模型偏好」 |
| `/hub/models`（AIHUB 资源市场） | 可下载/安装的**资产**市场 | 保持不变；与「模型广场」语义不重叠 |
| **模型广场（本方案）** | **本机/本租户已部署模型清单与草稿**（`/v2/my-models`、`/v2/draft-models`），面向「我部署了什么、运行状态如何」 | 保留；与 AIHUB 无功能重叠 |
| 管理后台 → 平台目录 | 只读目录视图 | 保持不变 |
| tgc-aihub「模型中心」 | 独立门户形态 | `AIHUB_CENTERS[models].pathMap` 追加 `/models` 以保持高亮 |

> **模型广场 vs 模型库 vs AIHUB 的边界**（本期定论）
> - 模型广场 = 本机已部署模型（部署实例 + 草稿），可查看状态/规格/跳转部署；
> - 模型库（catalog）= 平台预置模型规格目录，倾向与 AIHUB 资产目录合并评估，**本期移植范围外**；
> - AIHUB `/hub/models` = 可下载/安装的资产市场，与运行态无关。

---

## 3. 布局与视觉重构

### 3.1 页面骨架

```
┌────────────────────────────────────────────────────────────┐
│ 顶栏：首页 任务 知识 模型 资源 …（GlobalNavbar，一级）        │
├──────────────┬─────────────────────────────────────────────┤
│ 侧栏 303px   │ 内容区                                       │
│ ▸ 概览       │ PageHeader（标题 + 范围说明 + 主操作）        │
│ ▾ 模型服务   │ Panel / 指标卡网格 / 图表卡 / DataTable      │
│   部署与管理 │                                              │
│   模型广场   │                                              │
│ ▾ GPU 服务   │                                              │
└──────────────┴─────────────────────────────────────────────┘
```

- 复用 `HubLayout`（`src/layouts/components/hub-layout.tsx`）：可折叠侧栏、最长前缀高亮、移动端收成 64px 图标列。
- **增量扩展**：`items` 增加可选 `group?: { key: string; label: string }`，连续同组项渲染组标题；折叠态只显示组内首项图标 + 细分隔线；不传 `group` 的既有页面行为完全不变（home/tasks/knowledge 回归验证）。
- 能力门控：新增 `ServiceGate`（见 §3.5），路由可达但能力/服务不可用时渲染禁用态、零请求。

### 3.2 组件重建映射（antd → AgentUI）

| aistack-ui | AgentUI 方案 |
|---|---|
| `Table` / `SealTable` | `@tanstack/react-table` + `components/ui/table` → 封装 `DataTable`（列定义、排序、行选择、分页、骨架、空态） |
| `FilterBar` / `PageTools` | `PageToolbar`（搜索 + 筛选 Popover + 右侧操作区） |
| `Modal` / `Drawer` | `Dialog`（短表单）/ `Sheet`（复杂表单、日志、事件、详情） |
| `Form` | react-hook-form + zod + `components/ui/form` |
| `Segmented` | `components/ui/segmented` |
| `Tabs` | `components/ui/tabs` / `tabs-underlined` |
| `Tag` / 状态 | `Badge` + `StatusBadge` 四态（success/warning/danger/neutral） |
| `message` | `sonner` |
| `Spin` | `Skeleton` / `spin.tsx` |
| `NoResult` | `EmptyState`（复用 `pages/portal/components/state.tsx`） |
| `AutoTooltip` | `TruncatedText`（截断才出 tooltip） |
| `GaugeChart` / `LineChart`（echarts） | `components/charts/{gauge,line-trend,hbar-rank}.tsx`，基于 `@antv/g2` |
| `IconFont` | `lucide-react`，统一 stroke 1.5 |
| `Descriptions` | `Panel` + `Field` |
| `Popconfirm` / `DeleteModal` | `AlertDialog` / `confirm-delete-dialog` |

### 3.3 视觉规范

- 容器：`rounded-lg border border-border-button bg-bg-card`；间距 `gap-3 / gap-4`。
- 文字：页面标题 `text-xl font-semibold`；面板标题 `text-sm font-medium`；说明 `text-xs text-text-secondary`。
- 密度：比 aistack 管理台略松、比门户略紧（行高 `py-2.5`、正文 `text-sm`）。
- **图表令牌先行**：在 `tailwind.css` 增 `--chart-1..6` 语义变量并登记到 `scripts/check-color-tokens.mjs` 白名单，禁止硬编码 hex。
- i18n：`models` namespace（zh/en）；英文 sentence case；顶栏 `header.models` 进共享 `zh.ts`/`en.ts`，页面词条可放 ee overlay。

### 3.4 关键交互重构

| 场景 | aistack | AgentUI |
|---|---|---|
| 创建 GPU 实例 | 685 行 antd Modal | `Sheet` 720px + 分区表单，显存/磁盘上限实时校验（依赖实例类型） |
| 部署列表 | 双 Segmented + 左筛选栏 + 密集表 | 保留双视图；筛选进 `PageToolbar`；关键 6 列 + 详情 Sheet |
| 实例指标 | 15s 轮询 + 并发闸门 + 失败静默 | TanStack `refetchInterval: 15000`、仅当前页可见行、并发上限 5、失败保留上次值不弹 toast |
| 日志 | Modal + 分段拉取 | `Sheet` + 触底加载；下载走 blob（`Content-Disposition`） |
| 部署表单 | 5 Tab | 保留 Tab，改「左侧锚点 + 右侧分区」，PD 开关决定 Tab 形状 |
| 删除/启停 | Popconfirm + 批量 Modal | `AlertDialog` + `bulk-operate-bar` 顶部批量条 |

### 3.5 能力与错误态（新增）

| 场景 | 触发 | 展示 |
|---|---|---|
| 能力/服务不可用 | `features.aistack !== true` 或 `service=aistack` 不健康 | `ServiceGate` 渲染 `FeatureDisabledState`/`ServiceUnavailableState`，不发起请求 |
| 后端会关闭（404） | `404 FEATURE_DISABLED` | 同上（防止直连 URL / 收藏夹进入） |
| 熔断/不可达（503） | `503 AISTACK_UNAVAILABLE` + `Retry-After` | 重试态，显示冷却秒数 |
| 写被禁（403） | `403 AISTACK_WRITE_DISABLED` | 「当前部署为只读模式」提示，不弹全局错误 |
| 无权限（403） | `403 AISTACK_TENANT_INVALID` 等 | `ForbiddenState` |

---

## 4. 代码结构设计

### 4.1 目录（`src/ee/features/models/`）

```
src/ee/features/models/
├── manifest.ts                 # routes + nav（feature: 'aistack', order: 105）
├── routes.ts                   # ModelsRoutes 常量
├── layout.tsx                  # HubLayout + 三分组侧栏 + Outlet
├── gate.tsx                    # ServiceGate（§3.5）
├── types.ts                    # 视图模型与分页归一类型
├── api/
│   ├── client.ts               # /api/bff/aistack 客户端（分页/错误体/blob/stream/超时类）
│   ├── overview.ts             # dashboard / usage（clusters 读暂缓）
│   ├── deployments.ts          # models / model-instances / access / export|import
│   ├── market.ts               # my-models / draft-models
│   ├── routes.ts               # model-routes / model-route-targets
│   ├── providers.ts            # model-providers / get-models / test-model
│   ├── benchmark.ts            # benchmarks / benchmark-profiles
│   ├── backends.ts             # inference-backends / from-yaml
│   ├── kv-cache.ts             # cache-services / cache-providers
│   ├── gpu-instances.ts        # gpu-instances / metrics|logs|events
│   └── gpu-resources.ts        # instance-types / templates / storage / storage-types / public-keys
├── hooks/                      # ModelsKeys 工厂 + useXxxQuery / useXxxMutation
├── pages/
│   ├── overview/
│   ├── service/{deployments,market,routes,providers,benchmark,benchmark-detail,backends,kv-cache,kv-cache-detail,modelfiles}/
│   └── gpu/{instances,instance-types,templates,storage,storage-types,public-keys}/
├── components/
│   ├── data-table.tsx
│   ├── page-toolbar.tsx
│   ├── status-badge.tsx
│   ├── charts/{gauge,line-trend,hbar-rank}.tsx
│   ├── instance-drawer/        # 详情 / 日志 / 事件 / 指标
│   ├── deployment-form/        # 五 Tab（P2）
│   └── owner-tag.tsx
├── __tests__/                  # 白名单/归一/门控/页面五态
└── locales/{zh,en}.ts
```

**分层约束**：`pages → hooks → api → client.ts`；`hooks` 不直接 import `next-request`；每个域导出 `ModelsKeys` 工厂，`useQuery` 与 `invalidateQueries` 同源引用。

### 4.2 manifest 骨架

```ts
const definition: ModuleDefinition = {
  name: 'models',
  order: 95,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: '/models',
          Component: () => import('./layout'),
          children: [
            { index: true, element: <Navigate to={ModelsRoutes.Overview} replace /> },
            {
              path: 'overview',
              element: <ServiceGate service="aistack"><ModelsOverview /></ServiceGate>,
            },
            // service/* 与 gpu/* 同级懒加载，均包 ServiceGate
          ],
        },
      ],
    },
  ],
  nav: [{
    path: '/models',
    labelKey: 'header.models',
    icon: LucideCpu,
    order: 105,
    feature: 'aistack',
    pathMap: ['/models'],
    testId: 'nav-models',
  }],
  i18n: { namespaces: ['models'], lazy: { zh: () => import('./locales/zh'), en: () => import('./locales/en') } },
};
```

### 4.3 需触达的共享文件（最小改动）

| 文件 | 改动 | 性质 |
|---|---|---|
| `src/constants/routes.ts` | 新增 `Models` 与子路由常量 | 增量 |
| `src/locales/{zh,en}.ts` | 新增 `header.models` | 增量 |
| `src/layouts/components/hub-layout.tsx` | `items` 支持可选 `group` | 增量、默认行为不变 |
| `src/ee/features/tgc-aihub/nav.ts` | 模型中心 `pathMap` 追加 `/models` | 一行 |
| `src/scripts/check-color-tokens.mjs` 相关 | 登记 `--chart-*` 令牌 | 增量 |
| `bff/src/routes/aistack.ts` | 白名单策略化 + 段边界 + 超时分级 + 写开关 | 见 §5 |

---

## 5. 数据层与接口设计

### 5.1 白名单：域 × 方法 × 角色

将 `UPSTREAM_WHITELIST: string[]` 改为策略表：

```ts
type DomainPolicy = {
  key: string;
  prefixes: string[];              // 段边界匹配
  methods: 'read' | 'readwrite';
  /** 敏感域：需管理员；P0 未定角色来源时一律不开放 */
  sensitive?: boolean;
};
```

| 域 | 前缀（`/v2` 之后） | 方法 | 敏感 | P0 | P1 |
|---|---|---|---|---|---|
| 模型服务 | `models`、`model-instances`、`model-routes`、`model-route-targets`、`my-models`、`draft-models`、`model-files`、`model-providers`、`inference-backends`、`pd-modes`、`benchmarks`、`benchmark-profiles` | read | 否 | ✅ | ✅ |
| 模型服务（写） | 同上 | readwrite | 否 | ❌（开关关） | 开关控制 |
| 概览 | `dashboard`、`usage` | read | 否 | ✅ | ✅ |
| 缓存加速 | `cache-services`、`cache-providers` | read | 否 | ✅ | ✅ |
| GPU 资源 | `gpu-instances`、`gpu-instance-types`、`gpu-instance-type-flavors`、`gpu-instance-templates`、`gpu-instance-persistent-volumes`、`gpu-instance-persistent-volume-types`、`gpu-instance-types/aggregated` | read | 否 | ✅ | ✅ |
| GPU 资源（写） | 同上 | readwrite | 否 | ❌ | 开关控制 |
| 集群只读 | `clusters`（仅 GET + 字段裁剪） | read | **是** | ❌ | ✅（角色定论后） |
| SSH 公钥 | `gpu-instance-ssh-public-keys` | read | **是** | ❌ | ✅（角色定论后） |
| K8s proxy | 正则（见下） | read | **是** | ❌ | ✅ |

**修正记录**：`/v2/usage` 原已在白名单（`aistack.ts:60`），v0.2 不再标为新增。

**段边界匹配（修 §3.5 B5）**：

```ts
const matches = (p: string, prefix: string) => {
  const root = prefix.replace(/\/+$/, '');
  return p === root || p.startsWith(`${root}/`);
};
```

必须补单测：`/v2/models-evil`、`/v2/models/../clusters`、`%2e%2e` 编码、`//` 折叠。

**K8s proxy 结构化规则（修 B3）**：

```
^/v2/clusters/\d+/proxy/apis/worker\.gpustack\.ai/v1/namespaces/[A-Za-z0-9._-]+/instances/[A-Za-z0-9._-]+/(log|events|metrics)$
```

- 仅 GET；响应侧限 5MB（日志改为分页 tail）；失败静默（页面保持上次值）。

**降级说明（修 B2）**：P0 不开放 `/v2/clusters`，因此
- 概览去掉「集群下拉」，仅展示全局 `system_load`（`/v2/dashboard` 不带 `cluster_id`）；
- GPU 实例列表的「集群」列退化为显示 `cluster_id` 或 `—`；创建入口在 P1 随集群只读开放一起上线。

### 5.2 授权与写开关（修 B1/B6）

1. **P0/P1 只读**：新增 `AISTACK_ALLOW_WRITE`（默认 `false`），所有非 GET 方法在代理层直接返回 `403 AISTACK_WRITE_DISABLED`，并写审计行。
2. **不引入伪角色**：BFF 侧 `AuthSession` 只有 `{ token, backendId, authMode }`，且 `bff/src/types/domain.ts:126` 明确「BFF 不维护权限模型」；P0/P1 不做角色判定，靠「部署级开关 + 前端隐藏写按钮」双闸。
3. **敏感域默认关闭**：`sensitive: true` 的域需要显式 `AISTACK_ALLOW_SENSITIVE=true`，且仅在企业版管理员会话下建议开启（P1 定论）。
4. **审计**：沿用 `aistack.proxy` 结构化日志（`user/method/path/status/tenant/requestId`）；写操作强制留痕，读操作按域采样。
5. **演进**（P2 后）：aistack 支持 OIDC/成员映射后改为按宿主用户换会话，消除共享 Key 越权面；或接入 intellect-uid 的 `permissions`（需额外校验请求与缓存）。

### 5.3 超时与长任务（修 B4）

现状 `READ_TIMEOUT_MS = 60_000` 是**请求开始后固定 60s 中断**，与流量无关。

改为**空闲超时 + 路径分级**：

| 类别 | 空闲超时 | 适用 |
|---|---|---|
| 默认 | 60s | 普通管理 API |
| 下载 | 600s | `/*/logs/download`、`/models/export` |
| 长流 | 600s（空闲） | 日志 follow、SSE |

实现要点：把 `readTimer` 从一次性 `setTimeout` 改为「每收到 chunk 重置」；`streamWithCleanup` 在 chunk 分发的 `start()` 循环内重置；客户端断开的 499 语义保留。

### 5.4 大对象通道（修 B8）

| 对象 | 现状 | 处理 |
|---|---|---|
| 请求体 | 10MB（`AISTACK_MAX_BODY_BYTES`） | YAML 导入建议调到 20MB；超限返回可读文案 |
| 响应体 | 无上限 | 下载/日志路径加 5MB 上限（分页 tail），普通 JSON 加 20MB 护栏 |
| 文件下载 | 流式透传 | 保留 `Content-Disposition`；前端按 `blob` 处理并显示进度 |

### 5.5 客户端要点（`api/client.ts`）

```ts
const base = bffPath('/aistack');   // /api/bff/aistack

// 1) 分页归一：{items,total} | {items,pagination} → {items,total,page,perPage}
// 2) 错误归一：FastAPI detail（字符串 | 数组）→ {status, code, message}
// 3) 请求：page/perPage/sort_by/order/search 显式 snake_case，不做隐式二次转换
// 4) 下载：responseType:'blob' + Content-Disposition 取名
// 5) 长流：fetch + ReadableStream + AbortController
```

- 401 由 `next-request` 统一跳登录；403/404/503 按 §3.5 由页面处理，不弹全局 toast。
- 轮询：`refetchInterval: 15000`、`refetchIntervalInBackground: false`、仅当前页行、并发上限 5、弹窗/批量态 `enabled: false`。
- 多租户：不发送 `X-Backend-Id`，由 BFF 取会话 `backendId`（缺省 `'0'`），与现有登录/能力探测口径一致；企业版需验证 `isTenantRegistered` 行为。
- 子路径部署：确认 `resolveAistackUpstreamPath` 的 `PREFIXES` 是否需补 `/tgc/api/bff/aistack`（`aistack.ts:31`）；若 tgc 实例也显示「模型」菜单，必须补。

### 5.6 各页接口清单

| 页面 | 主要接口（省略 `/v2` 前缀） |
|---|---|
| 概览 | `GET /dashboard`、`GET /dashboard/usage`、`GET /dashboard/usage/stats`（P0 不带 `cluster_id`） |
| 部署与管理 | `GET/POST /models`、`GET/PUT/DELETE /models/{id}`、`POST /models/{id}/restart`、`GET /models/{id}/instances`、`GET/POST/PUT/DELETE /model-instances[/{id}]`、`GET /model-instances/{id}/logs`、`/logs/download`、`/log-options`、`GET/POST /model-routes/{id}/access`、`POST /models/export`、`POST /models/import`、`GET /models/context-length`、`GET /pd-modes[/resolve]`、`GET /models/adapters` |
| 模型广场 | `GET /my-models`、`GET /my-models/{id}`、`GET /draft-models` |
| 路由 | `GET/POST /model-routes`、`GET/PUT/DELETE /model-routes/{id}`、`GET/POST /model-route-targets` |
| 提供商 | `GET/POST /model-providers`、`GET/PUT/DELETE /model-providers/{id}`、`GET /get-models`、`POST /test-model` |
| 基准测试 | `GET/POST /benchmarks`、`GET/DELETE /benchmarks/{id}`、`GET /benchmark-profiles/default-config` |
| 推理后端 | `GET /inference-backends`、`GET /inference-backends/list`、`POST /inference-backends/from-yaml` |
| 缓存加速 | `GET/POST /cache-services`、`GET/DELETE /cache-services/{id}`、`GET /cache-providers` |
| 模型文件 | `GET /model-files` |
| GPU 实例 | `GET/POST /gpu-instances`、`PUT/DELETE /gpu-instances/{id}`、`PUT /gpu-instances/{id}/start|stop`、`GET /gpu-instance-types/aggregated`、`GET /clusters/{id}/proxy/apis/worker.gpustack.ai/v1/namespaces/{ns}/instances/{name}/{log|events|metrics}`（P1） |
| 实例类型 | `GET/POST /gpu-instance-types`、`PUT/DELETE /gpu-instance-types/{id}`、`GET /gpu-instance-type-flavors` |
| 实例模板 | `GET/POST /gpu-instance-templates`、`PUT/DELETE /gpu-instance-templates/{id}` |
| 存储 | `GET/POST /gpu-instance-persistent-volumes`、`PUT/DELETE /…/{id}`、`GET /gpu-instance-persistent-volume-types` |
| 存储类型 | `GET/POST /gpu-instance-persistent-volume-types`、`PUT/DELETE /…/{id}` |
| SSH 公钥 | `GET/POST /gpu-instance-ssh-public-keys`、`PUT/DELETE /…/{id}`（P1） |

> 模型库相关接口（`/model-sets`、`/model-sets/{id}/specs`、`/model-evaluations`）本期**不加入白名单**，与菜单同步延后。

### 5.7 一级菜单门控（aistack 为例；通用多服务见 §5.9）

> v0.5 说明：本节以 aistack 为例说明「uid 探测 → BFF 消费 → 前端判定」的完整链路；kb-app、rag、aidevops 等其他服务使用同一套注册表与 API，见 §5.9/§5.10。

**职责边界**

| 角色 | 职责 |
|---|---|
| **intellect-uid**（唯一探测方） | 后台循环探测注册表内服务，对外提供 `GET /api/system/*` 健康 API；结论带时间戳、reason、可选 `components` |
| **agentui BFF** | 只消费 uid 结论：为前端提供 `service-health` API，并据此派生 `features`（能力开关）；**不自带探测、不直连上游做健康检查** |
| **前端** | 用 `useServiceHealth` 轮询判定导航可见性（**单一判定源**）与页面降级 |

**判定式（v0.7：能力与健康解耦）**

```
# 1) 能力开关：只表达「部署是否启用 + 配置是否完整」，不含运行时健康
features.aistack =
      INTELLECT_UID_ENABLED 未显式置 false
   && AISTACK_ENABLED 为 true
   && aistackProxyConfig.ok（AISTACK_BASE_URL + API Key 完整）

# 2) 导航可见性：只由服务健康决定（单一判定源）
navVisible(模型) = manifest.nav.service === 'aistack'
                && serviceHealth('aistack').status === 'healthy'
                && servicesEnabled('aistack')          # 静态部署开关，见 §5.9
```

`getFeatures()` 不做同步网络等待，仅读静态配置（去除 v0.6 中叠加健康结果的做法）；健康只经 `service-health` 下发。这样导航与页面使用同一份数据，不会出现「菜单可见但页面 404」。

> 语义区分（v0.7）：能力关闭仍由 gate 返回 `404 FEATURE_DISABLED`；服务故障时 BFF 照常转发，由上游返回 5xx/超时，前端由 `ServiceGate` 拦截。两类错误不再混用，便于前端与排障区分「没启用」与「挂了」。

**uid 侧 API 契约（新增；完整 API 组见 §5.9）**

```
GET /api/system/services?names=aistack
Header: X-UID-Service-Token: <UID_SERVICE_TOKEN>
→ 200
{
  "services": {
    "aistack": {
      "status": "healthy",              // healthy | unhealthy | unknown
      "checked_at": "2026-12-05T10:00:00Z",
      "latency_ms": 12,
      "reason": null
    }
  }
}
```

约定：
- 响应带 `schema_version: 1`；字段只增不减，未知字段调用方忽略、未知 `status` 按 unhealthy 处理；
- 只返回结论、时间戳、时延；**不回传上游地址、API Key、错误详情**；
- `status=unknown` = uid 尚未完成首次探测；BFF 在宽限期内沿用上次 healthy 并标 `stale=true`（见 §5.10），超期按 unhealthy 处理；
- 鉴权二选一：`X-UID-Service-Token`（推荐，机器调用、不依赖 member）或 Ed25519 断言 + 专用服务成员；**Service Token 仅允许访问 `/api/system/*`**：
  - 常量时间比较；
  - 支持 `UID_SERVICE_TOKEN` / `UID_SERVICE_TOKEN_PREV` 双值轮换；
  - 审计 `actor=service:agentui`；失败统一 401 且不返回原因；
- 响应 `Cache-Control: max-age=10`；`names` 支持逗号分隔；
- 实现落点：`internal/app/service_health.go`（探测循环 + 状态机）、`internal/api/server_system_health.go`（路由，命名对齐 `server_settings.go`）、`internal/config` 新增 env 读取、`server_health_test.go`（httptest 打桩上游，覆盖 2xx/5xx/超时/Key 失效/DNS 失败）。

**uid 侧探测策略**

| 项 | 取值 | 说明 |
|---|---|---|
| 主判据 | `GET {AISTACK_BASE_URL}/v2/models?page=1&perPage=1` + `Bearer <AISTACK_API_KEY>` | 同时验证网关、Key、应用、数据库 |
| 兜底判据 | `GET {origin}/readyz` | 仅在未配置 API Key 时使用；只证明进程存活 |
| 超时 | 2s | 单次探测 |
| 周期 | 健康 60s / 异常 15s（退避至 60s） | 启动即探测、常驻 |
| 滞回 | 连续 3 次失败 → unhealthy；1 次成功 → healthy | 防网络抖动 |
| 单飞 | 同一时刻仅一个探测在途 | 避免叠加 |
| 缓存 | 结论 TTL 10s（响应层） | BFF 侧再缓存 15s |
| 观测 | **结构化日志 `service.probe`**（P0 唯一承诺）+ `/api/system/status` 可查；Prometheus 指标列 P2（uid 当前无 metrics 装配） | reason ∈ `timeout`/`refused`/`dns_error`/`tls_error`/`http_5xx`/`auth_failed`/`config` |

**三条事实约束（在 uid 侧同样成立）**
1. gpustack fork 的 `/readyz` 仅 `return "ok"`，不校验依赖（`gpustack/routes/probes.py:15-18`）——不可作为唯一判据。
2. 探针只挂 origin 根路径，公网 `/aistack/readyz` 为 404 —— 跨集群部署只能走鉴权探活。
3. `AISTACK_BASE_URL` 已含 `/aistack`，**不能**用 `${BASE_URL}/readyz` 拼接，须 `new URL(baseUrl).origin + '/readyz'`。

**BFF 侧消费**
- 新增 `bff/src/services/uid-service-health.ts`：`GET {UID_BASE_URL}/api/system/services`（批量、可带 `names`），带 `X-UID-Service-Token`，超时 1.5s、单飞、结果缓存 15s；供 `service-health` 路由使用；
- 读取失败 / 超时 / 非 200 → 该轮按 `unknown` 处理；**`unknown` 宽限 90s**：宽限内沿用上次 healthy 并标 `stale=true`，超期按 unhealthy（显式 `unhealthy` 立即生效）；
- **失败分类**：`timeout`/`refused`/`dns_error` 归为 `degraded`（可配置是否影响导航）；`http_5xx`/`auth_failed` 视为服务故障；
- 只写日志 `uid.service_health`（含读取耗时与失败原因），不弹全局错误，不影响其他 feature。

**前端联动**
- **导航只用 `service-health`**（`useServiceHealth`），不再叠加 `features` 的运行时健康判断；`features` 仅用于页面能力（读写、入口静态开关）；
- `unknown` 且 `stale=true` 时：入口**保留**，状态点显示黄色「检测中」，避免 uid 重启导致入口整体消失；
- 自适应轮询：全部 healthy → 30s；存在非 healthy/degraded → 10s；
- 恢复时延最坏：uid 探测（≤15s）+ BFF 缓存（≤15s）+ 前端轮询（≤30s）≈ 60s；健康恶化时因 10s 快轮询最快约 25s 可见。

**配置项**

uid（`intellect-uid` 部署）

> v0.7 起，逐服务探测参数（url / path / interval / timeout）统一收敛到 §5.9 的注册表文件；下表仅保留全局项。注册表解析使用 `gopkg.in/yaml.v3`（新增依赖，见 §5.9）。

| 变量 | 缺省 | 说明 |
|---|---|---|
| `UID_HEALTH_TARGETS_FILE` | `/etc/uid/health-targets.yaml` | 服务注册表（见 §5.9） |
| `UID_SERVICE_TOKEN` | 空 | 机器调用令牌（仅 `/api/system/*`）；为空则该路由仅接受断言 |
| `UID_SERVICE_TOKEN_PREV` | 空 | 轮换期旧令牌（接受但不推荐长期保留） |
| `UID_HEALTH_PROBE_CONCURRENCY` | `3` | 探测并发上限 |

agentui BFF

| 变量 | 缺省 | 说明 |
|---|---|---|
| `AISTACK_ENABLED` | `false` | 部署意图开关 |
| `AISTACK_BASE_URL` | 空 | **仅用于代理转发**，不参与健康判定 |
| `AISTACK_API_KEY` | 空 | 代理代持 Key |
| `UID_BASE_URL` | 空 | 复用现有值（集群内 `http://intellect-uid:8099`） |
| `UID_SERVICE_TOKEN` | 空 | 读取 uid 健康结论（轮换时先切 uid 侧 `_PREV`） |
| `UID_SERVICE_HEALTH_TTL_MS` | `15000` | BFF 缓存 |
| `UID_SERVICE_HEALTH_UNKNOWN_GRACE_MS` | `90000` | `unknown` 宽限期（沿用上次结论并标 stale） |

### 5.8 k8s 环境服务地址与健康端点清单（v0.5 全量）

| 服务 | 命名空间 / Service:Port | 集群内健康端点 | 公网入口 | 探针类型 |
|---|---|---|---|---|
| intellect-aistack | `aistack-system` / `aistack-server:80`（base `/aistack`） | 主：`/aistack/v2/models?page=1&perPage=1`（鉴权）；兜底：`/readyz`（根路径） | `https://ai.wust.edu.cn/aistack` | `http_auth` |
| **intellect-kb-rag（Go 版）** | `intellect-rag` / `intellect-rag-rag-go:9382` | `/readyz`（就绪）、`/live`（存活） | `https://ai.wust.edu.cn/intellect-kb` | `http` |
| intellect-kb-app（Go 平台） | `intellect-rag` / 待确认（与 rag-go 同镜像：`intellect-kb-combined`） | `/api/v1/platform/healthz`（Go 平台路由，**待确认所属 Service**） | 同上 | `http` |
| intellect-kb-dsl | `dsl-service:8099`（命名空间待确认） | `/healthz`（含 boundary 标签） | — | `http` |
| intellect-kb-mem | `intellect-rag` / `intellect-rag-mem:9383` | `/api/v1/memories/health` | — | `http` |
| intellect-aidevops | `infra` / `kubeflow-dashboard:80` | `/health` | `https://ai.wust.edu.cn/devops` | `http` |
| intellect-uid | `intellect` / `intellect-uid:8099` | `/readyz`、`/healthz` | — | `http`（自身可不纳入） |

> **明确排除**：cognitive-wargame（本期不探测、不参与导航）；intellect-rag 的 **Python API**（`:80 /intellect-kb`）不在探测范围，见 §8 风险 15 的前提条件。

完整 URL 示例（集群内）：

```
http://aistack-server.aistack-system.svc.cluster.local/aistack/v2/models?page=1&perPage=1
http://aistack-server.aistack-system.svc.cluster.local/readyz
http://intellect-rag-rag-go.intellect-rag.svc.cluster.local:9382/readyz
http://dsl-service.<ns>.svc.cluster.local:8099/healthz
http://intellect-rag-mem.intellect-rag.svc.cluster.local:9383/api/v1/memories/health
http://kubeflow-dashboard.infra.svc.cluster.local/health
http://intellect-uid.intellect.svc.cluster.local:8099/readyz
```

**结论消费链路**

| 用途 | URL |
|---|---|
| uid 健康 API（BFF 调用） | `http://intellect-uid.intellect.svc.cluster.local:8099/api/system/services?...` |
| 前端健康 API（浏览器调用） | `/api/bff/service-health`、`/api/bff/service-health/{name}` |
| 前端业务数据 | `/api/bff/aistack`、`/api/v1/*`（既有） |
| 前端能力开关 | `/api/bff/features` |

**清单改动**

`intellect-uid`（新增 ConfigMap `uid-health-targets`，挂载 `/etc/uid/health-targets.yaml`）
```yaml
UID_HEALTH_TARGETS_FILE: "/etc/uid/health-targets.yaml"
UID_SERVICE_TOKEN: "<与 agentui 一致>"        # 建议 Secret
UID_SERVICE_TOKEN_PREV: "<轮换期旧值>"        # 轮换完成后清空
UID_HEALTH_PROBE_CONCURRENCY: "3"
# 各服务 api_key（如 AISTACK_API_KEY）由 Secret 注入
# 注册表为 YAML，镜像需含 gopkg.in/yaml.v3 依赖
```

`agentui`（现有 `INTELLECT_UID_ENABLED` / `UID_BASE_URL` 已具备）
```yaml
AISTACK_ENABLED: "true"
AISTACK_BASE_URL: "http://aistack-server.aistack-system.svc.cluster.local/aistack"
AISTACK_ALLOW_WRITE: "false"
UID_SERVICE_TOKEN: "<与 uid 一致>"            # Secret
UID_SERVICE_HEALTH_TTL_MS: "15000"
UID_SERVICE_HEALTH_UNKNOWN_GRACE_MS: "90000"  # unknown 宽限（stale）
```

**前置核对项**
1. **NetworkPolicy**：① uid → `aistack-system/aistack-server:80`；② uid → `intellect-rag/intellect-rag-rag-go:9382`、`intellect-rag-mem:9383`；③ uid → `dsl-service:8099`（命名空间待确认）；④ uid → `infra/kubeflow-dashboard:80`（aidevops）；⑤ agentui → `intellect/intellect-uid:8099`。缺任一条对应服务恒 unhealthy。
2. **Token 一致性**：uid 与 agentui 的 `UID_SERVICE_TOKEN` 必须一致；轮换两侧同步，否则 BFF 读不到结论（fail-closed）。
3. **API Key 权限**：aistack 只读 Key；轮换期间该服务暂时 unhealthy，换 Key 后自动恢复（无需重启）。
4. **DNS**：统一 `*.svc.cluster.local` 全域名，避免依赖 CoreDNS 搜索域。
5. **时序**：首次加载可能为 unknown，最坏约 60s 后恢复可见；属预期行为。
6. **KB 组件归属待确认**：`kb-app` 的 `/api/v1/platform/healthz` 与 `rag-go` 是否同一 Service/进程、`dsl-service` 所在命名空间——上线前需按实际部署核对，避免注册表指向错误目标（当前标注「待确认」）。

### 5.9 多服务健康注册表与 API 组（v0.5 新增）

**注册表模型**（uid 侧，唯一真源）

```yaml
# /etc/uid/health-targets.yaml
version: 1
services:
  - name: aistack
    display_name: 模型服务
    critical: true                 # 影响导航可见性
    expose_to_frontend: true
    url: http://aistack-server.aistack-system.svc.cluster.local/aistack
    probe: { type: http_auth, path: /v2/models?page=1&perPage=1, api_key_env: AISTACK_API_KEY, expect_status: [200] }
    timeout_ms: 2000
    interval_ok_ms: 60000
    interval_fail_ms: 15000
  # —— 知识库（现状：直探各组件；后续可切 KB-APP 统一探针，见 §5.11）——
  - name: kb-rag
    display_name: 知识检索（Go）
    group: kb
    critical: true
    expose_to_frontend: true
    url: http://intellect-rag-rag-go.intellect-rag.svc.cluster.local:9382
    probe: { type: http, path: /readyz, expect_status: [200] }
  - name: kb-dsl
    display_name: 低代码执行
    group: kb
    critical: false
    expose_to_frontend: true
    url: http://dsl-service.<ns>.svc.cluster.local:8099
    probe: { type: http, path: /healthz, expect_status: [200] }
  - name: kb-mem
    display_name: 记忆服务
    group: kb
    critical: false
    expose_to_frontend: false
    url: http://intellect-rag-mem.intellect-rag.svc.cluster.local:9383
    probe: { type: http, path: /api/v1/memories/health, expect_status: [200] }
  - name: kb-app
    display_name: 知识库应用
    group: kb
    critical: true
    expose_to_frontend: true
    url: http://intellect-rag-rag-go.intellect-rag.svc.cluster.local:9382   # 待确认独立 Service
    probe: { type: http, path: /api/v1/platform/healthz, expect_status: [200] }
  - name: aidevops
    display_name: AI 研发平台
    critical: false
    expose_to_frontend: true
    url: http://kubeflow-dashboard.infra.svc.cluster.local
    probe: { type: http, path: /health, expect_status: [200] }
```

> 不含 cognitive-wargame；不含 intellect-rag 的 Python API。`group: kb` 用于前端聚合展示（现状显示为 4 个子项，迁移后折叠为一个「知识库」）。

启动校验（fail-fast）：`name` 唯一且匹配 `^[a-z0-9-]+$`；`url` 必须 http(s)；`path` 以 `/` 开头；`interval_* ≥ 5000`；`probe.type ∈ {http, http_auth, tcp, kb_unified}`；`kb_unified` 条目不得与同 `group` 的子项共存。配置错误拒绝启动，避免「菜单永不出现且无日志」。

配置来源：仅 `UID_HEALTH_TARGETS_FILE`（默认 `/etc/uid/health-targets.yaml`）。**删除 v0.6 的 `UID_HEALTH_EXTRA_TARGETS`**（JSON env 双轨）：测试与灰度改用注册表文件 + 单测注入，避免两套解析路径。注册表格式为 YAML，需新增依赖 `gopkg.in/yaml.v3`（uid 当前 `go.mod` 无 YAML 库），并在启动时输出解析摘要（服务数/名称）便于排障。

**uid API 组**

| API | 用途 | 关键行为 |
|---|---|---|
| `GET /api/system/services` | 批量结论 | `?names=a,b`、`?critical=true`；默认返回全部 |
| `GET /api/system/services/{name}` | 单服务 | 未注册 → `404 UNKNOWN_SERVICE` |
| `GET /api/system/status` | 聚合摘要 | `{status, total, healthy, unhealthy, unknown, generated_at}`，供顶栏状态灯 |
| `GET /api/system/services/stream` | SSE（P2） | 状态变更推送，替代高频轮询 |

响应（v1）：

```json
{
  "schema_version": 1,
  "generated_at": "2026-12-05T10:00:00Z",
  "summary": { "status": "degraded", "total": 4, "healthy": 3, "unhealthy": 1, "unknown": 0 },
  "services": {
    "aistack": {
      "display_name": "模型服务", "critical": true, "status": "unhealthy",
      "checked_at": "2026-12-05T09:59:58Z", "latency_ms": null,
      "reason": "timeout", "degraded": true, "next_check_at": "2026-12-05T10:00:13Z"
    }
  }
}
```

约束：
- **服务不健康不返回 5xx**（200 + `unhealthy`）；仅 uid 自身未就绪返回 503；
- 不返回上游 `url`、API Key、异常堆栈；`reason` 仅枚举值（含 `dns_error`/`tls_error`）；
- `timeout`/`refused`/`dns_error` 标记 `degraded: true`，供 BFF/前端区分「探测链路问题」与「服务自身故障」；
- `Cache-Control: max-age=10`；支持 `If-None-Match`（`generated_at` 作为 ETag）；
- 审计：仅记录调用方（BFF）与被查询服务名，不记录上游响应体。

**agentui BFF API 组（面向浏览器）**

| API | 用途 | 说明 |
|---|---|---|
| `GET /api/bff/service-health` | 批量 | 仅返回 `expose_to_frontend=true` 的服务；缓存 15s；`unknown` 宽限 90s 时返回 `stale=true` |
| `GET /api/bff/service-health/{name}` | 单服务 | 详情页/诊断面板轮询；同样应用宽限 |
| `POST /api/bff/service-health/refresh` | 强制刷新 | 限流 1 次/10s/用户；admin 才返回 `reason` |
| `GET /api/bff/features` | 能力开关 | **不再由健康推导**（v0.7）：仅部署启用 + 配置完整性 |

实现：`bff/src/routes/service-health.ts` + `bff/src/services/uid-service-health.ts`（1.5s 超时、单飞、15s 缓存、`unknown` 90s 宽限、失败 fallback 为 `unknown`）。

**导航依赖映射**

| 导航/能力 | 依赖服务 | 不健康时行为 |
|---|---|---|
| 模型（`/models`） | `aistack` | 隐藏菜单；直连 URL 显示 `ServiceGate` 禁用态 |
| 知识（`/knowledge`） | `kb` 组（当前 `kb-rag` + `kb-app` + `kb-dsl`；`kb-mem` 仅诊断可见） | 菜单保留，页内提示「知识库服务部分不可用」；`kb-rag` 不健康时进一步禁用检索入口 |
| 研发平台（若接入） | `aidevops` | 隐藏菜单 |
| 门户/设置 | `uid` | uid 不可用时全站已有降级（不受本机制影响） |

`manifest.nav` 扩展：新增可选 `service?: string`；导航过滤条件 = 静态部署开关 ∧ `service` 可用（**`feature` 不再参与运行时可见性判定**，见 §5.10）。

### 5.10 前端服务健康检测与降级（v0.5 新增，v0.7 修订）

**数据获取**
- 新增 `useServiceHealth(names?: string[])`：TanStack Query，key `['service-health', names ?? 'all']`，`refetchInterval` 自适应（全部 healthy → 30s；存在非 healthy/degraded → 10s）、`refetchOnWindowFocus: true`、`staleTime: 15_000`、`retry: 0`；全局共享（同一 key 只发一次请求）。
- 判定规则：`healthy` 可用；`unhealthy` 不可用；`unknown` 且 `stale=true`（BFF 90s 宽限内沿用上次结论）→ **可用但标黄**；`unknown` 无 stale / 请求失败 → 不可用。
- `degraded=true`（`timeout`/`refused`/`dns_error`）默认**不隐藏入口**，仅状态点标黄（可通过 BFF env 改为隐藏）。
- 请求失败不弹全局 toast，仅状态点置灰；恢复后自动转绿。

**导航（单一判定源，v0.7 修订）**
- 可见性 = `manifest.nav.service` 对应服务可用 ∧ 静态部署开关；**不再叠加 `features` 的运行时健康判断**（避免双源不一致）；
- 改动点（明确到文件）：
  - `src/layouts/components/global-navbar.tsx`：`useNavMenu` 增加 `serviceHealth` 入参与依赖数组；`isTgcPortal` 分支同样应用（五中心按依赖服务过滤）；
  - `src/features/_types.ts`：`NavItem` 增加可选 `service?: string`；
  - `src/features/_registry.ts`：`collectNav()` 透传 `service`；
- 首次健康结果到达前按「不可用」处理（不渲染对应菜单），避免出现后立即消失；整体导航骨架不闪烁；
- 测试：更新 `src/features/feature-registry.test.ts` 与 `src/layouts/components/global-navbar.test.tsx` 的断言；新增 `useServiceHealth` 四态单测（healthy / unhealthy / unknown+stale / 请求失败）与 tgc 分支用例。

**状态可视化**
- 顶栏右上新增状态点（绿/黄/红）+ 「服务状态」Sheet：服务名、状态、时延、最近检测、下次检测；admin 额外看到 `reason`；
- `group` 服务折叠展示（知识库 → 展开子项）；
- 面板提供「重新检测」（调 `POST /api/bff/service-health/refresh`，限流），便于故障后即时确认。

**页面守卫**
- `ServiceGate service="aistack"`：不可用时渲染 `ServiceUnavailableState`（含自动重试倒计时与最近检测时间），且不发起任何业务请求；恢复后自动加载，无需刷新；
- 不新增第二个 Gate：`ServiceGate` 内部按「能力关闭（features）」与「服务不可用（service-health）」分支渲染不同文案。

**降级矩阵**

| 场景 | 表现 |
|---|---|
| 单个服务 unhealthy | 仅隐藏/禁用依赖它的入口，其余功能不受影响 |
| `degraded`（timeout/refused/dns） | 默认保留入口 + 黄色状态点；复制/详情标注「检测链路异常」 |
| 健康 API 整体不可用 | 首 90s 沿用上次结论（stale）；超期按 unknown 处理 → 依赖服务入口隐藏；任务/设置等核心页仍可用 |
| uid 重启/发版 | 宽限期内入口不消失（stale=true），恢复后自动转绿 |
| 服务恢复 | 快轮询下 ≤25s 入口自动恢复；已打开的禁用页自动重试 |
| 首次加载（uid 未完成首探） | 无历史结论时按不可用处理（fail-closed），不显示「正常」 |

### 5.11 KB 统一探针迁移设计（v0.6 新增）

**背景**：intellect-kb 后续将由 **KB-APP 提供统一探针**，覆盖 KB-APP / DSL / MEM / RAG 四个组件；当前阶段仍是四个独立端点。

**阶段划分**

| 阶段 | 形态 | 判定方式 |
|---|---|---|
| A（P0a，现状） | uid 直探 4 个组件：`kb-rag`（Go `/readyz`）、`kb-app`（`/api/v1/platform/healthz`）、`kb-dsl`（`/healthz`）、`kb-mem`（`/api/v1/memories/health`） | 各组件独立状态；`kb` 组聚合 |
| B（P2，迁移后） | KB-APP 暴露聚合端点（暂定 `GET /api/v1/system/health`），uid 只探一条 `kb` 条目 | 以聚合端点为准，子项来自 `components` |

聚合端点约定（迁移时由 KB-APP 提供）：

```json
{
  "status": "degraded",
  "checked_at": "2026-12-05T10:00:00Z",
  "components": {
    "app": { "status": "healthy" },
    "rag": { "status": "unhealthy", "reason": "http_5xx" },
    "dsl": { "status": "healthy" },
    "mem": { "status": "healthy" }
  }
}
```

**为迁移预留的兼容设计（现在就落地，避免返工）**

1. **响应结构**：uid 健康 API 的每个服务增加可选 `group` 与 `components`；阶段 A 由 uid 按 `group: kb` 聚合填充（等价于 4 个子项），阶段 B 直接采用 KB-APP 的 `components`。字段只增不减。
2. **前端展示**：状态面板按 `group` 折叠为「知识库（4/4 正常）」，展开看子项；导航判定只看组状态——`kb` 组内任一 `critical` 子项 unhealthy 即视为不可用。
3. **注册表字段**：新增 `group`；`probe.type` 增加 `kb_unified`；`kb_unified` 模式下**禁止**再单独注册同 group 子项（启动校验直接拒绝，避免双探）。
4. **迁移开关**：`KB_PROBE_MODE=direct|unified|shadow`。`shadow` 期两种模式都探，**仅 direct 决定可见性**，差异写结构化日志（建议 ≥1 周）。
5. **验收与回滚**：unified 与 direct 的结论一致率 ≥99%（5 分钟粒度比对）、差异样本可解释；回滚只需切回 `direct`，无代码变更。
6. **语义对齐**：统一探针必须与现状探针语义一致（是否含依赖检查、是否鉴权、超时口径），否则迁移后会出现「菜单行为变化」；需在 KB-APP 侧契约中写明。

### 5.12 对 intellect-uid 的接口要求（汇总）

跨仓对接文档：`intellect-uid/docs/analysis/2026-12-05-agentui-service-health-integration.md`（需求编号 `UID-R-01`～`UID-R-10`，为 uid 侧验收唯一口径）。本方案对 uid 的硬性要求摘要：

| ID | 要求 | 本方案引用 |
|---|---|---|
| UID-R-01 | YAML 注册表 + 启动 fail-fast 校验（含 `kb_unified` 与同组子项互斥） | §5.9 |
| UID-R-02 | 探测引擎：60s/15s、2s 超时、连续 3 次失败、单飞、并发上限、内存快照 | §5.7 |
| UID-R-03 | API 组：`/api/system/services`、`/services/{name}`、`/status`（SSE 预留），`schema_version=1` | §5.9 |
| UID-R-04 | Service Token：常量时间、双值轮换、**仅 `/api/system/*`**、审计 `service:agentui` | §5.7 |
| UID-R-05 | `reason` 枚举 + `degraded`（`timeout/refused/dns_error`）；下游故障不返回 5xx | §5.7/§5.9 |
| UID-R-06 | 读路径只读快照；`unknown` 仅表示首探未完成 | §5.7、§5.10 |
| UID-R-07 | 结构化日志 `service.probe`；本期不做 metrics | §5.7 |
| UID-R-08 | ConfigMap + Secret + 五条 NetworkPolicy + 全域名 DNS | §5.8 |
| UID-R-09 | 契约只增不减；未知 `status` 调用方按 unhealthy | §5.9 |
| UID-R-10 | 注册表/状态机/鉴权/API/并发测试清单 | §6 P0a DoD |

边界：`unknown` 90s 宽限、导航判定、`degraded` 是否隐藏入口均在 agentui 侧实现，uid 只保证状态与时间戳准确（见对接文档 §14）。

---

## 6. 分期实施计划

### P0a —— 骨架 + 核心只读

- [ ] `manifest` + `layout` + 三分组侧栏（HubLayout `group` 扩展）+ `header.models`
- [ ] `ModelsGate` → `ServiceGate`（服务不可用 / 404 / 503 / 403 四态）
- [ ] **uid 侧**：注册表（YAML，新增 `gopkg.in/yaml.v3`）+ 探测循环 + API 组（`/api/system/services`、`/services/{name}`、`/status`、`schema_version`）+ **Service Token 中间件**（常量时间、双 token 轮换、仅 `/api/system/*`、审计 `actor=service:agentui`）+ 结构化日志（**本期不做 metrics**）（`internal/app/service_health.go`、`internal/api/server_system_health.go`、config、httptest 单测）
- [ ] **KB 直探（阶段 A）**：`kb-rag`（Go）/`kb-app`/`kb-dsl`/`kb-mem` 四条注册项 + `group: kb` 聚合 + 前端嵌套展示（§5.11）
- [ ] **BFF 侧**：`uid-service-health.ts`（1.5s 超时、15s 缓存、单飞）+ `/api/bff/service-health` 组 + `unknown` 90s 宽限（`stale`）+ `degraded` 分类（§5.7/§5.9）
- [ ] **前端**：`useServiceHealth`（自适应轮询）+ 导航**仅按 `service` 判定**（`global-navbar.tsx` / `collectNav` / `NavItem.service`）+ 顶栏状态点/服务状态面板（§5.10）
- [ ] **前端测试**：更新 `feature-registry.test.ts`、`global-navbar.test.tsx`；新增 `useServiceHealth` 四态 + tgc 分支用例
- [ ] k8s 清单：uid `health-targets` ConfigMap + 两个 Secret + 五条 NetworkPolicy（§5.8）
- [ ] BFF：策略化白名单 + 段边界匹配 + `AISTACK_ALLOW_WRITE=false` + 超时分级（仅接入基础能力）
- [ ] `api/client.ts`（分页/错误归一/blob）+ `ModelsKeys`
- [ ] 概览页（指标卡 + 负载趋势 + 仪表盘 + 活跃部署摘要）
- [ ] 模型部署列表（只读，双视图）+ GPU 实例列表（只读，无集群列）
- **DoD**：`service` 不健康时菜单不可见且零请求；直连 URL 显示禁用态；两页分页/筛选/排序正确；`tsc --noEmit`、`lint`、既有 60 套件全绿；**停掉 aistack 后 3 个失败周期内菜单消失、恢复后最坏约 60s（uid 15s + BFF 15s + 前端 30s）自动出现且无需重启**；**停掉 kb-app/aidevops 时仅其依赖入口受影响，其余功能正常**；**uid 重启期间入口不消失（90s 宽限生效，状态点标黄）**；**Service Token 双值轮换期不断流**。

### P0b —— 其余只读页

- [ ] 模型广场、路由、提供商、基准测试（列表）、推理后端、缓存加速、模型文件
- [ ] 实例类型、实例模板、存储、存储类型、SSH 公钥（只读；公钥仅列表不展示明文内容）
- [ ] 新增单测：白名单绕过用例、分页归一、门控状态
- **DoD**：13 个列表页可打开；空/错/加载/无权限/禁用五态齐全；无 console 报错。

### P1 —— 生命周期操作与敏感面

- [ ] 白名单：`clusters`（GET + 字段裁剪）、SSH 公钥、K8s proxy（结构化正则）
- [ ] 部署启停/重启/删除、实例增删改、访问控制、日志/事件 Sheet、YAML 导出
- [ ] GPU 实例创建（Sheet + 上限校验，依赖集群/实例类型/存储/公钥）、启停/删除/批量、SSH 连接信息、指标轮询
- [ ] 模板/存储/存储类型/公钥 CRUD
- [ ] 路由、提供商、推理后端、缓存加速的 CRUD
- [ ] 写开关与审计联调
- **DoD**：`AISTACK_ALLOW_WRITE=false` 时写操作 403 且按钮隐藏；开启后全链路成功、审计可追溯；日志/下载不再被 60s 掐断。

### P2 —— 复杂能力

- [ ] 模型部署五 Tab 表单（basic / PD / scheduling / performance / advanced），含 PD 联动、Lora、KV Cache 绑定、上下文长度探测
- [ ] YAML 导入（dry-run 回显 + overwrite 确认）
- [ ] 基准测试创建 + 详情（分布图、阶段指标、日志）
- [ ] 日志流式 follow、事件/指标合并视图
- [ ] HF / ModelScope 检索（部署表单模型源）
- [ ] **KB 统一探针迁移**：KB-APP 聚合端点契约冻结 → `KB_PROBE_MODE=shadow` 影子对比 ≥1 周（一致率 ≥99%）→ 切 `unified`，保留 `direct` 回滚开关（§5.11）
- [ ] 全量 en 文案对齐
- **说明**：模型库（catalog）不在 P2，单独排期评估与 AIHUB 的合并方案。

---

## 7. 决策台账（v0.7）

| # | 决策 | 结论 |
|---|---|---|
| D1 | 代码归属 | **ee**（`src/ee/features/models/`） |
| D2 | 菜单可见性 | `feature: 'aistack'`；不引入伪角色 |
| D3 | 写权限 | P0/P1 全局只读（`AISTACK_ALLOW_WRITE=false`）；P2 后按 uid 权限或 aistack 身份映射细化 |
| D4 | 视觉密度 | 按 AgentUI 放宽（保留双视图与关键列） |
| D5 | 图表库 | `@antv/g2`，不引入 echarts |
| D6 | 双入口（aistack-ui 独立站点） | 并存，`/models` 为 AgentUI 内入口 |
| D7 | 模型库与 AIHUB | **本期不移植模型库**，后续单独评估重叠；模型广场保留（本机部署模型） |
| D8 | `/v2/clusters` 粒度 | P0 不开放；P1 只读 + 字段裁剪（`id/name/provider/k8s_options`），不含 token/证书 |
| D9 | K8s proxy | P1 开放，结构化正则 + 只读 + 5MB 上限 |
| D10 | 长任务超时 | 空闲超时：默认 60s，下载/流 600s |
| D11 | 敏感域开关 | `AISTACK_ALLOW_SENSITIVE`（默认 false），P1 前不开启 |
| D12 | 菜单出现条件 | `INTELLECT_UID_ENABLED` 未显式置 false **且** uid 报告 aistack 健康；结论未就绪一律 fail-closed |
| D13 | 探测归属 | **intellect-uid 统一实现**（探测循环 + 结论 API）；agentui BFF 只消费，不保留直连探测兜底，避免两处口径不一致 |
| D14 | 探测节奏 | 健康 60s / 异常 15s；连续 3 次失败才判 unhealthy、1 次成功即恢复（滞回防闪烁） |
| D15 | uid 健康 API 鉴权 | 优先 `X-UID-Service-Token`（机器调用、无 member 依赖）；token 未配置时退化为 Ed25519 断言 + `service:read` 权限点 |
| D16 | 探测范围 | 注册表驱动：`aistack`、`kb` 组（`kb-rag` Go / `kb-app` / `kb-dsl` / `kb-mem`）、`aidevops`、`uid`；**不含 wargame**；新增服务只改 ConfigMap |
| D17 | 判定位置 | **前端**按 `service-health` 决定导航可见性；BFF 保留服务端 gate（纵深防御），两者同源同缓存 |
| D18 | 不健康时的表现 | 一级菜单**隐藏**（避免「可见不可用」）；直连 URL 显示 `ServiceGate` 禁用态；知识类保留菜单但页内提示（主链路仍可用） |
| D19 | 注册表配置形式 | 仅 ConfigMap YAML（`health-targets.yaml`）；不提供 env 覆盖，测试与灰度改用文件注入 |
| D20 | cognitive-wargame | **本期不探测、不参与导航**；后续如需接入，只加注册表条目，不改代码 |
| D21 | intellect-rag 版本口径 | **只探 Go 版（`rag-go:9382`）**，Python API 不纳入探测范围（前提见风险 15） |
| D22 | KB 探针形态 | 现状直探 4 组件并预留 `group`/`components`；P2 切 KB-APP 统一探针，`KB_PROBE_MODE=direct/unified/shadow` 控制 |
| D23 | 统一探针上线门槛 | KB-APP 聚合契约冻结 + 影子对比 ≥1 周（一致率 ≥99%）+ 可配置回滚 |
| D24 | 导航判定源 | **仅 `service-health`**；`features` 退化为静态能力开关（部署启用 + 配置完整），不含运行时健康 |
| D25 | `unknown` 宽限 | BFF 90s 内沿用上次结论并标 `stale=true`；显式 `unhealthy` 立即生效 |
| D26 | Service Token | 独立中间件、常量时间比较、双值轮换、**仅限 `/api/system/*`**、审计 `actor=service:agentui` |
| D27 | 可观测性 | P0 只做结构化日志 + `/api/system/status`；Prometheus 指标列 P2（uid 当前无 metrics 装配） |
| D28 | 注册表配置 | 仅 YAML 文件（新增 `gopkg.in/yaml.v3`），删除 JSON env 双轨；改配置需重启 uid |

---

## 8. 风险清单

1. **越权（最高）**：共享服务账号 + 无角色模型。已用「只读默认 + 敏感域关闭 + 写开关」收敛；身份映射是长期解。
2. **`@gpustack/core-ui` 的隐形工作量**：表格/筛选/空态/图表约占 40% 工时，必须先做 `DataTable` 与图表封装再铺页面。
3. **接口漂移**：aistack 为内部 fork，`/v2` 随版本演进（实例类型 `source:'live'`、PD modes 服务端目录）——不硬编码枚举，能力从接口取。
4. **i18n 体量**：源词条合计约 3840 行（22 个文件）。P0 只做页面级约 80 条，字段级随页面推进；英文严格 sentence case。
5. **子路径部署**：`/tgc/api/bff/aistack/*` 当前不匹配 `PREFIXES`，若 tgc 实例展示本菜单需补前缀并回归。
6. **测试口径**：新增页面须纳入 `npx jest --silent --forceExit`（60 套件）+ `tsc --noEmit` + `check-color-tokens`，并补 `feature-registry` 的 nav/pathMap 断言。
7. **模型广场语义漂移**：若后续把 AIHUB 的「已安装资产」也并入广场，需重新界定「本机部署」与「资产安装」，否则两套列表会打架。
8. **探测依赖网络策略**：uid 需跨命名空间访问 `aistack-system`、`intellect-rag`、`infra` 三处；任一 NetworkPolicy 缺失即该服务恒 unhealthy，现象与「服务真故障」无法区分。上线前置检查须包含策略、DNS、Token 三项。
9. **菜单可见性时序**：首次加载可能先看不到「模型」，需通过文档/发版说明告知运维与用户；探测失败 3 次才隐藏是有意为之，勿当作缺陷。
10. **探测负载**：注册表服务数 × 探测频率（健康 60s / 异常 15s）随服务增加线性增长；uid 侧需并发上限（默认 3）与单飞，避免故障时对上游形成「探测风暴」。
11. **uid 成为门控单点**：uid 不可达时所有依赖服务的入口同时隐藏（fail-closed，属预期）。监控须区分「uid 探测失败」与「BFF 读取 uid 失败」，否则排障会误判为下游故障。
12. **跨仓版本耦合**：agentui 依赖 uid 的健康 API 契约。需在 uid 发版说明登记该 API（字段只增不减）；agentui 对未知 `status` 值按 unhealthy 处理。
13. **误判放大**：uid 到某服务的网络抖动会让该服务所有入口同时消失；已用「连续 3 次失败 + 1 次成功即恢复」滞回缓解，但仍需在服务状态面板暴露 `reason` 与检测时间，避免用户误判为功能被下线。
14. **首屏无入口**：健康结果为 unknown 时一律隐藏，会与「菜单被删」在观感上相同；发版说明与状态面板文案需明确「服务检测中/不可用」。
15. **Python 版 rag 未探测的盲区**：若 Python API（`:80 /intellect-kb`）仍承载部分流量，会出现「菜单显示知识库正常、用户实际遇 502」。本方案的**前提是 Python API 已下线或不再承载业务**；若不成立，必须把该入口纳入 KB 统一探针（由 KB-APP 在转发前探测），不能长期缺省。
16. **统一探针语义漂移**：KB-APP 聚合端点若与现探针语义不同（是否含依赖检查、超时口径、鉴权），迁移后会出现「菜单行为变化」；必须以契约冻结 + 影子对比 ≥1 周 + 差异日志为前提。
17. **kb-app 与 kb-rag 同镜像同进程**：当前镜像为 `intellect-kb-combined`（rag + kb-app + mem + dsl 四仓合一），`kb-app` 与 `kb-rag` 可能落在同一 Service/进程，独立注册会重复探测且状态互相牵连；迁移统一探针后应合并为一条，避免双重判定。
18. **Token 轮换窗口**：BFF 与 uid 不同步更新会导致健康读取 401 → 入口整体隐藏。必须按「uid 先加 `_PREV` → 更新 BFF → 下线 `_PREV`」顺序，并写入变更手册；轮换演练纳入 P0a 验收。
19. **`stale` 宽限可能掩盖真实故障**：90s 内沿用旧结论会让服务已挂时入口仍可见；进入页面后由 `ServiceGate` 与接口错误兜底，状态面板需显著标注「检测中（stale）」，且宽限只适用于 `unknown`，不适用于显式 `unhealthy`。

---

## 9. 评审意见采纳台账

| 评审项 | 处理 | 落点 |
|---|---|---|
| B1 授权模型不完整 | 域 × 方法 × 角色策略表；读敏感面单列 | §5.1、§5.2 |
| B2 `/v2/clusters` 与既有安全决策冲突 | P0 不开放；P1 只读 + 字段裁剪；概览去集群下拉 | §5.1 降级说明、D8 |
| B3 K8s proxy 高危面 | 结构化正则 + 只读 + 5MB + 延后 P1 | §5.1、§5.3、D9 |
| B4 60s 硬超时 | 改空闲超时 + 路径分级 | §5.3、D10 |
| B5 裸前缀匹配 | 段边界匹配 + 绕过单测 | §5.1 |
| B6 角色来源缺失 | P0/P1 不做角色门控，明确长期演进 | §5.2、D3 |
| B7 能力关闭返回 404 | `ServiceGate` + 四态处理 | §3.5、§4.1 |
| B8 大对象通道缺失 | 请求/响应/下载三处约束 | §5.4 |
| P1-1 概览与部署表重复 | 概览改摘要 + 跳转 | §3.1、§6 P0a |
| P1-2 菜单名语义偏窄 | 侧栏分组 + 页头副标题 | §2.1 |
| P1-3 P0 范围过大 | 拆 P0a / P0b | §6 |
| P1-4 类型与分页形态 | 新增 `types.ts` + 归一规则 | §4.1、§5.5 |
| P1-5 轮询并发 | 仅当前页 + 并发 5 + 后台暂停 | §3.4、§5.5 |
| P1-6 图表色令牌 | `--chart-1..6` 先行并登记门禁 | §3.3 |
| P1-7 i18n 低估 | 修正为 3840 行，分层推进 | §8.4、§6 |
| P1-8 测试口径 | 三类测试补齐 | §6 DoD、§8.6 |
| P1-9 多租户 | 明确租户来源，不开放 header 覆盖 | §5.5 |
| P1-10 子路径部署 | 确认/补 `PREFIXES` | §5.5、§8.5 |
| 模型库暂不移植 | 移出 IA、路由、接口、白名单与分期 | §2.2 延后项、§5.6、D7 |
| 模型广场定位 | 明确「本机部署模型」，与 AIHUB 不重叠 | §2.3 |
| 门控双条件（uid + aistack 健康） | `features.aistack` 叠加 uid 开关与 uid 报告的服务健康 | §5.7、D12 |
| 探测实现归属变更 | 探测下沉 intellect-uid，新增查询 API；BFF 只消费不探测 | §5.7、D13、D15 |
| k8s 服务地址未知 | 拆两条链路（uid→aistack、agentui→uid）输出地址表与清单 | §5.8 |
| 探测判据可靠性 | 鉴权探活为主、`/readyz` 兜底，并记录三条事实约束 | §5.7、D13 |
| 探测范围仅 aistack | 扩展为注册表驱动（aistack/kb-app/rag/aidevops/uid），新增服务只改 ConfigMap | §5.9、D16、D19 |
| 前端需自行检测 | `useServiceHealth` 轮询 + 导航 `service` 依赖 + 状态面板 + `ServiceGate` | §5.10、D17、D18 |
| 多服务地址未知 | 输出 7 个服务的 k8s Service/端口/健康端点/公网入口清单 | §5.8 |
| wargame 不在范围 | 从注册表、地址清单、导航映射中移除 | §5.8、D20 |
| rag 只认 Go 版 | 探测目标改为 `rag-go:9382`，删除 Python API 探针 | §5.8、D21 |
| KB 统一探针规划 | 阶段 A/B 设计、`group`/`components` 预留、`KB_PROBE_MODE` 影子与回滚 | §5.11、D22、D23 |
| B9 指标承诺无基础 | 删除 Prometheus 承诺，P0 改为结构化日志 + `/status` | §5.7、D27 |
| B10 YAML 依赖/双轨 | 新增 `gopkg.in/yaml.v3`，删除 `UID_HEALTH_EXTRA_TARGETS` | §5.9、D28 |
| B11 Token 鉴权缺失 | 独立中间件、常量时间、双值轮换、仅 `/api/system/*`、审计 | §5.7、D26 |
| B12 前端落点缺失 | `useNavMenu`/`collectNav`/`NavItem.service` + 两个测试文件 + 四态单测 | §5.10、§6 |
| B13 双源判定 | 导航仅 `service`，`features` 退化为静态能力 | §5.7、§5.10、D24 |
| B14 uid 重启入口消失 | `unknown` 90s 宽限 + `stale` 标记 | §5.7、§5.10、D25 |
| B15 失败不分类 | `dns_error`/`tls_error` + `degraded` 标记 + 监控拆分 | §5.7、§5.9 |

---

## 10. 实施与自检记录（2026-12-05）

### 10.1 已落地范围

| 范围 | 状态 | 落点 |
|---|---|---|
| 一级「模型」菜单、三分组侧栏 | 已完成 | `src/ee/features/models/manifest.ts`、`layout.tsx`、`hub-layout.tsx` |
| 15 个可见菜单 / 17 条业务路由 | 已完成，P0 只读 | `src/ee/features/models/`、`src/constants/routes.ts` |
| 静态能力 + 服务健康双门控 | 已完成 | `ModelsGate`、`global-navbar.tsx`、`use-service-health.ts` |
| BFF 服务健康消费 | 已完成 | `uid-service-health.ts`、`service-health.ts` |
| 顶栏服务状态与诊断 Sheet | 已完成 | `service-status-button.tsx` |
| AIStack 段边界白名单、只读默认、敏感域默认关闭、超时分级 | 已完成 | `bff/src/routes/aistack.ts` |
| 概览、部署、广场、路由、提供商、基准、后端、缓存、文件、GPU 列表 | P0 只读页面已完成 | `src/ee/features/models/pages/` |
| SSH 公钥与集群/K8s proxy | 按方案延后至 P1 | 页面入口保留，敏感接口默认返回 403 |
| 模型库 / catalog | 按方案本期不移植 | 未注册路由与白名单 |

### 10.2 验证结果

- 前端 `npm run type-check`：通过。
- 前端目标 Jest：6 个套件、37 项测试通过。
- 前端 `npm run lint`：0 error；106 条均为仓库既有 warning。
- 前端 `npm run build`：通过。
- BFF `npm run type-check`：通过。
- BFF 全量 `npm test`：90 个测试文件、1597 项测试通过。

### 10.3 环境级阻断与待办

1. 用 `bff/.env` 中现有 AIStack 服务账号实测：
   - `GET /v1/models` → 200（14 个推理模型）；
   - `GET /v2/dashboard`、`/v2/models`、`/v2/gpu-instances` 等全部管理接口 → 403
     `API key does not have permission to access management features`。
   因此管理页面当前可正常渲染加载/错误态，但无法展示真实管理数据。需要更换为具有
   `Org OWNER` 管理权限的服务账号 Key；这不是前端权限矩阵能解决的问题。
2. 当前 `bff/.env` 未配置 `INTELLECT_UID_ENABLED`、`UID_AUTH_MODE`、`UID_BASE_URL`
   与 UID 签名/服务 Token。按方案 fail-closed，本地不会显示「模型」入口，直连
   `/models` 会显示禁用态。启用前必须先完成 intellect-uid 侧健康 API 与 Service Token。
3. P1 写操作、SSH 公钥、集群与 K8s proxy 均未开放；后续开启前必须补齐角色来源、
   字段裁剪和审计验收，不能只翻转 env 开关。
