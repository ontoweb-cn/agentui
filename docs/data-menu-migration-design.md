# AgentUI「数据」一级菜单设计方案（v0.7）

> 目标：在 AgentUI 新增一级菜单「数据」，承接 intellect-aidevops「数据资产」下的**数据集 / 数据标注**，并把多人标注统一到同一个数据域下；UI 全部按 AgentUI 组件与视觉规范**全量重构**，只消费 aidevops 后端 API，不依赖其 FAB / antd 前端。
>
> 版本：v0.8 · 日期：2026-12-07 · 范围：AgentUI 前端与 BFF。Axios 后端不修改；Aidevops 与 tgc-aihub-backend 仅作为真实接口依赖。
>
> v0.8 变更摘要：一级菜单「数据」改名「开发」，侧栏改为智能体 / 机器学习 / 知识图谱 / 数据四专区，`/data` 落点按能力选择。实现细节见 §0.1。
>
> 本轮输入：Excel 自评表序号 46-79、`datasets-annotation-multi-annotation-plan-v5.md`、AgentUI/Aidevops/AIHub 最新代码与实际接口返回。关联方案：[models-menu-migration-design.md](./models-menu-migration-design.md)（uid 健康探测与服务门控机制在该方案定义，本方案复用）。

## 变更记录

| 版本 | 变更 |
|---|---|
| v0.10 | 2026-12-09：数据专区侧栏改为两个二级分组——「元数据」（`header.metadata`：库表 / 指标 / 维表）与「媒体数据」（`header.mediaData`：数据集 / 数据标注 / 标注管理），URL 不变；「多人标注」菜单改名「标注管理」（`header.multiAnnotations`，路由与页面内文案不变）；「项目管理」（`/dev/projects`）补 uid 门控壳（`data/uid-outlet`），修复迁入开发专区后 `useMe()` 取不到 Outlet context 导致的整页报错；门户 uid 门控抽为 `pages/portal/components/uid-scope`（两处共用），并修复会话失效后 `/api/me` 无限重查；新增常驻专区「开发管理」（团队管理 / 项目管理 / 任务中心，入口 `/dev/projects`），其菜单作为常驻分组固定显示在每个专区侧栏底部，不列入「切换专区」 |
| v0.9 | 2026-12-08：专区「机器学习」改名「深度学习」（`data.landing.ml` / `data.zones.ml` / `header.machineLearning`）；该专区侧栏新增「模型微调」二级分组（`header.fineTuning`），其下为「微调任务」（aidevops 外链）与「评估任务」（`/dev/ml/evaluation`） |
| v0.8 | 2026-12-07：一级菜单「数据」改名「开发」（`header.dev`，`order` 仍为 95），侧栏改为四专区（智能体常驻 / 机器学习 `aistack` / 知识图谱 `kg` / 数据 `aidevops`）；nav 去掉 `feature: 'aidevops'`，一级入口常驻；`/data` 落点改为按能力选择（`index-redirect`），不再无条件跳数据集；菜单文案迁入 i18n（`header.*`）；补 `data/__tests__/{layout,index-redirect}.test.tsx`。遗留：`/aihub` 五中心页在顶栏下线后暂无 UI 入口，见 §0.1.3 |
| v0.7 | 依 Label Studio 账号集成分析结论：**账号集成另立项目**，本方案不做 SSO/账号映射；§9.8 改为「结论与移交」，阶段 D 移除 LS 账号任务，D-32/D-33 改为移交决策，R-26/R-27 标注由独立项目承接；本方案仅保留 LS 能力探测与禁用态；⑥ §9.8.3 补 A/B/C 精简对照表 |
| v0.6 | ① 明确范围排除：ontoweb-kg 知识图谱数据能力延后，团队管理另立方案（§2.0）；② 新增「UI 全量重构：页面级规格」§7.5-§7.14，逐页定义字段、操作、校验与状态，并声明与 aidevops 前端解耦的硬约束；③ 新增 §10「RBAC 现状与改进」，系统分析数据集管理与数据标注的权限模型，给出 RBAC-01～RBAC-12 缺陷与 P0/P1/P2 改进；④ 决策台账新增 D-26～D-31，风险新增 R-20～R-25；⑤ 新增 §9.8「LabelStudio 账号集成可行性」：Community/Enterprise 能力边界、四条路径对比、P1 账号映射落地设计与验收口径，新增 D-32/D-33 与 R-26/R-27 |
| v0.5 | 吸收 v5 实测结论：① 本期范围收窄为数据集 / 数据标注 / 多人标注，SQL 工作台与查询历史移出；② 路由改为 `/data/media/datasets`、`/data/annotations`、`/data/multi-annotation` 三棵树，旧 `/aihub/dev/annotations/*` 分别重定向；③ 如实记录当前 BFF 为固定管理员服务会话，IdP 透传降级为生产目标态；④ 记录 Aidevops 详情/预览 500、items 404、团队排序 400、LabelStudio 不可用等实测；⑤ 删除、上传、发布、自动标注改为能力探测后禁用；⑥ 新增业务对象边界、Excel 46-79 映射、阶段 A-D、前端/后端两档验收 |
| v0.4 | 补充 agentui 侧现状盘点（§1.4）与扩展机制选型（§1.4.1）：明确走编译期 feature、不做运行时插件（D-19）；补充标注迁移的 EE/社区归属边界与 P0c 前置任务 |
| v0.3 | 五议题拍板：IdP 接线按 owner 拆分并冻结接口（D-15）；租户绑定手工录入、uid 注册表优先按租户生成（D-16）；用户级隔离 P0 不做的结论与替代路径（D-17）；token 存储过渡单副本、目标 Redis（D-18）；`order: 95` 为技术默认并新增两个「数据集」命名提醒 |
| v0.2 | 依评审修正：① 门控改用解析后的 `features['intellect-uid']`；② 菜单位置按代码实测改为 `95`；③ 明确「列表不做 owner 过滤，隔离为租户级」；④ `tokenUrl` 必填、无 discovery；⑤ 修正 `/idex` 缺口清单；⑥ 新增多副本 token 存储阻断项；⑦ 拆出 P0-0 平台前置批次；⑧ 新增回滚方案、测试策略、验收 11-13 项 |

---

## 0. 结论摘要（TL;DR）

1. **保留当前「数据」一级菜单**。它是本轮新增标签，原「开发 / 应用 / 组件 / 知识 / 模型」标签不变。
2. **数据集只认 Aidevops 的 `Dataset`**，不要把 Aidevops 数据集 ID 当成 tgc-aihub 的知识库数据集 ID。
3. **数据标注是「直接维护数据集条目」**，依赖 Aidevops 数据集条目接口（当前未实现）。
4. **多人标注是「任务、分配、进度、审核」**，依赖 tgc-aihub-backend 的 annotation API（当前已具备）。
5. **当前前端只完成了页面骨架和部分适配**（联调副本；本仓库 `b25de38` 尚无 `src/features/data`，见 §1.4），尚不能按 Excel 验收为完整闭环。不能再用「页面已存在」等同于「功能已实现」。
6. 以下接口当前明确失败（2026-12-06 实测）：
   - Aidevops 数据集详情：`GET /dataset_modelview/api/:id` 返回 500。
   - Aidevops 数据集预览：`GET /dataset_modelview/api/preview/:name/:version` 返回 500。
   - Aidevops 数据集条目：`/dataset_modelview/api/items*` 返回 404。
   - Aidevops 团队列表：前端使用 `order_column=id` 返回 400，改为 `order_column=name` 后返回 200。
   - LabelStudio：状态接口返回 200，但 `enabled=false` 且 `reachable=false`。
7. **本期范围收窄**：Excel 本轮只要求数据集、数据标注、多人标注；SQL 工作台与查询历史不属于验收范围，前端目标中删除（对应 v0.4 的「数据探索」分组与 `/data/explore`）。
8. **服务身份如实标注**：当前 `bff/src/routes/aidevops.ts` 使用固定管理员账号登录并缓存会话，仅适合本地单租户联调；按用户 IdP 透传仍是生产目标态，未完成接线前不得宣称可用。
9. **能力缺失一律阻断**：接口 404/500 只显示一次探测结果与阻断态，不返回空表冒充成功；删除、上传、发布、自动标注在能力缺失时隐藏或禁用。
10. **验收分两档**：前端可独立验收（路由直达、列表、搜索、分页、创建、编辑、阻断态、旧链接重定向）；依赖后端解锁的条目单列为第二档，不计入前端本期交付。
11. **范围排除（v0.6）**：ontoweb-kg 的知识图谱数据相关功能**暂不纳入**，后续补充；团队管理（团队/成员的创建、编辑、归档）**不在本方案**，另立方案；本方案只**消费**既有团队与成员只读接口用于数据集授权和标注分配。
12. **UI 全量重构**：不复用 aidevops 的 FAB ModelView / antd 页面与其 `*_html` 渲染，只消费后端 JSON API；逐页规格见 §7.5-§7.14，衔接受限能力一律阻断态。
13. **RBAC 结论**：aidevops 现状是「FAB 视图级角色权限 + `owner` 字符串行级过滤 + 部分自暴露端点无门」的混合模型，存在子串匹配越权、下载/预览 IDOR、动作端点跨所有者执行、创建即默认公开、权限信息不可信等问题；改进建议分 P0（阻塞集成前修复）/P1（结构升级）/P2（目标模型）三档，见 §10。
14. **Label Studio 账号集成不在本方案**：分析表明 Community 无 SSO/项目级 RBAC，Enterprise 仅 SAML/LDAP 而本项目 IdP 为 OIDC，存在双重障碍；**另立项目解决**（§9.8）。本方案只保留 LS 能力探测、状态展示与入口禁用。

---

## 0.1 2026-12-07 实现变更：数据 → 开发（四专区）

> 本节记录 v0.8 已落地的实现。与下文 v0.7「数据」单菜单方案冲突之处，以本节为准；§1 起的接口实测、页面规格与 RBAC 结论仍然有效。

### 0.1.1 菜单结构

一级菜单标题由「数据」改为「开发」（`header.dev`），`order` 仍为 95（紧跟「知识」之后），并**去掉** nav 上的 `feature: 'aidevops'` —— 一级入口常驻，能力开关只作用于侧栏分组。

| 分组 | 门控 | 子菜单 | 路由 |
|---|---|---|---|
| 智能体 | 常驻 | 智能体 / 智能体模板 | `/tasks/agent`（`/agents` 仅剩兼容重定向）、`/agent-templates` |
| 深度学习 | `features.aistack` | 模型微调（微调任务 / 评估任务） | 微调：aidevops 外链；评估：`/dev/ml/evaluation` |
| 知识图谱 | `features.kg` | 知识图谱 | `/knowledge/kg` |
| 数据 | `features.aidevops` | 元数据（库表 / 指标 / 维表）、媒体数据（数据集 / 数据标注 / 标注管理） | `/data/metadata/*`、`/data/media/datasets`、`/data/annotations`、`/data/multi-annotation` |
| 开发管理 | 常驻 | 团队管理 / 项目管理 / 任务中心（菜单常驻在各专区侧栏底部） | `/dev/team`、`/dev/projects`、`/dev/tasks`（专区入口落 `/dev/projects`） |

- 除数据组外，其余三组都是**跨模块直达**既有路由，不迁移 URL、不新增三级侧栏；进入后由目标模块布局接管，`/data` 两栏壳退出。
- 侧栏文案全部走 i18n（`header.flow / agentTemplates / machineLearning / fineTuning / kg / datasets / tables / metrics / dimensions / dataAnnotations / multiAnnotations / metadata / mediaData`），不再硬编码中文。
- 门控实现：`src/ee/features/data/layout.tsx`；菜单契约测试：`src/ee/features/data/__tests__/layout.test.tsx`。

### 0.1.2 `/data` 落点

`/data` 的 index 不再无条件 `redirect('/data/media/datasets')`，改由 `src/ee/features/data/index-redirect.tsx` 按能力选落点：

1. `features.aidevops` → `/data/media/datasets`
2. 否则 `features.aistack` → `/aihub/dev/fine-tuning`
3. 否则 `features.kg` → `/knowledge/kg`
4. 否则 → `/tasks/agent`（常驻智能体列表）

原因：一级入口常驻后，aidevops 未启用的部署（当前线上即如此）不应被送到会被 BFF 503（`AIDEVOPS_DISABLED`）拦下的数据集页，否则点「开发」直接看到错误条且侧栏无选中项。

### 0.1.3 过渡态遗留：`/aihub` 五中心页已无入口

tgc 门户顶栏的五中心已下线，两个实例统一使用各 feature manifest 的 `collectNav()`。随之而来的遗留：

- `/aihub/{dev,apps,components,knowledge,models}` 五个中心页**当前没有任何 UI 入口**，只能直输 URL；
- `AIHUB_CENTERS` 仅被 `src/ee/features/tgc-aihub/nav.ts` 自身与 `feature-registry.test.ts` 引用；
- 中心页内容的承接方是 §0.1.1 的四专区与「系统 / 资源 / 知识」既有页面。

处置约定：迁移完成前不得在新导航里重新引用 `AIHUB_CENTERS`；迁移完成后一并删除 `nav.ts` 与五个中心页。该过渡态已在 `nav.ts`、`feature-registry.test.ts` 的文件头注释中登记。

### 0.1.4 验证

- `npx tsc --noEmit` 通过；
- `npx jest src/layouts/components/global-navbar.test.tsx src/features/feature-registry.test.ts` 通过（顶栏统一 `collectNav`、「开发」不受 feature 门控、五中心不再出现）；
- `npx jest src/ee/features/data` 覆盖分组顺序、三组能力门控、组标题唯一、最长前缀高亮与 `/data` 落点回退。

### 0.1.5 模块迁移进度（数据 / 标注 / 模型中心）

目标：把 tgc-aihub 下的数据、标注、模型中心从门户子模块迁为 agentui 一等模块，门户壳最终删除。

| 阶段 | 范围 | 状态 |
|---|---|---|
| PR A | `tgc-aihub/{datasets,annotations}` → `data/{datasets,annotations}`，纯目录搬家（6185 行，git 100% rename） | 已完成 |
| PR B | `model-center` → `models/center`、`tasks` → 中立层 `tasks`；`/models` 整棵树由 `models/center/layout` 单一承载；旧 `/aihub/models/*` 302；与 `models` 轻量页去重 | 已完成 |
| PR C | 与 `models` 模块去重中「服务管理」之外的资源域收敛（如有遗漏项） | 并入 PR B 完成 |
| PR D | 删除 tgc-aihub 门户壳（`nav.ts`、`pages/center`、`pages/launcher`、`aihub.html` 双入口、`tgcAihub` 前端门控） | 已完成 |

PR D 落地内容：

- 删除 `src/ee/features/tgc-aihub/**`（门户壳）、`src/aihub/**`（独立 MPA 入口）、`aihub.html`、
  `scripts/sync-tgc-aihub-web.sh`、vite 双入口配置与 nginx `/aihub` 专用 location；
- 新增 `src/features/legacy-aihub/manifest.ts`：`/aihub/*` 全部 302 到 `/models/*`、`/data/*`、
  `/applications` 等新路由（含模型中心、数据集、标注、任务中心、应用/组件中心），仅保留兼容映射；
- 标注中心文案 189/202 键从 `tgcAihub.annotations.*` 迁到 `data.annotations.*`（新建 data 模块 i18n），
  任务中心文案 58/60 键迁到 `models.tasks.*`；
- 任务中心挂到 `/models/tasks`（侧栏「模型 → 任务中心」），原 `/aihub/dev/tasks` 302；
- `app-owner`（资源归属选择器，被用户设置页复用）迁到 `src/ee/features/app-owner`；
- `HubLayout` / `GlobalNavbar` 移除 `portal-navigation` 依赖（MPA 专用的整页跳转与
  `reloadDocument` 已无意义）。

PR B 落地后的模型域结构（`/models/*`，单一侧栏、单一门控 `useModelsAvailability`）：

| 菜单 | 路由 | 来源 |
|---|---|---|
| 概览 | `/models/overview` | 原模型中心 |
| 模型 → 我的模型 / 微调 / 评测 | `/models/my-models`、`/models/fine-tuning`、`/models/evaluation` | 原模型中心 |
| 模型 → 服务管理（服务/部署/路由/提供方/推理后端/缓存服务） | `/models/management/*` | 原模型中心（带操作，取代轻量只读页） |
| 资源 → 资源概览 / 市场 / 基准 / 模型文件 / GPU 六项 | `/models/resources`、`/models/service/*`、`/models/gpu/*` | 原 models 轻量页 |

去重删除清单（与服务管理页重复且功能更弱）：`models` 的 `service/deployments`、`service/routes`、`service/providers`、`service/backends`、`service/kv-cache`（含 kv-cache 详情页）及其 resource 配置与路由常量。
文案收敛：模型中心 776 处 `tgcAihub.modelCenter.*` 改为 `models.center.*`，词条（zh 676 行 / en 707 行）并入 `models` 命名空间，PR D 删门户时不再丢文案。
「开发 → 深度学习 → 模型微调」与 `/data` 落点同步改为 `/models/fine-tuning`。

依赖方向约定（PR A 评审结论）：

- **tasks 迁入中立层 `src/ee/features/tasks`，不放进 `models`**：`data/annotations/qa-list` 已依赖 tasks 快照，而 `model-center/job-create-dialog` 依赖 `data/datasets`；tasks 若归 `models` 会形成 `data ⇄ models` 双向依赖。
- PR A 遗留的三处过渡依赖均已就地注释，随 PR B/D 收敛：`tgc-aihub/manifest.ts` 与 `src/aihub/router.tsx` 引用 `data/annotations`（门户壳反向依赖）、`data/annotations/qa-list` 引用 `tgc-aihub/tasks`。
- 旧入口 `/aihub/dev/annotations/*` 只有登录保护、不受 `features.aidevops` 门控，与「开发→数据」菜单语义不一致，PR D 统一 302 到 `/data/*` 后删除。
- `data/annotations/{index,home}.tsx` 只服务门户壳，已在文件头标记 LEGACY，随 PR D 删除。

---

## 1. 调研基线

### 1.1 上游能力与真实接口状态（v5 实测）

| 域 | 接口 | 实测结果 | 结论 |
|---|---|---|---|
| 数据集 | `GET /dataset_modelview/api/` | 200，返回 `id/name/version/label/describe/owner/path/download_url/entries_num/features/status` | 列表可用 |
| 数据集 | `GET /dataset_modelview/api/:id` | **500**（`show_expand()` 假定返回体含 `expand`，而 `show_columns` 未含该列） | 详情页不得直调 |
| 数据集 | `GET /dataset_modelview/api/preview/:name/:version` | **500** | 不承诺预览 |
| 数据集条目 | `/dataset_modelview/api/items*`（GET/POST/PATCH/import） | **404**，Aidevops 代码中不存在 | 数据标注工作区阻断 |
| 数据集下载 | `GET /dataset_modelview/api/download/:id` | 可用 | 保留 |
| 团队 | `GET .../team?...&order_column=id` | **400** `Invalid order by column: id` | 改 `order_column=name` → 200 |
| 标注 | `GET /api/v1/annotations/tasks` | 200（当前库无任务，返回空列表） | 多人标注后端可用 |
| 标注平台 | LabelStudio 状态接口 | 200，`{enabled:false, reachable:false}` | 多模态标注不可宣称可用 |

> 原则：以上结论来自联调环境实测，不是文档推断。任何「已实现」的判断必须以接口返回为准。

### 1.2 本轮运行状态与版本基线

| 服务 | 地址 | 结果 |
|---|---|---|
| AgentUI | `http://127.0.0.1:9391` | 200 |
| AgentUI BFF | `http://127.0.0.1:9390` | `/health` 200 |
| Aidevops 后端 | `http://127.0.0.1:5566` | `/login/` 200，管理员登录成功 |
| Aidevops 主前端 | `http://127.0.0.1:3000/frontend/` | 200 |
| Aidevops Vision | `http://127.0.0.1:5174/static/appbuilder/vison/` | 200 |
| AIHub 后端 | `http://127.0.0.1:9490` | `/health` 200，数据库已连接 |

版本基线：

- AgentUI：`b25de38`
- AIHub：`b97b5e4`
- Aidevops：`7297a1217`
- Aidevops Alembic：`f1a2b3c4d5e6`
- AIHub migration：已执行到 `011_annotation_snapshot.sql`

运行修复（联调环境）：

- Aidevops 使用现有运行环境，未新建。
- `kubeflow.ab_user` 原先缺少 `uid_subject`、`uid_auth_version`，已执行仓库自带 Alembic 升级。
- 升级前已做数据库备份。
- 已同步 FAB 权限定义，Admin/Gamma 当前拥有数据集的 `can_list/can_show/can_add/can_edit`。
- `can_delete` 仍未授予，这是后端权限设计，不是前端漏判。

### 1.3 AgentUI 接入点

- 模块注册：`src/features/_registry.ts` 双 glob（`./*/manifest.ts` + `../ee/features/*/manifest.ts`）；`collectRoutes()` 与 `collectNav()` 收集路由与导航。
- 一级菜单渲染：`src/layouts/components/global-navbar.tsx`；非 tgc 门户走 `collectNav()`，仅按 `features` 过滤（当前**没有** `service` 字段）。
- 二级/三级菜单：无全局机制；`HubLayout`（`src/layouts/components/hub-layout.tsx`）左侧栏最贴合（models 方案已计划扩展可选 `group`）。
- 路由常量：`src/constants/routes.ts`；`/data` 与 `/data/*` **未被占用**；`/datasets`、`/dataset/*` 属知识库域，不可复用。
- 代理范式：`bff/src/routes/tgc-aihub.ts`（前缀白名单、注入 `X-Tenant-Id`/`X-User-Id`、3 次熔断 30s 冷却、10MB 请求体、60s 读超时）。
- 能力开关：`bff/src/services/features.ts`（`resolveFeatures` 纯函数 + 进程内缓存）。

### 1.4 已有实现盘点

**本仓库（AgentUI `b25de38`）现状**

| 资产 | 位置 | 结论 |
|---|---|---|
| 「数据」一级菜单 / `src/features/data` | 不存在 | 本仓库尚未落地数据菜单代码 |
| `/data/*` 路由 | 未占用 | 可新增，不与知识库 `/datasets`、`/dataset/*` 冲突 |
| 标注 5 页 UI | `src/ee/features/data/annotations/{home,qa-list,qa-new,qa-detail,qa-annotate}.tsx` | 组件可复用，需改路由与 i18n 命名空间（v0.8 已从 `tgc-aihub/annotations` 迁入 data 模块） |
| 标注 API 客户端 | `src/ee/features/data/annotations/api.ts` | 18 个端点封装，可平移（v0.8 已迁入） |
| tgc-aihub 代理 | `bff/src/routes/tgc-aihub.ts` | 标注通道零新增 |
| 知识库数据集版本页 | `src/pages/dataset/versions/*` + `features/datasets/*` | 属知识库域，**不是** Aidevops 数据集版本 |
| `useServiceHealth` / `service-health` 路由 | 未实现 | 仅 models 方案设计 |
| uid `/api/system/services` | 未实现 | 仅 `intellect-uid/docs/analysis/2026-12-05-*` 设计 |

**联调副本（v5 实测）与仓库的差异**

v5 的「页面骨架已存在」描述的是联调环境中的工作副本（含 `/data/media/datasets`、`/data/annotations`、`/data/multi-annotation` 页面与 `bff/src/routes/aidevops.ts`）。本仓库 `b25de38` 尚未包含这些文件，因此：

1. 本方案按「先建骨架、再按 v5 约束补齐」执行，不假设代码已存在；
2. 若工作副本先行合入，本方案 §2.2 的路由与 §4-§6 的接口约束仍然适用，需逐条比对而不是视为已验收。

> 结论：**约 25% 有现成资产**（标注全链路 + 绑定骨架），数据集、数据标注、多人标注工作台需新建或按 v5 修正。

**1.4.1 扩展机制选型：内置 feature，不是运行时插件**

| 机制 | 用途 | 注册方式 | 本方案 |
|---|---|---|---|
| 编译期 feature（`src/features/*`、`src/ee/features/*`） | 首方功能 | `import.meta.glob` 双 glob 扫 `manifest.ts`，随主包构建 | ✅ **采用** |
| 运行时插件（`src/plugins/`） | 第三方 / 可热插拔应用 | BFF `/plugins` 下发 `app.json`，单文件 ESM | ❌ 不采用 |
| Python 插件（intellect-team `plugins/`） | 智能体工具插件 | 另一套体系 | ❌ 无关 |

理由：数据菜单要复用宿主的**路由树、导航排序、TanStack Query、i18n 与设计系统**；运行插件是隔离 React root，无法参与编译期导航注册，且首方功能引入安装与版本协商成本无收益。

**迁移边界提醒（标注页）**：现有标注页位于 EE overlay（`src/ee/features/tgc-aihub`）。迁入 `src/features/data/pages/*` 后归属变为共享层：

- 若标注是企业版专有能力 → `data/manifest.ts` 的路由/导航需叠加 `moduleContext.isEnterprise`；
- 若无条件开放 → 可直接迁移，但需确认 tgc 五中心 `entries.annotations` 删除后无其他依赖（D-03）。

### 1.5 与 v0.4 的差异（v5 修正）

| 旧方案（v0.4） | v0.5 修正 | 原因 |
|---|---|---|
| 数据菜单包含 SQL 工作台、查询历史 | 本轮删除这两个前端目标 | Excel 本轮只要求数据集、数据标注、多人标注，SQL 工作台不属于验收范围 |
| 标注全部迁到 `/data/annotations` | 数据标注迁入数据菜单，多人标注统一到 `/data/multi-annotation`，旧路径保留重定向 | 两类业务对象不同，不能共用一个页面树 |
| Aidevops 数据集版本复用 tgc `/api/v1/datasets/:id/versions` | 改回 Aidevops 同名多版本模型 | TGC 的 dataset version 与 Aidevops `Dataset.version` 不是同一实体 |
| BFF 透传用户 IdP token | 当前代码实际使用固定管理员服务会话，只适合本地单租户联调 | 代码与旧方案不一致，必须如实标注（§9.2） |
| 数据标注直接调用 Aidevops items 接口 | 保留页面，但在接口未实现前显示阻断态，不返回空表冒充成功 | 当前接口实测 404 |
| LabelStudio 作为可用标注平台 | 仅展示能力探测结果，不承诺可标注 | 当前 LabelStudio 未启用且不可达 |
| 删除功能按 Excel 直接开放 | 后端无 `can_delete` 前不显示删除按钮 | 当前删除必然 403 |

### 1.6 缺口（本方案需闭合）

| 缺口 | 证据 | 影响 |
|---|---|---|
| 无 aidevops 代理（本仓库） | `bff/src/routes` 无 aidevops 路由 | 所有数据请求不可达 |
| 数据集详情 500 | `show_expand()` 依赖 `expand` 列 | 详情页不得直调单条接口 |
| 数据集条目 404 | Aidevops 无 `/dataset_modelview/api/items*` | 数据标注不可闭环 |
| 无 `can_delete` | `base_permissions` 仅 list/show/add/edit | 删除按钮必须隐藏 |
| 团队排序参数错误 | `order_column=id` → 400 | 团队下拉不可用 |
| 数据集无 `dataset_type/publication_status` 正式字段 | 模型无该列 | 只能临时写 `features._agentui` |
| 无文件上传接口 | 仅有 download | 上传入口只能占位 |
| LabelStudio 未启用 | `enabled=false, reachable=false` | 多模态/自动标注不可开放 |
| BFF 固定管理员会话 | `bff/src/routes/aidevops.ts` 用账号密码登录 | 身份、owner、审核不可信 |
| 服务健康探测未实现 | BFF `service-health`、uid services API 均无 | 门控目标态未落地（不阻塞本期） |

---

## 2. 信息架构

### 2.0 本期范围（In / Out）

| 范围 | 内容 | 处理 |
|---|---|---|
| ✅ In | 数据集管理：列表、详情、新建/编辑、历史版本、成员授权、下载、标注绑定 | 全量重构 UI，消费 Aidevops API（§4 / §7.5-§7.9） |
| ✅ In | 数据标注：数据集条目工作区（Prompt / Response / 导入 / 发布） | 页面完成，接口未就绪时阻断（§5） |
| ✅ In | 多人标注：任务、分配、进度、审核、导出 | 迁移并重路由，消费 AIHub API（§6） |
| ✅ In | 元数据只读：库表 / 指标 / 维表 | 保留既有规划，不在 v0.6 细化 |
| ❌ Out | ontoweb-kg 知识图谱中的数据相关功能（取数、图谱构建、实体/关系数据） | **本轮不做**，后续补充；数据菜单不与 `/knowledge/kg` 互跳 |
| ❌ Out | 团队管理：团队创建/编辑/归档、团队成员维护、团队角色配置 | **另立方案**；本方案只读取团队与成员用于数据集授权/任务分配 |
| ❌ Out | SQL 工作台、查询历史 | v5 已移出（D-20） |
| ❌ Out | LabelStudio 多模态标注上线、自动标注 | 能力不可用，仅展示状态（§9.7）；**账号集成另立项目**（§9.8） |
| ❌ Out | 数据集文件上传、发布、删除（本期） | 后端能力缺失（D-04 / D-23） |

> 边界说明：数据集「成员授权」属于**数据集资源级授权**，不是团队管理。AgentUI 只提供「把某个团队/成员加入该数据集并指定角色」的操作，不提供团队本身的增删改。

### 2.1 一级菜单

| 属性 | 取值 |
|---|---|
| 菜单名 | 数据 |
| 路径 | `/data` |
| 图标 | `LucideDatabase` |
| 门控 | 本期：`feature: 'aidevops'`（静态能力开关）；目标态追加 `service: 'aidevops'`（§9.6） |
| 排序 | `order: 95` |
| pathMap | `['/data']` |
| testId | `nav-data` |

> 排序依据（代码实测）：tasks/chats `10`、agents/knowledge `20`、uid `25`、datasets `30`、searches `40`、memories `50`、files/tgc-aihub `60`、applications `70`、aihub `90`；models 计划 `105`。本方案取 `95`。
>
> 命名冲突提醒：现有 `datasets`（知识库数据集，order `30`）与「数据 → 数据集」（Aidevops 媒体数据集）名称近似，文案需区分（§18 待定第 5 项）。
>
> 该菜单只出现在根门户（agentui 本体）。tgc 五中心形态（`features.tgcAihub === true`）不新增中心。

### 2.2 v0.5 目标路由

为减少书签破坏，数据集沿用 `/data/media/datasets`：

| 页面 | 路由 | 归属 |
|---|---|---|
| 数据入口 | `/data` | 重定向到数据集列表 |
| 数据集列表 | `/data/media/datasets` | 数据 |
| 数据集详情 | `/data/media/datasets/:datasetId` | 数据 |
| 数据集版本 | `/data/media/datasets/:datasetId/versions` | 数据 |
| 数据集成员 | `/data/media/datasets/:datasetId/members` | 数据 |
| 数据标注列表 | `/data/annotations` | 数据 |
| 数据标注工作区 | `/data/annotations/:datasetId` | 数据 |
| 多人标注列表 | `/data/multi-annotation` | 数据 |
| 新建多人标注 | `/data/multi-annotation/new` | 数据 |
| 多人标注详情 | `/data/multi-annotation/:id` | 数据 |
| 多人标注工作台 | `/data/multi-annotation/:id/annotate` | 数据 |
| 库表 | `/data/metadata/tables` | 数据，保留 |
| 指标 | `/data/metadata/metrics` | 数据，保留 |
| 维表 | `/data/metadata/dimensions` | 数据，保留 |

**移出本期**：`/data/explore`（SQL 工作台）、`/data/explore/history`（查询历史）。相关设计保留在 v0.4 历史版本中，不在本期实现与验收。

### 2.3 旧路径兼容

```text
/aihub/dev/datasets/*             -> /data/media/datasets/*
/aihub/dev/annotations/data/*     -> /data/annotations/*
/aihub/dev/annotations/multi/*    -> /data/multi-annotation/*
/aihub/dev/annotations/qa/*       -> /data/multi-annotation/*
```

兼容期保留一个小版本，然后从 AIHub 开发中心菜单移除重复入口（删除项写入 P1 清单，避免永久残留）。

### 2.4 侧栏标签

```text
数据集
数据标注
多人标注
库表
指标
维表
```

原有 AIHub 开发中心中的「数据集」「标注中心」如保留，只作为跳转别名，不再形成第二套独立入口。

### 2.5 与既有功能的关系

| 既有功能 | 关系 | 处理 |
|---|---|---|
| `/aihub/dev/annotations`（QA 标注 5 页） | 同一后端 annotation API | **迁移 + 拆分**：标注任务/分配/审核迁到 `/data/multi-annotation`；数据集条目标注迁到 `/data/annotations` |
| 知识库数据集（`/knowledge/dataset`、`/dataset/*`） | tgc-aihub datasets 域 | 保持不变；可作为多人标注的数据源 |
| AIHUB 资源市场 `/hub`（含数据集资产） | 资产发布/安装 | 保持不变；与媒体数据集无重叠，文案区分 |
| 元数据 vs 知识图谱 `/knowledge/kg` | 数仓库表目录 vs 图谱构建 | 保持不变，互不跳转 |
| 任务中心（`/aihub/dev/tasks`） | 标注任务已投影进任务中心 | 保持不变；页面只认 annotation API 或统一任务中心之一，不做双数据源 |

---

## 3. 业务对象边界

| 对象 | 主键/来源 | 用途 | 禁止混用 |
|---|---|---|---|
| Aidevops 媒体数据集 | Aidevops `Dataset.id` | 名称、版本、文件、条目、标注结果 | 不能直接调用 tgc knowledge dataset API |
| 数据集条目 | Aidevops dataset item | Prompt、Response、导入、新增、发布 | 当前后端尚无正式接口 |
| 多人标注任务 | tgc-aihub `annotation_task.id` | 任务分配、进度、审核 | 不与 Aidevops dataset ID 混淆 |
| 知识库数据集 | tgc knowledge dataset | 知识库文档/chunk | 仅作为多人标注可选来源，不冒充媒体数据集 |

Aidevops 数据集成员继续复用 tgc-aihub 通用资源成员表，资源 ID 固定为：

```text
aidevops:<datasetId>
```

这样可以保留现有 `resource_member` 能力，但必须统一由一个适配层生成 ID，页面不能各自拼接。

---

## 4. 数据集功能设计

### 4.1 列表

列表字段按 Excel 46-47：

```text
名称
版本
发布状态
数据类型
描述
数据量
创建时间
操作
```

当前 Aidevops 可稳定返回的字段：

```text
id
name
version
label
describe
owner
path
download_url
entries_num
features
status
```

前端处理：

- 名称、标签、描述做客户端去抖和服务端筛选。
- `dataset_type` 不能直接依赖 Aidevops 字段，当前模型没有该列。
- 短期从 `features` 中的前端元数据键读取，例如：

```json
{
  "_agentui": {
    "datasetType": "qa",
    "publicationStatus": "draft"
  }
}
```

- 这只是前端临时兼容，不作为最终业务字段。要满足搜索、发布、训练链路，后端应补正式字段（R-20）。

### 4.2 详情

当前详情接口 500 的根因是 Aidevops `show_expand()` 假定返回体一定包含 `expand`，而 `show_columns` 未包含该列。

前端不能把 500 显示成「数据集不存在」。立即方案：

1. 详情页优先使用路由 state 中的列表行。
2. 页面刷新时调用列表接口，按 `id` 精确过滤。
3. 不调用当前 `GET /dataset_modelview/api/:id`。
4. 后端修复后再恢复单条详情请求。

### 4.3 新建和编辑

Excel 要求字段：

```text
名称
类型
版本
描述
```

Aidevops 实际可写字段：

```text
name
version
label
describe
owner
path
download_url
features
expand
```

表单规则：

- `name`：`^[a-z][a-z0-9_]*[a-z0-9]$`，最长 50。
- `version`：`^[a-z0-9_.-]*$`。
- `owner`：逗号分隔，`*` 表示公开。
- `features`：必须是 JSON 对象；前端不保存非法 JSON。
- 类型先映射到 `features._agentui.datasetType`。
- 编辑仅对 admin、创建者或 owner 显示。

当前权限表已同步 `can_add/can_edit`，但前端仍需根据 403 返回真实错误，不自行假定管理员一定可写。

### 4.4 删除

Excel 要求创建者可以删除，但 Aidevops 当前：

```python
base_permissions = ['can_list', 'can_show', 'can_add', 'can_edit']
```

没有 `can_delete`。结论：

- 前端隐藏删除按钮。
- 不通过 `PUT` 或状态字段伪造删除。
- 后端补 `can_delete` 和创建者校验后再开放（D-23）。

### 4.5 版本

Aidevops 的版本是：

```text
同名 Dataset 的多行记录，version 字段不同
```

不是 tgc-aihub 的 `dataset_version` 表。v0.5 版本页：

- 调用 Aidevops 列表，按 `name` 聚合。
- 展开 `children`。
- 新增版本 = 复制当前数据集基本信息，生成同名新 version 记录。
- 删除版本 = 当前不可用，因为 Aidevops 删除未开放。
- 不使用 `/api/v1/datasets/:id/versions`（D-21）。

### 4.6 成员权限

> 范围约束：本节只做**数据集资源级授权**（把已有团队/成员加入数据集并指定角色），**不做团队管理**（团队与成员的增删改另立方案）。成员选择器只读取 Aidevops 团队/成员只读接口，不提供「新建团队」「编辑团队成员」入口。

用户期望：添加团队成员、配置 viewer/editor/owner、移除成员。可复用 tgc-aihub 通用资源成员 API：

```text
GET    /api/v1/resources/dataset/aidevops%3A<id>/members
POST   /api/v1/resources/dataset/aidevops%3A<id>/members
DELETE /api/v1/resources/dataset/aidevops%3A<id>/members/<memberId>
```

前端还需：

- 从 Aidevops 团队接口选择成员，不手工输入裸 ID。
- 显示成员名称，不仅显示 ID。
- 当前 BFF 固定管理员会话只适合联调，生产必须让真实用户 ID 进入资源成员域。

### 4.7 上传和发布

当前缺口：

- Aidevops 前端没有对媒体数据集文件的通用上传接口。
- `download` 可用，但没有对应上传闭环。
- `publication_status` 不是 Aidevops 正式字段。
- 发布按钮当前禁用是正确行为。

前端只保留：

- 上传入口占位，明确「后端未接入」。
- 发布入口占位，不伪造成功。
- 训练是否可用由下游真实状态决定。

### 4.8 团队接口契约

`listAidevopsTeams()` 当前使用 `order_column=id`，实际返回：

```json
{
  "status": 1,
  "message": "Invalid order by column: id"
}
```

可用参数为 `order_column=name`。这是前端可立即修复的问题；修复后团队下拉才可用于成员权限和多人标注分配（D-25）。

---

## 5. 数据标注

### 5.1 Excel 要求

- 数据集与版本列表。
- 按名称、标签、描述搜索。
- 展示 Prompt、Response。
- 单条标注。
- 手动输入问题和回答。
- 批量导入。
- 新增数据。
- 发布后回到数据集。

### 5.2 当前实现问题

前端调用：

```text
GET   /dataset_modelview/api/items
POST  /dataset_modelview/api/items
PATCH /dataset_modelview/api/items/:itemId
POST  /dataset_modelview/api/items/import
```

以上接口在 Aidevops 当前代码中不存在，实测 404。因此：

- 列表可以选择 Aidevops 数据集。
- 进入工作区后会提示「Aidevops 数据集条目接口未就绪」。
- 新增、导入、保存按钮不可用。
- 这不是绕过登录导致，而是后端契约缺失。

### 5.3 前端保留设计

工作区不删除，先完成可验证的 UI：

```text
数据集标题
版本
状态筛选：全部、未标注、有标注、已审核
Prompt 列
Response 列
标注按钮
新增
导入
刷新
```

接口未就绪时：

- 只发一次探测请求。
- 显示阻断态。
- 不重复轮询。
- 不把空数组显示成「暂无数据」。

### 5.4 后端最小契约

要满足 Excel，Aidevops 至少需要：

| 方法 | 路径 | 作用 |
|---|---|---|
| GET | `/dataset_modelview/api/items?datasetId=&version=&segment=&status=&page=&page_size=` | 条目列表 |
| POST | `/dataset_modelview/api/items` | 新增单条 |
| PATCH | `/dataset_modelview/api/items/:itemId` | 保存标注 |
| POST | `/dataset_modelview/api/items/import` | 批量导入 |
| POST | `/dataset_modelview/api/items/publish` | 发布当前版本 |

「数据标注」和「多人标注」不能共用这套未实现接口。多人标注继续使用 AIHub annotation API（D-24）。

### 5.5 发布到数据集

Excel 的「发布后展现在数据集中」应映射为：

```text
标注结果写入 Aidevops 数据集的新版本
发布状态改为 published
训练侧读取 published 版本
```

当前没有这条后端链路，前端不能仅修改页面状态。

---

## 6. 多人标注

### 6.1 后端已具备

tgc-aihub-backend 已具备：

```text
任务列表、创建、修改、删除
任务分配、取消分配、结束分配
进度查询
任务条目
我的标注记录读写
提交完成
停止任务
记录列表
单条审核、批量审核
JSONL/CSV 导出
Prompt 快照
```

实测 `GET /api/v1/annotations/tasks` → 200；当前数据库无任务，因此返回空列表。

### 6.2 当前前端缺口

已有页面：任务列表、新建任务、任务详情、分配、进度、标注工作台。

仍需补齐：

- 新建任务的数据源只支持知识库数据集、文档、chunk，不能选择 Aidevops 数据集和版本。
- 成员与审核员目前是手工输入 ID，Excel 要求选择标注团队。
- 后端已有记录列表、单条审核、批量审核、导出，但页面尚未接入。
- 任务状态与任务中心存在双数据源倾向，页面应只认 annotation API 或统一任务中心之一。

### 6.3 创建任务

字段：

```text
任务名称
数据源类型
数据集
数据集版本
标注说明
任务模式
是否审核
截止时间
```

数据源策略：

1. Aidevops 数据集条目接口未实现前，不显示 Aidevops 选项，或显示禁用态。
2. 知识库数据集继续作为当前可用源。
3. Aidevops items 接口完成后，再通过来源适配器生成复合 item ID：

```text
aidevops:<datasetId>~<version>
dv|<datasetId>|<version>|<segment>|<rowIndex>
```

### 6.4 任务分配

Excel 要求：选择标注团队、每人标注数量、是否审核、任务截止日期。前端设计：

- 团队下拉来自 Aidevops team API，使用 `order_column=name`，不要使用 `id`。
- 成员列表来自 team member API。
- userId 使用稳定的统一身份 ID，不用显示名。
- 按成员显示配额、审核员、已标注数、进度。
- 支持添加、移除、结束分配。
- 保存前校验：配额之和不得大于任务条目总数。

注意：固定管理员会话下，所有任务都会落成同一个管理员身份。生产环境必须接入真实用户或统一服务身份映射。

### 6.5 进度、审核、导出

页面补齐：

- 进度页：标注员、已标注、配额、进度、审核员、审核进度、通过率。
- 审核页：记录列表、筛选、单条通过/驳回、批量通过/驳回。
- 导出：JSONL/CSV。

对应后端接口已经存在，前端只要接入，不应另造任务状态。

---

## 7. 布局、组件与错误态

### 7.1 页面骨架

```
┌──────────────────────────────────────────────────────────────┐
│ 顶栏：首页 任务 知识 数据 模型 资源 …（GlobalNavbar，一级）    │
├──────────────┬───────────────────────────────────────────────┤
│ 侧栏 264px   │ 内容区                                        │
│ ▾ 数据集     │ PageHeader（标题 + 范围说明 + 主操作）          │
│   数据标注   │ Panel / DataTable / 详情 Sheet                 │
│   多人标注   │                                               │
│ ▾ 元数据     │                                               │
│    库表      │                                               │
│    指标      │                                               │
│    维表      │                                               │
└──────────────┴───────────────────────────────────────────────┘
```

- 复用 `HubLayout`，按 models 方案的增量扩展使用可选 `group`（连续同组项渲染组标题；折叠态只显示组内首项图标）；不传 `group` 的既有页面行为不变。
- `/data` 根的 index loader 重定向到 `/data/media/datasets`。
- 全局降级：`DataServiceGate` 包住所有子路由，能力不可用时不发业务请求。

### 7.2 组件重建映射

| aidevops / FAB | AgentUI 方案 |
|---|---|
| FAB ModelView 列表（服务端 HTML） | `DataTable`（`@tanstack/react-table`）+ `PageToolbar`（搜索/筛选/列设置） |
| FAB `show` 详情页 | `Panel` + `Field` 描述列表，或 720px `Sheet` |
| FAB 新增/编辑表单（WTForms 校验） | react-hook-form + zod（复刻 §4.3 字段与正则） |
| FAB `action`（muldelete / save_store） | `AlertDialog` + 顶部批量操作条；无 `can_delete` 时不渲染 |
| antd `message` | `sonner` |
| `icon_html` / `path_html` 等服务端 HTML | **不渲染**，改为结构化字段 + `TruncatedText` + 链接列表 |
| `@ant-design/icons` | `lucide-react`（stroke 1.5） |

### 7.3 视觉规范

- 容器：`rounded-lg border border-border-button bg-bg-card`；面板内距 `p-4`，区块间距 `gap-3 / gap-4`。
- 文字：页标题 `text-xl font-semibold`；面板标题 `text-sm font-medium`；说明 `text-xs text-text-secondary`。
- 表格密度：行高 `py-2.5`，正文 `text-sm`；数字列右对齐等宽字体。
- 状态：`StatusBadge` 四态（success / warning / danger / neutral）。
- i18n：新增 `data` namespace（zh / en）；顶栏 `header.data` 进共享 `src/locales/{zh,en}.ts`；标注页词条从 `tgcAihub.annotations.*` 抽到 `data.annotations.*`（保留旧 key 一个版本，避免灰度期空白）。

### 7.4 服务与错误态

| 场景 | 触发 | 展示 |
|---|---|---|
| 能力关闭 | `features.aidevops !== true` | `FeatureDisabledState`，不发请求 |
| 上游接口未实现 | BFF 归一为 `501 UPSTREAM_NOT_IMPLEMENTED` | 阻断态「后端接口未就绪」，只探测一次 |
| 上游 5xx | Aidevops 详情/预览 500 | 阻断态 + 「接口异常，非数据为空」，不伪装成「不存在」 |
| 未授权 | `403` | `ForbiddenState`（区分「非责任人」与「租户不允许」） |
| 未认证 | `401` | 重新登录提示，不静默降级到服务账号 |
| 服务不可用（目标态） | `serviceHealth('aidevops') !== healthy` | `ServiceUnavailableState`（最近检测时间 + 自动重试倒计时） |
| 多人标注后端不可用（目标态） | `serviceHealth('tgc-aihub') !== healthy` | 仅多人标注分组不可用，其余分组正常 |
| 上游超时/熔断 | `503` + `Retry-After` | 重试态，显示冷却秒数 |

红线：任何「空数组」只有在接口 200 且结构合法时才展示为空态；404/500/501 一律阻断态。

### 7.5 UI 全量重构：硬约束

本方案与 aidevops 前端**完全解耦**：不复制其页面、不复用其组件、不依赖其路由与静态资源，只消费后端 JSON API。以下为必须遵守的约束：

| 约束 | 说明 | 替代做法 |
|---|---|---|
| 不渲染 `*_html` 字段 | `icon_html`/`path_html`/`download_url_html`/`label_binding_html` 是服务端拼的 HTML，含内联样式与 `onerror` | BFF 剥离，前端用 `label/name/owner/path/download_url/expand` 结构化字段自行渲染 |
| 不使用 FAB 的权限声明 | `_info.permissions` 返回的是**声明式** `base_permissions`，不是当前用户实际权限（RBAC-06） | 由 BFF 计算 `capabilities`（§7.14），前端只读 BFF 结论 |
| 不依赖 antd / FAB ModelView | 表格、表单、弹窗、消息提示全部按 shadcn/ui + Tailwind 重建 | §7.2 映射表 |
| 不内嵌 aidevops 页面 | 不使用 iframe 包 `/frontend/*`、`/static/appbuilder/*` | 原生页面 + API |
| 不复制其路由语义 | `/dataset_modelview/api/*` 只作为 BFF 上游，不暴露给浏览器 | 浏览器统一走 `/api/bff/aidevops/*` |
| 不调用非本期端点 | `/idex/*`、`/notebook*`、`/workflow*`、`/etl*` | BFF 白名单拒绝（§9.3） |
| 不展示敏感字段 | `secret`、`info`、`metric_info` 不进入列表/详情视图模型 | BFF 字段白名单裁剪 |

### 7.6 数据集列表页（`/data/media/datasets`）

**列定义**（按 Excel 46-47，字段来自 Aidevops `list`/`show_columns`）：

| 列 | 数据来源 | 渲染 |
|---|---|---|
| 数据集 | `icon` + `label` + `name` | 40×40 缩略图（无图用占位）+ 中文名 + 英文名等宽小字；SVG 直接内联需过 sanitize |
| 版本 | `version` | `Badge`；存在 `children` 时追加「+N 个版本」 |
| 类型 | `features._agentui.datasetType` | 映射 `qa/multimodal/vision/text/audio`，缺失显示「—」 |
| 发布状态 | `features._agentui.publicationStatus` | `StatusBadge`：draft/published/archived；缺失「—」 |
| 数据量 | `entries_num` | 右对齐；空值「—」 |
| 责任人 | `owner` | Tag 列表；`*` 显示「公开」 |
| 存储 | `storage_class` + `path`/`download_url` 是否存在 | 「本地路径 / 外链 / 对象存储」三态 |
| 状态 | `status` | 原样展示（损坏/正常/未标注/已标注…） |
| 更新时间 | `changed_on` | 本地时区 `YYYY-MM-DD HH:mm` |
| 操作 | 见下 | 行内图标按钮 + 更多菜单 |

> 列字段获取：BFF 通过 `select_columns` 显式请求 `id/name/label/version/owner/features/entries_num/status/storage_class/path/download_url/icon/created_on/changed_on`，不依赖 `list_columns` 中的 `*_html`；上游未返回 `icon` 时使用占位图。

**工具栏**

- 搜索框：名称/标签/描述，300ms 去抖；服务端 `_flt`（`name/label/describe`）+ 客户端收敛。
- 筛选：类型、发布状态、责任人（含「仅我负责」）、状态。
- 排序：仅允许 `id desc`（Aidevops `order_columns=['id']`），其他列不显示排序手柄，避免 400。
- 视图切换：表格 / 卡片（卡片展示预览图 + 名称 + 版本 + 数据量）。
- 主操作：新建数据集；下载、删除、发布按能力显示（§7.14）。

**行操作**

| 操作 | 触发接口 | 显示条件 |
|---|---|---|
| 查看 | 列表行 → 详情路由 | 始终 |
| 编辑 | `PUT /dataset_modelview/api/{id}` | `capabilities.canEdit` |
| 下载 | `GET .../download/{id}` | `capabilities.canDownload` 且存在 `path`/`download_url`/对象存储 |
| 去标注 | `label_open` 动作 | 已配置 `expand.label_project_id` 且标注平台 `enabled ∧ reachable` |
| 导出标注 | `label_export` 动作 | 已配置项目 ID 与结果目录，且 `canEdit` |
| 生成训练数据 | `label_convert` 动作 | 已存在导出文件，且 `canEdit` |
| 备份 | `save_store` 动作 | `canEdit`（异步任务，展示「已提交」） |
| 删除 | `DELETE /dataset_modelview/api/{id}` | 本期不显示（后端无 `can_delete`） |

**分页与 URL 同步**：`page/pageSize/q/type/status/owner` 全部写入 query string，刷新可复现。

### 7.7 数据集详情页（`/data/media/datasets/:datasetId`）

数据来源：路由 state 中的列表行 → 否则列表接口按 `id` 精确筛选（§4.2）；不调用 500 的详情接口。

**头部**：图标、`label`、`name@version`、`status` 徽标、`owner`、主操作（编辑 / 下载 / 去标注 / 更多）。

**Tab 结构**

| Tab | 内容 | 字段 |
|---|---|---|
| 概览 | 描述列表（两列） | `describe`、`source_type`、`source`、`industry`、`field`、`usage`、`research`、`years`、`file_type`、`storage_class`、`storage_size`、`entries_num`、`duration`、`price`、`status`、`created_by`、`changed_by`、`created_on`、`changed_on` |
| 文件与下载 | 路径列表 + 下载按钮 + 外链 | `path`（逐行渲染为文件名/路径 + 复制）、`download_url`（外链列表）、`url`（相关网址） |
| 历史版本 | 同名多版本表格 | §7.9 |
| 标注绑定 | 项目 ID、结果目录、预标注后端、任务类型、目标类别 | `expand.label_*`；只读展示 + 编辑入口 |
| 成员 | 资源成员列表 | §7.10 |

**空值与异常**

- 字段为空统一「—」，不隐藏行，避免用户误以为数据丢失。
- 数字类（`entries_num`/`storage_size`/`duration`/`price`）原样展示为主，能解析为数值时右对齐。
- `features`/`expand` 非法 JSON：展示原文 + 「格式错误」提示，不阻塞页面。

### 7.8 新建 / 编辑数据集

表单分区与字段（`add_columns` + `expand_columns`）：

| 分区 | 字段 | 控件 / 规则 |
|---|---|---|
| 基本信息 | `name` | 必填；`^[a-z][a-z0-9_]*[a-z0-9]$`；≤50；**编辑态只读**（改名会破坏同名版本聚合） |
| | `label` | 必填，中文名 |
| | `version` | 必填，默认 `latest`；`^[a-z0-9_.-]*$` |
| | `describe` | 必填，多行 |
| | `status` | 下拉：损坏/正常/未购买/已购买/未标注/已标注/未校验/已校验 |
| 分类 | `industry`、`field`、`source_type`、`source`、`usage`、`research`、`years`、`file_type` | 可输入下拉（与后端 choices 对齐），`file_type` 多选 |
| 存储 | `storage_class`、`storage_size`、`entries_num`、`duration`、`price` | 文本；`path` 多行；`download_url` 多行 URL；`url` 多行相关网址 |
| | `icon` | URL 或 SVG 源码；SVG 需提示「将按安全策略清洗」 |
| 权限 | `owner` | 成员选择器（用户/团队）→ 逗号串；显式开关「公开（`*`）」；默认不公开 |
| 特征列 | `features` | JSON 编辑器 + 实时校验（对象）；提供模板插入；非法 JSON 禁止提交 |
| 业务扩展 | `features._agentui.datasetType`、`features._agentui.publicationStatus` | 类型下拉 / 发布状态下拉；标注「临时字段，后端补正式列后迁移」 |
| 标注绑定 | `expand.label_project_id` | 数字串，可空 |
| | `expand.label_result_dir` | 必须以 `/mnt/` 开头，可空 |
| | `expand.label_backend_url` | `http(s)://`，可空 |
| | `expand.label_task_type` | `yolo` / `llm` |
| | `expand.label_classes` | 逗号分隔 |

**提交行为**

1. 前端 zod 校验 → 2. 序列化 `features`/`expand` 为 JSON 字符串 → 3. `POST`/`PUT` → 4. 成功后失效列表/详情 query；失败按 §7.14 展示 `403/422/500` 原文。
2. `features` 与 `expand` 合并写：保留未知键，不整块覆盖（避免后端其他消费方丢字段）。
3. 编辑入口仅对 admin、`created_by`、`owner` 成员显示；即使显示，403 也要有可读提示（§10 RBAC-06）。

### 7.9 历史版本页（`/data/media/datasets/:datasetId/versions`）

- 数据：列表接口按 `name` 聚合，当前行 `children` 为历史版本（Aidevops `pre_list_res` 语义）。
- 列：版本、状态、数据量、存储大小、创建人、创建时间、操作（查看/下载）。
- 主操作「新增版本」：复制当前数据集基本信息（`name` 固定、`version` 手填、`owner` 继承）→ 创建同名新记录。
- 删除版本：不显示（Aidevops 无 `can_delete`）。
- 明确不调用 `/api/v1/datasets/:id/versions`（D-21）。

### 7.10 数据集成员页（`/data/media/datasets/:datasetId/members`）

| 元素 | 说明 |
|---|---|
| 成员列表 | 头像/名称/账号/角色/来源（团队或个人）/加入时间 |
| 角色 | `viewer` / `editor` / `owner` 三档；角色文案与权限说明用 Tooltip |
| 添加成员 | 选择器只读既有团队/成员接口（不提供建团队、改团队）；支持按团队批量加入 |
| 移除成员 | 二次确认；`owner` 至少保留一人 |
| 状态 | 资源成员接口不可用时显示阻断态，不显示空表 |

> 依赖：`GET/POST/DELETE /api/v1/resources/dataset/aidevops%3A<id>/members`。当前身份为固定管理员会话时，成员 ID 不可信，页面需标注「联调态」（§9.2）。

### 7.11 数据标注工作区（`/data/annotations/:datasetId`）

| 区域 | 内容 |
|---|---|
| 头部 | 数据集 `label`/`name`、版本选择、`owner`、返回列表 |
| 筛选 | 状态（全部/未标注/有标注/已审核）、`segment`、关键词 |
| 表格 | 序号、Prompt、Response、状态、更新时间、操作（标注） |
| 编辑面板 | 右侧 `Sheet`：Prompt（多行）、Response（多行）、保存；支持上下条切换 |
| 主操作 | 新增、导入（JSONL/CSV）、发布、刷新 |
| 阻断态 | 首次进入只探测一次 `GET /dataset_modelview/api/items`；404/501 → 整页阻断态「Aidevops 数据集条目接口未就绪」，禁用新增/导入/发布/保存，不轮询 |

接口契约见 §5.4；在接口就绪前，页面可作为「能力展示 + 阻断」交付，不计入前端闭环验收。

### 7.12 多人标注页（`/data/multi-annotation/*`）

迁移现有 AgentUI 5 页并重路由（不新建重复页面）：

| 页面 | 路由 | 关键内容 |
|---|---|---|
| 任务列表 | `/data/multi-annotation` | 任务名、数据源、条目数、已标注、进度、状态、创建人、截止时间、操作 |
| 新建任务 | `/data/multi-annotation/new` | 任务名、数据源类型（当前仅知识库数据集可用）、数据集/版本、标注说明、任务模式、是否审核、截止时间 |
| 任务详情 | `/data/multi-annotation/:id` | Tab：概览 / 分配 / 进度 / 审核 / 记录 / 导出 |
| 标注工作台 | `/data/multi-annotation/:id/annotate` | 左侧条目导航、中间 Prompt/Response（Prompt 快照）、右侧标注表单、提交/保存草稿 |
| 审核 | 详情内 Tab | 记录列表、筛选、单条通过/驳回、批量通过/驳回 |
| 导出 | 详情内操作 | JSONL / CSV 下载 |

约束：任务状态只认 AIHub annotation API；不引入第二套任务状态；成员/审核员选择复用团队只读接口。

### 7.13 标注平台状态与数据集动作

**状态卡**（数据集详情 / 数据标注页顶部或侧栏）：

- 读 `GET /api/v1/label_platform/status`：`enabled`、`reachable`、`checked_at`。
- `enabled=false` → 灰态「标注平台未启用」；`enabled=true ∧ reachable=false` → 警示态「标注平台不可达」，保留重试。
- 不展示后端 `reason` 原文（可能含内网地址），仅展示分类文案。

**动作映射**（aidevops `@action` → AgentUI）：

| 后端动作 | AgentUI 表现 | 前置 | 失败处理 |
|---|---|---|---|
| `label_open` | 「去标注」→ 新窗口打开 LS 项目 | 已绑定项目 + 平台可用 | 400 → toast 原文 |
| `label_export` | 「导出标注」→ 进度态 → 成功展示条数与路径 | 已绑定项目与结果目录 | 400 → toast；不改本地状态 |
| `label_convert` | 「生成训练数据」→ 成功展示统计 | 已有导出文件 | 400 → toast |
| `save_store` | 「备份」→ 提交异步任务提示 | `canEdit` | 静默失败改为明确 toast |

### 7.14 状态矩阵与权限渲染

**页面状态**

| 场景 | 表现 | 重试 | CTA |
|---|---|---|---|
| 加载中 | 骨架屏（表格 8 行） | — | 禁用 |
| 空列表 | 空态插图 + 「新建数据集」 | 手动刷新 | 新建 |
| 记录不存在（404 + 资源语义） | 「数据集不存在或已删除」 | 返回列表 | 返回 |
| 端点缺失（404 + 端点语义 → BFF 501） | 阻断态「后端接口未就绪」 | 刷新一次 | 无 |
| 上游 500 | 阻断态「接口异常」+ 追踪 ID | 重试按钮 | 无 |
| 403 | 「无权限」+ 原因（非责任人 / 角色不足） | 无 | 无 |
| 401 | 登录过期提示 | 重新登录 | 登录 |
| 服务不可用（目标态） | 全局降级页 | 倒计时 | 无 |

**权限渲染（capability）**

BFF 在列表/详情响应中附带 `capabilities`（服务端计算，前端不推导）：

```json
{
  "capabilities": {
    "canEdit": true,
    "canDelete": false,
    "canDownload": true,
    "canAnnotate": true,
    "canExportAnnotation": true,
    "canManageMembers": true,
    "canCreateVersion": true
  }
}
```

计算规则（BFF）：

- `canEdit` = 上游 `can_edit` 声明 ∧ 用户是 admin/`created_by`/`owner` 成员（服务端复算，不信任前端）。
- `canDelete` = 上游 `can_delete` 已授予 ∧ 行级条件（本期恒 `false`）。
- `canDownload` = 行可见 ∧ 存在可下载来源。
- `canAnnotate` = 标注平台 `enabled ∧ reachable` ∧ 已绑定项目。
- `canExportAnnotation` = `canEdit` ∧ 已绑定项目与结果目录。
- `canManageMembers` = `canEdit`（目标态改为资源 owner 角色）。

> 该 `capabilities` 是 UI 渲染依据，不是安全边界；安全边界仍在 BFF + 上游（§10.4）。

---

## 8. 代码结构设计

### 8.1 目录

```
src/features/data/
├── manifest.ts                 # routes + nav（feature: 'aidevops', order: 95）
├── routes.ts                   # DataRoutes 常量
├── layout.tsx                  # HubLayout + 分组侧栏 + Outlet
├── gate.tsx                    # DataServiceGate / UpstreamBlockedState（§7.4）
├── types.ts                    # 视图模型、FAB 归一类型、能力状态枚举
├── api/
│   ├── client.ts               # /api/bff/aidevops 客户端（信封归一、分页、错误码、blob）
│   ├── datasets.ts             # 列表（详情走列表精确筛选）/ 增改 / 版本聚合 / download
│   ├── members.ts              # /api/v1/resources/dataset/aidevops:<id>/members
│   ├── items.ts                # 数据标注条目（接口未就绪时返回 UPSTREAM_NOT_IMPLEMENTED）
│   └── annotations.ts          # 从 tgc-aihub/annotations/api.ts 平移（改 base 常量引用）
├── hooks/                      # DataKeys 工厂 + useXxxQuery / useXxxMutation
├── pages/
│   ├── media/{datasets,dataset-detail,dataset-versions,dataset-members}/
│   ├── annotations/{list,workspace}/          # 数据标注
│   └── multi-annotation/{list,new,detail,annotate}/   # 多人标注（由 tgc-aihub 迁移）
├── components/
│   ├── data-table.tsx
│   ├── page-toolbar.tsx
│   ├── status-badge.tsx
│   ├── capability-blocked.tsx  # 统一阻断态（接口未就绪/500/403）
│   ├── version-expand.tsx      # 同名多版本展开
│   └── owner-tags.tsx
├── __tests__/                  # 白名单/归一/门控/阻断态
└── locales/{zh,en}.ts
```

分层约束：`pages → hooks → api → client.ts`；hooks 不直接 import 请求工具；每域导出 `DataKeys` 工厂，`useQuery` 与 `invalidateQueries` 同源引用。

### 8.2 manifest 骨架

```ts
const definition: ModuleDefinition = {
  name: 'data',
  order: 94,
  enabled: () => true,
  routes: [
    {
      path: '/',
      Component: () => import('@/layouts/root-layout'),
      children: [
        {
          path: '/data',
          Component: () => import('./layout'),
          children: [
            { index: true, loader: () => redirect(DataRoutes.Datasets) },
            { path: 'media/datasets', Component: () => import('./pages/media/datasets') },
            { path: 'media/datasets/:datasetId', Component: () => import('./pages/media/dataset-detail') },
            { path: 'media/datasets/:datasetId/versions', Component: () => import('./pages/media/dataset-versions') },
            { path: 'media/datasets/:datasetId/members', Component: () => import('./pages/media/dataset-members') },
            { path: 'annotations', Component: () => import('./pages/annotations/list') },
            { path: 'annotations/:datasetId', Component: () => import('./pages/annotations/workspace') },
            { path: 'multi-annotation', Component: () => import('./pages/multi-annotation/list') },
            { path: 'multi-annotation/new', Component: () => import('./pages/multi-annotation/new') },
            { path: 'multi-annotation/:id', Component: () => import('./pages/multi-annotation/detail') },
            { path: 'multi-annotation/:id/annotate', Component: () => import('./pages/multi-annotation/annotate') },
            { path: 'metadata/tables', Component: () => import('./pages/metadata/tables') },
            { path: 'metadata/metrics', Component: () => import('./pages/metadata/metrics') },
            { path: 'metadata/dimensions', Component: () => import('./pages/metadata/dimensions') },
          ],
        },
      ],
    },
  ],
  nav: [{
    path: '/data',
    labelKey: 'header.data',
    icon: LucideDatabase,
    order: 95,
    feature: 'aidevops',
    pathMap: ['/data'],
    testId: 'nav-data',
  }],
  i18n: { namespaces: ['data'], lazy: { zh: () => import('./locales/zh'), en: () => import('./locales/en') } },
};
```

> `service: 'aidevops'` 字段在 service-health 落地后再补（§9.6），本期不引入该依赖。

### 8.3 需触达的共享文件（最小改动）

| 文件 | 改动 | 性质 |
|---|---|---|
| `src/constants/routes.ts` | 新增 `Data` 与 §2.2 子路由常量 | 增量 |
| `src/locales/{zh,en}.ts` | 新增 `header.data`、`data.*` | 增量 |
| `src/features/_types.ts` | `NavItem` 增 `service?: string`（与 models 方案同一改动） | 增量（目标态） |
| `src/features/_registry.ts` | `collectNav()` 透传 `service` | 增量（目标态） |
| `src/layouts/components/global-navbar.tsx` | 导航可见性接入 `useServiceHealth` | 增量（目标态） |
| `src/layouts/components/hub-layout.tsx` | `items` 支持可选 `group` | 增量，默认行为不变 |
| `src/ee/features/tgc-aihub/nav.ts` | 删除 `annotations` 入口；旧路径重定向 | 迁移 |
| `bff/src/services/features.ts` / `types/features.ts` | 新增 `aidevops` 能力 | 增量 |
| `bff/src/index.ts` | 注册 `aidevops` 路由 | 增量 |
| `bff/src/routes/tenant-bindings.ts` + `types/stores.ts` | tenant 记录新增 `aidevopsBaseUrl`（目标态） | 增量 |
| `src/hooks/use-service-health.ts` | 新增（与 models 方案共用，目标态） | 增量 |

---

## 9. 数据层与 BFF

### 9.1 通道总览

| 用途 | 浏览器请求 | BFF 上游 | 鉴权（当前） |
|---|---|---|---|
| 数据集 / 成员 / 条目 | `/api/bff/aidevops/*` | `${AIDEVOPS_BASE_URL}/*` | 固定管理员服务会话（§9.2） |
| 多人标注 | `/api/bff/tgc-aihub/api/v1/annotations/*`（既有） | `${TGC_AIHUB_BASE_URL}/api/v1/*` | BFF 注入 `X-Tenant-Id`/`X-User-Id`（既有） |
| 服务健康（目标态） | `/api/bff/service-health` | `${UID_BASE_URL}/api/system/services` | `X-UID-Service-Token`（models 方案） |
| 能力开关 | `/api/bff/features` | — | 会话 |

### 9.2 服务身份：现状与目标态

**当前实现（v5 实测，必须如实标注）**

`bff/src/routes/aidevops.ts` 的实际行为：

```text
使用 AIDEVOPS_USERNAME / AIDEVOPS_PASSWORD 登录
缓存 session cookie 30 分钟
浏览器只带 imt_token，不下发 Aidevops 管理凭据
```

优点：本地使用简单；浏览器不接触 Aidevops 管理密码。

限制：

- 所有用户共享 admin 会话。
- 无法区分创建者、owner、审核员。
- 不按租户解析 Aidevops 地址。
- 没有路径白名单和写操作总开关。
- 不能直接作为多租户生产方案。

定位：**本地单租户 + 功能联调可用；多租户生产不可用。** 因此 v0.4 中「透传用户 IdP token」的结论降级为**生产目标态**（D-02/D-14/D-15/D-18 仍然有效，但不再声称已实现）。

上线前至少补：

1. 路径白名单。
2. 请求体大小限制。
3. 登录失败不返回裸 500。
4. 写开关。
5. 真实用户身份映射。
6. 租户到 Aidevops 实例的绑定。

**目标态（生产）**

```
浏览器 ──cookie──> BFF ──Authorization: Bearer <用户 IdP access_token>──> aidevops
                    │
                    └─ resolveUserAuthorization()（idp-outbound-auth.ts）
```

- 前置条件：`isIdpPassthroughUsable()` 为真（`issuer + clientId + tokenUrl` 齐备且未被 kill-switch 禁用）且用户已建立 IdP 会话；否则返回 `401 AIDEVOPS_SSO_REQUIRED`，**不得**回退 `imt_*`（aidevops 不认）。
- 不用 M2M 替代：所有人共享服务账号会让 owner 过滤、creator、审计失真。
- aud 对齐：aidevops 以 `aud === OIDC_CLIENT_ID` 判定用户 token，`BFF_IDP_CLIENT_ID` 必须与之对齐或进入白名单。
- 接线 owner 拆分：登录回调写 token 与存储归平台侧（D2-3 原 owner）；代理消费与 401 归本需求（D-15）。冻结接口 `resolveUserAuthorization` / `putIdpTokens` / `idpSessionKey`。
- 租户语义：一租户一实例，BFF 按会话 `tenantId` 解析 `tenant.aidevopsBaseUrl`，兜底 `AIDEVOPS_BASE_URLS`；均未命中返回 `503 AIDEVOPS_TENANT_UNBOUND`，不回落默认实例；禁止接受浏览器传入的 baseURL。
- token 存储：过渡期 BFF 单副本（`replicas: 1`），目标态 Redis 化后再扩容（D-18）。
- 请求头重建：仅转发 `Accept` / `Content-Type` / 合法 `X-Request-Id`；`Cookie`、`Authorization`、`X-User-*` 不转发；响应剥离 `set-cookie`。

### 9.3 代理白名单（域 × 方法）

| 上游路径 | 允许方法 | 说明 |
|---|---|---|
| `/dataset_modelview/api/`、`/api/{id}` | GET, HEAD, POST, PUT | 列表/详情/新增/编辑；**DELETE 不开放**（无 `can_delete`） |
| `/dataset_modelview/api/download/{id}[/{partition}]` | GET | 下载链接 |
| `/dataset_modelview/api/items*` | GET, POST, PATCH | 端点未实现时 BFF 返回 `501` |
| `/dataset_modelview/api/preview/{name}...` | GET | 当前 500，前端不承诺预览 |
| `/metadata_table_modelview/api/`、`/metadata_metric_modelview/api/`、`/dimension_table_modelview/api/` | GET, HEAD | 保留，P0 只读 |
| 团队 / 成员只读端点 | GET, HEAD | 供成员选择与任务分配，排序固定 `order_column=name` |

**明确排除**：`/workflow_modelview`、`/etl_*`、`/notebook*`、`/user*`、`/security*`、`/static/*` 大文件直读、`/idex/*`（本期移出）、任意 `..`/反斜杠/绝对 URL。

写开关：`AIDEVOPS_ALLOW_WRITE`（默认 `true`）。`false` 时 BFF 对所有非 GET/HEAD 返回 `403 AIDEVOPS_WRITE_DISABLED`；元数据域写方法**始终**不开放。

### 9.4 契约归一

**信封。** aidevops 列表返回：

```json
{ "status": 0, "message": "success", "result": { "data": [ ... ], "count": 123 } }
```

BFF 归一为：

```json
{ "code": "OK", "message": "success", "data": { "items": [ ... ], "total": 123, "page": 0, "pageSize": 20 } }
```

失败：`status !== 0` 或 HTTP 非 2xx → `{code: <映射>, message}`。

**分页参数。** 前端统一 `page`（0 基）/`pageSize`/`orderColumn`/`orderDirection`/`q`；BFF 转 `page`/`page_size`/`order_column`/`order_direction`/`_flt`（rison）。`orderColumn` 必须与上游允许列对齐，团队列表固定 `name`。

**HTML 列剥离。** `icon_html`、`path_html`、`download_url_html`、`label_html`、`table_html`、`operate_html` 等以 `_html` 结尾的字段：BFF 直接删除，前端改用结构化字段渲染。理由：服务端拼的 HTML 含内联样式与 `onerror`，直出有 XSS 面；FAB 呈现语义不可复用。

**错误码映射。**

| 上游 | BFF `code` | 前端表现 |
|---|---|---|
| 401 / 302 到登录 | `AIDEVOPS_SSO_REQUIRED` | 重新登录提示 |
| 403 | `AIDEVOPS_FORBIDDEN` | ForbiddenState |
| 404（端点不存在） | `UPSTREAM_NOT_IMPLEMENTED`（501） | 阻断态「后端接口未就绪」，不显示空表 |
| 404（资源不存在） | `AIDEVOPS_NOT_FOUND` | 空态/不存在 |
| 5xx / 超时 | `AIDEVOPS_UNAVAILABLE` | 阻断态 + 重试；**不**当作「无数据」 |
| 熔断 | `AIDEVOPS_CIRCUIT_OPEN` + `Retry-After` | 冷却倒计时 |
| 租户未绑定（目标态） | `AIDEVOPS_TENANT_UNBOUND`（503） | 「当前租户未开通数据能力」，不重试、不回落 |

> 错误体透传规则：只透传上游 `message` 文本（截断 500 字），不透传 traceback、SQL、文件路径、内网地址；完整响应仅落 BFF 日志（含 `X-Request-Id`）。BFF 必须能区分「404 = 端点缺失」与「404 = 记录不存在」，否则会重演「空数组成成功」。

### 9.5 超时、长任务与下载

| 场景 | BFF 连接 / 读超时 | 前端 |
|---|---|---|
| 普通读写 | 2s / 20s | TanStack Query `retry: 1` |
| 数据集 / 结果下载 | 2s / 120s，流式透传 | blob + 进度；大文件提示直链 |
| 熔断 | 连续 3 次失败 → 30s 冷却（按用户隔离） | 503 + `Retry-After` |
| 阻断态 | 不重试 | 单次探测，刷新时重试 |

### 9.6 菜单门控（现状 / 目标态）

本期（v5）：

```
navVisible(数据) = features.aidevops === true      # 静态能力开关
                  && 本租户存在 aidevops 绑定（目标态）
```

页面内再按接口能力做二次探测（§7.4）。uid 健康探测**不作为本期验收前置**。

目标态（与 models 方案同源）：

```
navVisible(数据)         = features.aidevops && serviceHealth(tenantServiceName(tenant)).usable
submenuVisible(多人标注) = navVisible(数据) && serviceHealth('tgc-aihub').usable
```

- 探测职责边界：intellect-uid 是唯一探测方（注册表 + 后台循环 + 结论缓存 + `GET /api/system/services`）；agentui BFF 只消费结论；前端 `useServiceHealth` 是导航可见性的唯一判定源。
- 双依赖约束：多人标注不可用时只隐藏该分组；直连路由渲染「服务暂不可用」且不发请求；不因 tgc-aihub 故障隐藏整个数据菜单。
- uid 增量要求：注册项新增 `tenant` 字段，`GET /api/system/services` 支持按租户过滤（UID-R-11/12），一实例一注册项。
- 降级：service-health 未落地时用静态开关 + 页面级阻断态，UI 明示「在线状态未知」。

**配置项（agentui BFF）**

| 变量 | 缺省 | 说明 |
|---|---|---|
| `AIDEVOPS_ENABLED` | `false` | 部署意图开关 |
| `AIDEVOPS_BASE_URL` | 空 | 当前实现的单实例基地址（本地/单租户） |
| `AIDEVOPS_BASE_URLS` | 空 | 目标态按租户基地址表，JSON；与 tenant binding 二选一，binding 优先 |
| `AIDEVOPS_USERNAME` / `AIDEVOPS_PASSWORD` | 空 | 当前管理员服务会话（仅联调；生产应移除） |
| `AIDEVOPS_ALLOW_WRITE` | `true` | 非 GET/HEAD 总开关 |
| `AIDEVOPS_MAX_BODY_BYTES` | `5242880` | 5MB（本期无文件上传） |
| `BFF_IDP_*` | 空 | 目标态用户 token 透传（D-14） |
| `UID_SERVICE_TOKEN` | 空 | 目标态读取 uid 健康结论 |

### 9.7 LabelStudio 与自动标注

当前 Aidevops 状态：

```json
{
  "enabled": false,
  "reachable": false,
  "public_url": "/labelstudio/"
}
```

因此：

- 图片、文本、音频、多模态标注不能宣称可用。
- 自动视觉标注不能进入 P0 验收。
- 页面仅保留能力探测和禁用态。
- 只有 LabelStudio 部署完成、健康检查通过、项目绑定可写后，才能开放相关入口；**但其账号集成不在本方案**（§9.8），本方案不接 SSO、不做账号映射。

AIHub 的 QA 多人标注不等于 LabelStudio 多模态标注，两者不能互相替代。

### 9.8 Label Studio：账号集成移交独立项目

> 结论：账号集成存在**版本能力**与 **IdP 协议**双重障碍——Community 无 SSO 与项目级 RBAC；Enterprise 仅支持 SAML/LDAP，而本项目 IdP 为 OIDC。据此**另立项目解决**，本方案不做 SSO、不做账号映射，只保留能力探测与禁用态。

#### 9.8.1 移交依据：能力边界（2026-12 文档）

| 能力 | Community（开源） | Enterprise |
|---|---|---|
| SSO：SAML 2.0 / LDAP | ❌ | ✅ |
| SCIM 2.0 自动供给 | ❌ | ✅ |
| 工作区 / 项目级 RBAC（Admin/Manager/Reviewer/Annotator） | ❌ | ✅ |
| 项目成员 API | ❌（SDK 明确「仅企业版」） | ✅ |
| 邮箱密码登录 / API token | ✅ | ✅ |
| OIDC（OpenID Connect） | ❌ | ❌（官方仅列 SAML / LDAP） |

#### 9.8.2 本项目现状与障碍

- Intellect IdP 是 OIDC（RS256）；aidevops 已有 JWT 验签 + JIT 建号 + IdP 组→角色同步；AgentUI 走 SSO / uid。
- aidevops 现有 LS 集成：服务端持有 `LABELSTUDIO_API_TOKEN`（全权）；用户新增/更新时 `ensure_user()` 创建 LS 账号（username/email），fail-open；**无密码/邀请流程、无项目成员同步、无停用逻辑**，且调用发生在登录/保存链路内。
- 若走 Enterprise，需要 IdP 提供 SAML 或引入 SAML 桥（Keycloak/Authentik）；若走 Community，则项目级隔离与 SSO 均不可得。

#### 9.8.3 路径对比（供独立项目决策）

| 路径 | 可行性 | 身份真实性 | 项目隔离 | 工作量 | 结论 |
|---|---|---|---|---|---|
| A. 共享服务账号（现状） | 高 | 无用户身份 | 无 | 低 | 仅单团队联调 |
| B. Community + 账号映射（每人 LS 账号，邀请/重置密码） | 高 | 用户真实登录，平台不代管密码 | **无**（Community 无项目 RBAC） | 中 | 内部可信小团队可用 |
| C. 反向代理注入 / 伪造 LS session | 低 | 名义真实 | 依赖 LS 内部 | 高且脆弱 | **不推荐**（Django session、升级易断） |
| D. Enterprise + SAML + SCIM | 高（需许可与 SAML 能力） | 真 SSO | 工作区/项目级 | 高 | 多团队/多租户目标态 |

**A/B/C 精简对照**（D 见 §7.1；详细流程与 API 见[交接说明](./label-studio-account-integration-handover.md)）

| 方案 | 做法要点 | 身份 / 隔离 | 主要优点 | 主要缺点 | 结论 |
|---|---|---|---|---|---|
| A. 共享服务账号 | 平台持一个集成账号；或多人共用同一 LS 登录 | 无用户身份；无隔离 | 改造最小，可快速跑通导入/导出 | 标注无法追溯到人；并发会话冲突 | 仅验证态 |
| B. 账号映射 | 平台账号 ↔ LS 账号 1:1，`tenant:uid` 为主键；平台负责建号、邀请、停用、对账 | 用户真实登录；隔离仅实例级（靠部署拆分） | 无需企业版；身份可审计 | 双套密码、双写与对账成本、实例运维增长 | 内部可信团队可用 |
| C. 网关注入 | C1 网关前置 SSO；C2 注入 Remote-User；C3 伪造 session | 名义身份；不产生 LS 可信会话 | 可复用现有 SSO 入口 | 双层登录；C2/C3 高危且升级即断 | 仅保留 C1 外围访问控制 |

#### 9.8.4 移交范围（独立项目负责）

> 交接说明全文：[label-studio-account-integration-handover.md](./label-studio-account-integration-handover.md)。

1. 版本选型与许可：Community / Enterprise / 替代平台。
2. 身份对接：SAML 桥或 LDAP；SCIM 供给（若 Enterprise）。
3. 账号生命周期：创建、邀请、重置密码、离职停用、周期对账。
4. 项目级隔离：工作区/项目成员模型与部署形态（一团队一实例 or 企业版 workspace）。
5. 审计与合规：登录、标注、导出、权限变更。
6. 验收与运维：可用性、升级、备份、故障降级。

#### 9.8.5 交接清单（供独立项目参考，**不作为本方案实施项**）

| 维度 | 建议 |
|---|---|
| 账号主键 | LS username 使用**不可变** `<tenant>:<uid>`；`email` 仅展示；禁止把可改 username 当主键 |
| 供给时机 | 用户创建、授予标注角色、首次加入任务时触发；事件驱动 + 队列，幂等 upsert，不放在登录链路 |
| 登录凭证 | 由 LS 发送邀请/重置密码链接；平台不保存、不代填 LS 密码 |
| 停用/回收 | 离职、移除标注角色、账号禁用 → 同步 `is_active=false`；按周期对账 |
| 项目隔离 | Community 用「一团队/一项目一实例」；共实例时 UI 明示「实例级可见」 |
| Token 边界 | `LABELSTUDIO_API_TOKEN` 只允许服务端持有；浏览器不接触 |
| 审计 | 平台记录绑定/导入/导出；LS 侧保留标注行为；导出可回溯 actor 与数据集 |
| 失败降级 | 同步失败标记 `degraded` 并告警，不阻塞平台登录 |

#### 9.8.6 本方案保留的边界

- LS 仅做**能力探测与状态展示**（`enabled/reachable`），多模态标注、自动标注均不承诺。
- 不接 LS 登录、不做账号映射、不下发任何 LS 凭证、不伪造会话。
- 数据集「标注绑定」字段保留只读展示；「去标注/导出标注/生成训练数据」入口在平台不可用或未绑定时禁用。
- 独立项目交付后，再以新方案接入；届时重新评估与 §10 RBAC-11 的对齐方式。

#### 9.8.7 与既有章节的联动

- §7.13：状态卡只展示 `enabled/reachable/checked_at`，不展示 `reason` 原文。
- §7.5：不给浏览器下发任何 LS 凭证；不使用 iframe 承载 LS 登录页。
- §10 RBAC-11：LS 导出仍须校验「数据集 ↔ 项目」归属；该缺陷由本方案 P0 修复，与账号集成解耦。

---

## 10. RBAC 现状与改进（Aidevops 数据集 / 数据标注）

> 目的：在 AgentUI 集成前，把 aidevops 的权限模型、真实判定点与缺陷说清楚，避免前端把「后端 403/500」误判为「功能未实现」或「数据为空」。分析基于当前仓库代码，证据均标注文件与行号。

### 10.1 现状模型：六处叠加、无统一入口

| 层 | 机制 | 代码位置 | 粒度 | 局限 |
|---|---|---|---|---|
| 认证 | 全局 `before_request` 登录门 + Bearer（IdP RS256 / 模板 HS256） | `myapp/__init__.py:296-346` | 是否登录 | 只做认证，不做授权 |
| 角色 | FAB Role × PermissionView；Admin 全量，Gamma 自动获得所有非 admin-only 权限 | `security.py:768-775`、`security.py:839-844` | 视图级 | 没有资源级概念；Gamma 默认拥有业务视图写权限 |
| 行级 | `Dataset_Filter`：`owner` 字符串 `contains(username)` 或 `contains('*')` | `view_dataset.py:39-49` | 行 | 子串匹配、NULL 不可见、`*` 语义隐式 |
| 服务身份 | M2M/模板 token 的 `platform:read/write` scope 门 | `security.py:696-714` | 视图级 | 与用户 RBAC 并行，不覆盖自暴露端点 |
| 动作 | `single_action` 统一 `can_edit` 门 + `datamodel.get(pk)` **不带过滤器** | `baseApi.py:672-685` | 视图级 | 跨所有者执行 |
| 自暴露端点 | `download` / `preview` 仅 `@expose`，无 `@has_access` | `view_dataset.py:447-528` | 仅登录 | 任意登录用户可按 id 访问 |

结论：授权逻辑分散在 6 处，没有「资源 + 动作」的统一判定入口；前端也无法从接口获得可信的权限结论。

### 10.2 数据集管理：操作 × 实际判定

| 操作 | 入口 | 实际判定 | 结果与问题 |
|---|---|---|---|
| 列表 | `get_list` | `Dataset_Filter` | 仅 `owner` 可见；**子串匹配**（`li` 可见 `alice` 的数据集）；`owner` 为 NULL 的存量数据只有 admin 可见 |
| 详情 | `get(pk)` | `datamodel.get(pk, _base_filters)` | 过滤生效（仍受子串缺陷影响），非所有者返回 404 |
| 新增 | `post` | `can_add`（Gamma 默认有） | 成功后 `pre_add` 在 owner 为空或 `*` 时写入 `username,*` → **默认公开** |
| 编辑 | `put` | `can_edit` + `check_edit_permission` | 判定为 admin / `created_by` / `owner_list` 成员，方向正确；`created_by` 为空时 `item.created_by.username` 会抛异常 |
| 删除 | `delete` | `can_delete` 未在 `base_permissions` 声明 | 一律 403，`check_delete_permission` 永远走不到；Excel 51 无法交付 |
| 下载 | `/download/{id}` | **无授权校验** | 任意登录用户按 id 下载任意数据集（IDOR）；返回 `/static/mnt/...` 直链，静态目录的用户隔离已注释关闭（`__init__.py:348-350`） |
| 预览 | `/preview/...` | **无授权校验** | 当前返回占位行，但同样可被任意登录用户调用 |
| 导入 | `import_data = True` | FAB 导入端点 | 绕过 `pre_add` 的默认 owner/路径校验（需实测确认导入链路是否复用 `pre_add`） |
| 导出 | `download_data = True` | FAB 导出端点 | 与列表过滤关系需实测；若为空过滤器导出则等于全量泄露 |
| 动作 | `/action/{name}/{pk}` | `can_edit` + 无过滤器取对象 | 跨所有者执行 `label_*` / `save_store`；仅 `save_store` 内部自带行级校验 |
| 权限声明 | `/api/_info` | `merge_base_permissions` 返回**声明式** `base_permissions` | 所有人拿到的都是 `['can_list','can_show','can_add','can_edit']`；`user_permissions` 恒为全 `true`，逐行计算钩子被注释（`base_api_meta.py:605-610`） |

### 10.3 数据标注：操作 × 实际判定

| 操作 | 入口 | 实际判定 | 结果与问题 |
|---|---|---|---|
| 标注绑定配置 | 数据集编辑表单 `expand.label_*` | 数据集 `can_edit` + `check_edit_permission` | 绑定关系本身受行级约束，是当前最完整的一环 |
| 去标注 `label_open` | `single_action` | `can_edit`（无行级） | 可对任意数据集 id 打开他人项目链接；平台未启用时返回 400 |
| 导出标注 `label_export` | `single_action` | `can_edit`（无行级） | 用**平台全权 API token** 导出任意 `project_id`，写入 `label_result_dir`，并修改 `dataset.status`；可越权读取他人 LS 项目 |
| 生成训练数据 `label_convert` | `single_action` | `can_edit`（无行级） | 同上，读取他人导出文件并产出训练数据 |
| 标注入口页 | `/label_platform/` | 仅登录 | 任意用户可打开；不可达时展示探测原因（可能含内网地址） |
| 预标注后端注册 | `/label_platform/ml_backend` | 仅 admin | 正确 |
| 状态接口 | `/api/v1/label_platform/status` | 仅登录 | 正确的最小要求，但 `reason` 原文外泄风险 |
| 账号映射 | `ensure_user` | `user_sync_enabled` 时尽力创建 | **fail-open**，无项目成员同步，LS 侧角色与平台角色无映射 |
| 数据集条目标注 | 无接口 | — | 当前不存在 items API，因此无 RBAC；新建时必须同步设计行/批次授权 |

### 10.4 缺陷清单

| ID | 严重度 | 证据 | 影响 | 建议 |
|---|---|---|---|---|
| RBAC-01 | 高 | `view_dataset.py:44-49` 使用 `owner.contains(username)` | 用户名互为子串时互相可见（`li` / `alice`），构成横向越权 | 改为 `owner_list()` 精确匹配 + 显式 `*` 判断；NULL 语义明确为「仅 admin」 |
| RBAC-02 | 高 | `view_dataset.py:447-501`、`:503-528` 仅 `@expose` | 任意登录用户枚举 id 下载/预览任意数据集 | 加 `can_show` + 行级校验；下载走短 TTL 预签名并绑定用户 |
| RBAC-03 | 高 | `baseApi.py:672-685` 用 `datamodel.get(pk)` 不带 `_base_filters` | 任何有 `can_edit` 的用户可对不可见数据集执行动作 | 用 `_base_filters` 取对象，或统一注入 `check_edit_permission` |
| RBAC-04 | 高 | `view_dataset.py:385-430` + `labelstudio.py:151-172` | 平台全权 token 可导出任意 LS 项目；普通用户可越权拿标注结果 | 动作前校验「数据集 ↔ 项目」绑定归属；导出改用用户身份或服务端白名单校验 |
| RBAC-05 | 中 | `view_dataset.py:319-322` | 新建数据集默认追加 `*`，对全租户公开 | 默认私有；公开需显式勾选并二次确认 |
| RBAC-06 | 中 | `base_api_meta.py:211-218`、`:605-610`；`baseApi.py:29` 的 `check_show_permission` 亦无消费方 | 前端拿到的是声明式权限，按钮先显示后 403；行级钩子实为死代码 | BFF 计算并下发 `capabilities`（§7.14）；`_info` 按当前用户求值 |
| RBAC-07 | 中 | `view_dataset.py:57` 无 `can_delete` | Excel 51「创建者删除」无法交付；`post_delete` 物理删除远端目录 | 补 `can_delete` + 行级校验；物理删除改为软删 + 审计 + 影响面检查 |
| RBAC-08 | 中 | `view_dataset.py:316-317` | 导入/导出能力未纳入统一行级门 | 关闭或收编到受控端点；导入必须复用 `pre_add` 规则 |
| RBAC-09 | 中 | `model_dataset.py:63-144` | `*_html` 直出：XSS 面 + 容器路径/内网信息泄露 | BFF 剥离（D-06）；后端长期改为结构化字段 |
| RBAC-10 | 中 | `view_dataset.py:447`、`:503` 无 `@event_logger` | 下载/预览无审计，无法追责 | 记录 `actor/dataset/action/result`；异常同样记录 |
| RBAC-11 | 高 | `labelstudio.py:195-218` | 账号映射 fail-open、无项目成员同步；用户可能访问无权项目或全部被拒 | 明确映射策略与失败语义；LS 项目成员与数据集角色对齐；禁止 fail-open 授权 |
| RBAC-12 | 中 | `security.py:839-844` | Gamma 自动获得所有业务视图 `can_add/can_edit`，无标注员/审核员角色 | 按视图收缩 Gamma 写权限；新增标注员/审核员/审计员或资源角色 |

### 10.5 改进建议（分三批）

**P0：AgentUI 集成前必须修复（阻塞项）**

1. RBAC-01：行级过滤改精确匹配，明确 `*` 与 NULL 语义。
2. RBAC-02：`download`/`preview` 加 `can_show` + 行级校验，禁止裸 IDOR。
3. RBAC-03：动作端点统一走 `_base_filters` 取对象，补 `check_edit_permission`。
4. RBAC-04/RBAC-11：标注导出/转换校验项目归属；禁止用平台 token 代任意用户导出。
5. RBAC-05：新建默认私有，公开需显式操作。
6. RBAC-06：`_info` 返回真实权限；BFF 提供 `capabilities`。
7. RBAC-10：下载与动作补审计。

**P1：结构升级**

8. 资源级 ACL：新增 `dataset_member(dataset_id, subject_type, subject_id, role)`，用 `viewer/editor/owner/annotator/reviewer` 替代 `owner` 字符串；`owner` 字段保留一个版本做兼容视图。
9. 权限点拆分：`dataset:read/write/delete/download/annotate/export/review/publish/admin`，从 `can_*` 粗粒度迁移。
10. 角色重构：新增标注员/审核员/审计员；Gamma 不再默认获得业务写权限。
11. RBAC-07：开放 `can_delete`，配软删、审计与影响面检查（含远端目录清理策略）。
12. RBAC-08：关闭或收编 import/export，避免绕过统一门。

**P2：目标模型**

13. 与 AgentUI 统一身份/资源成员域：资源 ID `aidevops:<id>`，`resource_member` 为单一真源，BFF 直接消费。
14. 数据标注条目按行/批次授权（owner / annotator / reviewer），与 items API 同批设计。
15. 多人标注任务级 RBAC 归 AIHub，两系统用统一 subject id，不在 aidevops 重复实现。

### 10.6 AgentUI / BFF 侧落地约束

| 约束 | 说明 |
|---|---|
| 权限来源 | 按钮与入口只读 BFF 的 `capabilities`，不读 `_info.permissions` |
| 行可见性 | 只渲染后端返回的行；不做客户端「猜测可见性」或前端过滤冒充安全 |
| 动作入口 | 仅对可见且 `canEdit` 的行渲染「导出标注/生成训练数据/备份」；点击前校验绑定字段完整 |
| 下载 | 本期只对可见行暴露入口；目标态由 BFF 代理并记录审计，短 TTL 预签名 |
| 标注平台 | 只展示 `enabled/reachable/checked_at`，不展示 `reason` 原文 |
| 联调态声明 | 固定管理员会话下，行级与成员判定不可信；UI 需标注「联调环境」，且不用于多租户验收 |
| 暂时缓解 | 不提供跨行批量操作；深链只保留详情路由；后端 404 统一按「不存在或无权限」展示 |

> 安全边界声明：前端 `capabilities` 只解决体验一致性，不构成安全边界。真正的边界在 BFF 复核 + 上游修复（P0 七项）；在 P0 完成前，AgentUI 不得宣称「数据集权限已闭环」。

### 10.7 与多人标注（AIHub）的边界

- AIHub 已有任务、分配、审核与导出的权限模型，本方案只消费，不在 aidevops 重复建任务级 RBAC。
- 跨系统身份统一用 Intellect uid 的 subject id；当前固定管理员会话下无法验收多身份协同。
- 「谁有权把 Aidevops 数据集投入标注」需在 items API 就绪时一并定义，建议限定为 `owner/editor`（对应 P2-14）。

---

## 11. Excel 需求映射

| Excel | 需求 | v0.5 判断 | 依赖 |
|---|---|---|---|
| 46 | 数据清单 | 前端可做 | Aidevops list |
| 47 | 列表字段与操作 | 部分可做 | detail/version/member/delete 接口 |
| 48 | 名称/标签/描述搜索 | 前端可做 | Aidevops list filter |
| 49 | 数据集详情 | 需绕过损坏详情接口 | 列表精确筛选 |
| 50 | 历史版本 | 前端可做 | Aidevops 同名多版本 |
| 51 | 删除 | 阻塞 | `can_delete` |
| 52 | 新增版本 | 前端可做 | Aidevops create |
| 53 | 成员权限 | 部分可做 | TGC resource_member + 真实用户 |
| 54 | 创建数据集 | 前端可做 | Aidevops create |
| 55 | 基本信息与三种类型 | 字段需兼容写入 | Aidevops 无 `dataset_type` |
| 56 | 文件上传 | 阻塞 | 无上传接口 |
| 57 | 数据详情 Prompt/Response | 阻塞 | items API 404 |
| 58-59 | 单条标注、手动输入 | 阻塞 | items API 404 |
| 60 | 自动标注 | 阻塞 | items + 模型/自动标注接口 |
| 61 | 批量导入 | 阻塞 | items/import 404 |
| 62 | 发布 | 阻塞 | 无正式发布字段/API |
| 63 | 新增数据 | 阻塞 | items POST 404 |
| 64-66 | 数据标注列表、搜索、详情 | 列表可做，详情阻塞 | items API |
| 67-68 | 导入、新增数据 | 阻塞 | items API |
| 69 | 发布 | 阻塞 | 发布 API |
| 70-73 | 多人任务列表、创建、分配、保存 | 部分可用 | AIHub annotation API |
| 74-78 | 进度、任务信息、任务列表内容 | 后端可用，前端需补齐 | AIHub progress/records |
| 79+ | 审核、导出、完成度 | 后端已有，前端需补齐 | records/review/export |

---

## 12. 分期实施计划

**批次约束**：每批必须能独立上线、独立回滚。

### 阶段 0：RBAC P0（后端，与阶段 A 并行，上线前必须完成）

- [ ] RBAC-01：`Dataset_Filter` 改 `owner_list()` 精确匹配，明确 `*` 与 NULL 语义。
- [ ] RBAC-02：`download` / `preview` 加 `can_show` + 行级校验。
- [ ] RBAC-03：`single_action` 用 `_base_filters` 取对象，补行级校验。
- [ ] RBAC-04 / RBAC-11：标注导出/转换校验项目归属，禁止平台 token 代任意用户导出。
- [ ] RBAC-05：新建数据集默认私有。
- [ ] RBAC-06：`_info` 按当前用户求值；BFF 输出 `capabilities`。
- [ ] RBAC-10：下载与动作补审计。

### 阶段 A：前端可立即修正

- [ ] 按 §7.6-§7.13 落地页面规格：列表列/筛选/排序、详情 Tab、表单分区与校验、版本页、成员页、标注工作区、多标注页。
- [ ] 统一 `/data`、`/data/media/datasets`、`/data/annotations`、`/data/multi-annotation` 路由。
- [ ] 旧 AIHub annotation 路径按 §2.3 重定向。
- [ ] 去掉跨中心硬编码链接，侧栏跳转不再回 AIHub 开发中心。
- [ ] 数据集详情改用列表精确筛选，不直调 500 接口。
- [ ] 版本页改用 Aidevops 同名多版本，删除 TGC version 混用。
- [ ] 团队列表排序从 `id` 改为 `name`。
- [ ] 删除、上传、发布、自动标注在能力缺失时隐藏或禁用。
- [ ] BFF 错误统一返回结构化错误，不把上游 500 透传为空数据。

### 阶段 B：数据集闭环

- [ ] 列表、搜索、创建、编辑。
- [ ] 详情和下载。
- [ ] 历史版本（新增版本）。
- [ ] 成员权限（真实用户 ID）。
- [ ] 类型和发布状态先通过 `features._agentui` 保存，明确标记为临时方案。

### 阶段 C：多人标注闭环

- [ ] 新建任务。
- [ ] 团队和成员选择。
- [ ] 分配、进度。
- [ ] 标注工作台。
- [ ] 审核、批量审核。
- [ ] 导出。

### 阶段 D：后端解锁后实施

- [ ] Aidevops items API（§5.4 五个端点）。
- [ ] 数据标注工作区。
- [ ] 导入、新增、发布。
- [ ] 文件上传。
- [ ] LabelStudio 多模态标注：**依赖独立项目**（账号集成，§9.8）交付后另案接入；本方案不做 SSO 与账号映射。
- [ ] LS 导出/绑定审计与「数据集 ↔ 项目」归属校验（RBAC-04/11，仍属本方案 P0）。
- [ ] 自动标注。

### 12.1 回滚方案（按层、逆序、单层可执行）

| 顺序 | 层 | 动作 | 约束 |
|---|---|---|---|
| 1 | 前端 | `features.aidevops=false` → 菜单与路由入口消失 | 不改代码即可生效 |
| 2 | 旧路径 | 保留重定向开关（或直接保留 redirect 一个小版本） | 防止书签 404 |
| 3 | BFF | `AIDEVOPS_ENABLED=false` → `/api/bff/aidevops/*` 整段不可用 | 不影响标注通道 |
| 4 | 写开关 | `AIDEVOPS_ALLOW_WRITE=false` → 所有写操作 403 | 读能力保留 |
| 5 | tenant binding | **不删除** `aidevopsBaseUrl` 字段 | 回滚后配置不丢 |

红线：任一层回滚都不得删除绑定数据、不得清空 uid 注册表、不得依赖代码回退。

### 12.2 测试策略

| 层级 | 覆盖点 |
|---|---|
| 契约测试 | mock Aidevops 列表/详情(500)/预览(500)/items(404)/team(400→200)：断言信封归一、`*_html` 剥离、白名单外 404 |
| 阻断态 | 404(端点缺失)、500、501、403、401 各 1 条，断言不渲染空表、不重复请求 |
| 路由 | §2.2 全部路径直达不白屏；§2.3 旧路径重定向正确 |
| 门控矩阵 | `features.aidevops` on/off；目标态 aidevops × tgc-aihub 各 3 态 |
| 安全 | Cookie/`Authorization` 不转发、`*_html` 不直出、错误体不含 SQL 与路径、写操作审计含 `actor` |
| 版本 | 同名多版本聚合、新增版本、确认未调用 TGC versions 接口 |
| 标注 | 任务 CRUD、分配、标注、审核、批量审核、导出回归 |

### 验收 DoD（前端可独立验收）

1. `/data`、`/data/media/datasets`、`/data/annotations`、`/data/multi-annotation` 直达不白屏。
2. 点击数据集进入详情，刷新详情仍可加载。
3. 返回按钮回到列表，不跳到父路由或错误中心。
4. 数据集搜索、分页、创建、编辑可用。
5. 缺失接口显示明确阻断态，不发重复请求。
6. 旧 annotation URL 可重定向到新路由。
7. 删除、上传、发布、自动标注在不可用时不可点击。
8. `yarn typecheck`、`yarn lint`、`yarn test`（BFF + 前端）通过。

---

## 13. 审核记录（v5 三轮 + v0.6 范围与权限）

### 第一轮：需求契合

发现并修正：

- 旧方案混入 SQL 工作台，超出本轮 Excel 范围。
- 旧方案把数据标注与多人标注混成一个域。
- 旧方案没有覆盖 Excel 61-69 的导入、新增、发布、自动标注缺口。

### 第二轮：后端真实性

发现并修正：

- `/dataset_modelview/api/items` 不存在，不能继续宣称数据标注已实现。
- `/dataset_modelview/api/:id` 当前 500，详情页不能直调。
- `/preview` 当前 500，不能承诺预览。
- Aidevops 没有 `dataset_type/publication_status` 正式字段。
- Aidevops 不允许删除数据集。
- Aidevops 团队列表不接受 `order_column=id`。
- LabelStudio 当前不可用。
- 版本页误用 TGC 版本接口。

### 第三轮：前端可用性与边界

发现并修正：

- 数据侧栏链接跳回 AIHub 开发中心，顶部高亮与页面归属不一致。
- BFF 固定管理员会话只适合本地。
- 多人标注审核与导出后端已有但页面未接。
- 多层「空数组成功」会掩盖 404/500，必须显示阻断态。
- 删除、上传、发布、自动标注必须由能力探测控制，不能先显示再报错。

### 第四轮：范围与权限（v0.6）

发现并修正：

- 原方案未明确排除 ontoweb-kg 知识图谱数据能力，易被理解为数据菜单要承接图谱取数/构建；现写入 §2.0 并新增 D-26。
- 原方案把「团队成员维护」与「数据集成员授权」混在一起；现明确团队管理另立方案，本方案只消费只读接口并做资源级授权（D-27）。
- 原方案对「UI 重构」只有原则性描述，缺少逐页字段、校验与状态；现补 §7.5-§7.14，并声明与 aidevops 前端解耦的硬约束（D-28）。
- 原方案默认 aidevops 权限可信；代码核查发现 owner 子串匹配、下载 IDOR、动作跨所有者、默认公开、权限声明不可信等问题；现补 §10 缺陷清单与 P0/P1/P2 改进（D-29/D-30）。

### 第五轮：范围调整（v0.7）

- Label Studio 账号集成经评估存在「Community 无 SSO/项目 RBAC」与「Enterprise 仅 SAML/LDAP、IdP 为 OIDC」双重障碍，**移出本方案，另立项目**（D-32）。
- §9.8 由「可行性 + 落地设计」改为「结论与移交」；原 P1 落地表保留为交接清单，明确不作为本方案实施项。
- 阶段 D 去掉 LS 账号供给/停用与 SAML 桥任务；本方案与 LS 的接口只剩：能力探测、状态展示、入口禁用、导出归属校验。

---

## 14. 依赖后端后才可验收

1. 数据集条目列表、新增、保存、批量导入。
2. 数据集发布并出现在训练可用列表。
3. 真实成员选择与 owner 鉴权。
4. Aidevops 数据集版本新增/删除完整闭环。
5. LabelStudio 图像、文本、音频、多模态标注（依赖独立项目完成账号集成，§9.8）。
6. 自动标注。
7. 真实用户参与多人标注、审核和导出。

---

## 15. 最终边界

本方案不承诺：

- Aidevops 后端未提供的数据集条目、上传、发布能力。
- 未部署 LabelStudio，或账号集成（独立项目）未交付时的多模态标注。
- 使用固定管理员会话伪造多人账号身份。
- 将知识库数据集与 Aidevops 媒体数据集视为同一实体。
- 用 tgc dataset version 代替 Aidevops version。
- 在接口 404/500 时展示「暂无数据」。
- ontoweb-kg 知识图谱的数据能力（本轮不做，后续补充，D-26）。
- 团队本身的创建、编辑、成员维护与团队角色配置（另立方案，D-27）。
- Label Studio 账号集成：SSO、账号映射、项目级隔离（另立项目，D-32；本方案仅能力探测）。
- 在 aidevops 现有 RBAC 未完成 P0 修复前，宣称「数据集权限已闭环」（§10.5）。

---

## 16. 决策台账

| ID | 决策 | 依据 | 影响 |
|---|---|---|---|
| D-01 | 标注后端 P0 **不移植**，继续消费 tgc-aihub-backend；移植列入 P2 评估 | 移植需重写 2~3k 行 Go 或引入第二进程，收益不足 | 标注通道零新增 |
| D-02 | **目标态**透传用户 IdP token；**当前实现**为固定管理员服务会话（v5 实测），仅本地单租户联调可用 | aidevops 按 `sub` JIT 建号；当前代码与目标不一致，必须如实标注 | 生产上线前必须切换身份方案（§9.2 六项） |
| D-03 | 旧标注入口下线：`/aihub/dev/annotations/*` 分别重定向到 `/data/annotations/*` 与 `/data/multi-annotation/*` | 避免双入口与双数据源 | 需同步删除 tgc 五中心 `entries.annotations` |
| D-04 | 本期写范围：数据集新增/编辑；**删除、上传、发布不开放** | 后端无 `can_delete`、无上传/发布接口 | 前端隐藏或禁用对应入口 |
| D-05 | 健康探测复用 uid 机制，前端 `useServiceHealth` 为唯一判定源 | 与 models 方案同源 | 目标态；本期以静态开关 + 阻断态上线 |
| D-06 | 服务端 HTML 列一律剥离，不返回浏览器 | XSS 面 + 呈现语义不可复用 | BFF 维护 HTML 列名单 |
| D-07 | 一级菜单 `order: 95`，`/data` 根重定向到**数据集列表** | 数据集是本轮验收起点 | 与 v0.4「重定向到数据探索」不同 |
| D-08 | 不做「数据概览」页 | 需求未要求 | 减少维护面 |
| D-09 | 数据标注与多人标注**分属两个域**：前者维护 Aidevops 条目，后者用 AIHub 任务 | 业务对象不同，接口也不同 | 两套路由、两套 API，不共用 items |
| D-10 | 数据集上传不在本期 | 无上传接口 | 表单不提供文件上传 |
| D-11 | 目标态：一租户一 aidevops 实例，BFF 按租户解析基地址 | aidevops 无 `tenant_id` | 当前实现仍是单实例固定地址 |
| D-12 | 目标态：在线探测由 intellect-uid 统一提供 | 与 models 方案同源 | 本期不阻塞 |
| D-13 | 缺失端点由 aidevops / tgc-aihub-backend 补齐，BFF 不做业务拼装 | BFF 只做代理、归一、鉴权 | 未就绪返回 501 |
| D-14 | 目标态：删除 `BFF_IDP_PASSTHROUGH_ENABLED`，配置即启用 + kill-switch | 避免假启用 | 生产接线时执行 |
| D-15 | IdP 接线按 owner 拆分：登录回调/存储归平台侧，代理消费/401 归本需求 | 登录是平台级资产 | 契约见 §9.2 |
| D-16 | 租户绑定管理面手工录入为主，`AIDEVOPS_BASE_URLS` 兜底；uid 注册表优先按租户生成 | 减少漏配 | 目标态 |
| D-17 | 用户级可见性 P0 接受租户级 | aidevops 列表不做 owner 过滤 | UI 文案明示 |
| D-18 | token 存储过渡期单副本、目标态 Redis | 多副本随机 401 | 目标态 |
| D-19 | 「数据」采用**编译期 feature**，不做运行时插件；标注页迁移先判定 EE 归属 | 需复用宿主路由/导航/Query/i18n | 决定 manifest 是否叠加 `isEnterprise` |
| D-20 | **SQL 工作台与查询历史移出本期** | Excel 本轮不要求 | 删除 `/data/explore*` 目标与 `/idex/*` 白名单 |
| D-21 | Aidevops 版本 = **同名多版本**，不使用 `/api/v1/datasets/:id/versions` | 两个 version 不是同一实体 | 版本页按 `name` 聚合 |
| D-22 | 接口 404/500 一律阻断态，禁止空数组冒充成功 | 多层「空成功」掩盖故障 | BFF 区分 404 语义 + 前端阻断组件 |
| D-23 | 删除按后端 `can_delete` 能力开放 | 当前权限表无 `can_delete` | 无能力时按钮不渲染 |
| D-24 | 数据标注与多人标注不共用接口树 | items 未实现，annotation 已实现 | 路由与 API 分层 |
| D-25 | 团队列表固定 `order_column=name` | `id` 返回 400 | 成员与分配下拉依赖此修正 |
| D-26 | **ontoweb-kg 知识图谱数据能力本轮不做**，后续补充 | 用户拍板（v0.6） | 数据菜单不与 `/knowledge/kg` 互跳；不设计取数/图谱构建入口 |
| D-27 | **团队管理另立方案**：本方案不做团队/成员增删改 | 用户拍板（v0.6） | 成员选择器只读既有团队/成员接口；数据集成员授权只做资源级绑定 |
| D-28 | **UI 全量重构、与 aidevops 前端解耦**：只消费 JSON API | 用户拍板（v0.6） | 禁止 iframe / 复用 antd / 渲染 `*_html` / 依赖 `_info.permissions`（§7.5） |
| D-29 | **RBAC 改进分三批**：P0 阻塞集成、P1 结构升级、P2 目标模型 | §10 缺陷证据 | 阶段 0 纳入上线前置；未完成前不得宣称数据集权限闭环 |
| D-30 | **前端权限只认 BFF `capabilities`**，不消费上游 `_info.permissions` | 上游权限声明不可信（RBAC-06） | BFF 计算行级能力；前端仅渲染 |
| D-31 | **本期不开放删除**，等 `can_delete` + 行级校验 + 软删策略就绪 | 后端无 `can_delete`（RBAC-07） | Excel 51 列为后端依赖 |
| D-32 | **Label Studio 账号集成另立项目**：SSO、账号映射、项目级隔离均不在本方案 | Community 无 SSO/项目 RBAC；Enterprise 仅 SAML/LDAP 而 IdP 为 OIDC（§9.8） | 本方案只做能力探测、状态展示与入口禁用 |
| D-33 | 移交建议：账号主键用**不可变 subject**（`<tenant>:<uid>`），供给/停用走异步事件 + 对账 | 改名/重名/离职称会错配或残留权限（§9.8.5） | 由独立项目执行；本方案不实现 |

---

## 17. 风险清单

| ID | 风险 | 影响 | 缓解 |
|---|---|---|---|
| R-01 | `service-health` 与 uid 健康 API 均未实现 | 目标态门控不可用 | 本期静态开关 + 阻断态，UI 明示 |
| R-02 | 身份方案未切换（固定管理员会话） | owner/审核/审计失真，多人标注身份重叠 | 联调环境明确标注；生产前完成 §9.2 六项 |
| R-03 | 租户绑定缺失/配错（目标态） | 数据越权 | 无 binding 一律 503 不回落 |
| R-04 | 数据集详情 500 | 详情页白屏或误判不存在 | 列表精确筛选；阻断态文案区分 |
| R-05 | FAB HTML 列直出 | XSS | BFF 强制剥离 + 单测断言 |
| R-06 | 数据集预览 500 | 用户误以为功能可用 | 标注「预览待接入」，不承诺 |
| R-07 | items 接口 404 | 数据标注整块不可验收 | 阻断态 + Excel 57-69 列为后端依赖 |
| R-08 | 多人标注双依赖（aidevops 团队 + tgc-aihub） | 分配不可用 | 团队接口修正 + 目标态子菜单独立门控 |
| R-09 | 迁移期旧链接失效 | 用户书签 404 | §2.3 重定向保留一个小版本 |
| R-10 | 元数据字段多、列宽/展示与 FAB 差异 | 用户对不齐 | 以 `list_columns`/`show_columns` 为准逐页对照 |
| R-11 | uid 注册表未按租户分实例（目标态） | 状态串用 | 一实例一注册项 + `tenant` 字段 |
| R-12 | 误以为配好 IdP 即生效（实际未接线） | 上线后全量 401 | 启动日志标注接线状态；用例覆盖 token 缺失 |
| R-13 | BFF 多副本 + 进程本地 token（目标态） | 随机 401 | 过渡期单副本；目标 Redis |
| R-14 | 同租户用户互相可见全部数据 | 被当作越权缺陷上报 | 产品预期与文案写明「租户内共享、编辑受 owner 约束」 |
| R-15 | `features._agentui` 临时字段被当成正式模型 | 后续搜索/发布/训练链路返工 | 标注临时方案，后端补正式字段前不做跨系统依赖 |
| R-16 | 版本页误用 TGC version 接口 | 数据错乱、版本对不上 | D-21；单测断言不调用 `/api/v1/datasets/:id/versions` |
| R-17 | 404 语义混用（端点缺失 vs 记录不存在） | 空表掩盖后端缺失 | BFF 归一为 501/`AIDEVOPS_NOT_FOUND` 两码 |
| R-18 | LabelStudio 不可用 | 多模态/自动标注被误宣传 | 仅探测 + 禁用态，不进 P0 验收 |
| R-19 | 团队排序参数回退 | 成员与分配下拉 400 | 固定 `order_column=name` 并加契约测试 |
| R-20 | `owner` 子串匹配导致横向越权（RBAC-01） | 用户可见/可操作他人数据集 | P0 改精确匹配；上线前用「互为子串用户名」用例回归 |
| R-21 | 下载/预览端点无授权（RBAC-02） | 枚举 id 拉取任意数据集 | P0 加门；目标态短 TTL 预签名 + 审计 |
| R-22 | 动作端点绕过行级过滤（RBAC-03） | 跨所有者执行标注导出/备份 | P0 统一 `_base_filters`；前端只对可见行渲染入口 |
| R-23 | 上游权限声明不可信（RBAC-06） | 按钮先显示后 403，体验与安全判断失真 | BFF `capabilities`；不在前端推导权限 |
| R-24 | LS 平台全权 token 与 fail-open 映射（RBAC-04/11） | 越权导出他人项目 | 校验数据集↔项目归属；明确账号映射失败语义 |
| R-25 | 新建数据集默认公开（RBAC-05） | 数据默认对全租户可见 | 默认私有 + 显式公开确认；批量修存量前先评估 |
| R-26 | LS Community 无项目级 RBAC（§9.8） | 若绕过本方案直接启用 LS，会跨项目可见 | 本方案不接 LS 登录；由独立项目决定版本与部署隔离 |
| R-27 | LS 账号错配/无法停用（D-33） | 改名重复建号、离职残留访问 | 移交独立项目处理；本方案不建号、不停用 |

---

## 18. 待确认事项

**已定（本版关闭）**

| 事项 | 结论 | 对应决策 |
|---|---|---|
| 本期范围 | 数据集 / 数据标注 / 多人标注；SQL 工作台移出 | D-20 |
| 数据标注与多人标注 | 两个域、两套路由与接口树 | D-09 / D-24 |
| 版本模型 | Aidevops 同名多版本 | D-21 |
| 缺失能力表现 | 一律阻断态，不显示空表 | D-22 |
| 删除开放条件 | 后端 `can_delete` 就绪 | D-23 |
| 扩展机制 | 编译期 feature，不做运行时插件 | D-19 |
| 服务身份 | 当前固定管理员会话；IdP 透传为生产目标态 | D-02 |
| 知识图谱数据能力 | 本轮不做，后续补充 | D-26 |
| 团队管理 | 另立方案；本方案只做数据集资源级授权 | D-27 |
| UI 重构边界 | 只消费 API，不复用 aidevops 前端 | D-28 |
| RBAC 改进节奏 | 三批：P0 阻塞 / P1 结构 / P2 目标 | D-29 |

**待定（不阻塞前端开发，影响上线与验收）**

1. **身份方案切换时间点**：生产前必须完成真实用户映射；需平台侧给出排期。
2. **uid 多来源合并能力**：确认后二选一注册表维护方式（§9.6）。
3. **多人标注的数据源**：是否需要从知识库数据集扩展到 Aidevops 数据集？若需要，需 items API 先就绪并定义条目枚举协议。
4. **一级菜单位置**：`order: 95` 为技术默认；若数据团队为主用户群，可提前（产品确认）。
5. **两个「数据集」的命名区分**：知识库数据集（order 30）与「数据 → 数据集」需产品定文案。
6. **数据标注的发布语义**：是「写新版本 + published」还是单独发布记录，需后端确认（§5.5）。
7. **标注页的版本归属**：EE 专有还是社区版开放，决定 manifest 是否叠加 `moduleContext.isEnterprise`（D-19）。
8. **BFF 写开关默认值**：联调可 `true`，生产建议默认 `false` 并按域逐步放开。
9. **RBAC P0 七项的排期与负责人**：未完成前 AgentUI 只按「联调态」交付；需 aidevops 侧确认。
10. **是否采纳资源级 ACL（P1-8）**：若采纳，`owner` 字符串何时下线、存量数据如何迁移需一并给出。
11. **存量 `owner` 为 NULL 的数据集归属**：归 admin、归创建者，还是回填为 `*`（不建议），需产品与数据负责人确认。
12. **下载权限策略**：是否允许同租户内「可见即可下载」，还是必须 editor/owner；决定 `canDownload` 计算规则。
13. **标注项目归属规则**：`expand.label_project_id` 与数据集 owner 的一致性由谁保证（录入校验 or 定时对账）。
14. **知识图谱数据的后续时点**：ontoweb-kg 数据能力以什么形态进入数据菜单（新分组 or 独立菜单），后续单独立项。
15. **Label Studio 账号集成独立项目**：立项范围、负责人与时点；本方案只保留能力探测与禁用态，不因该项目阻塞数据菜单交付（§9.8）。
