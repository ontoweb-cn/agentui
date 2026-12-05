# 模型中心四期实施与自检记录

> 分支：`feat/model-center-four-modules`
> 需求源：`3.9软件开发（AI中台）-自评.xlsx`
> 目标：实现“我的模型、模型微调、模型管理、模型评估”四个前端模块，并保持模型中心整体一致性。

## 固定约束

- 源码开发在 `agentui`，`tgc-aihub-web` 继续作为发布镜像仓。
- 顶部导航“模型管理”入口使用 `/aihub/models`。
- 左侧二级导航固定为：我的模型、模型微调、模型管理、模型评估。
- 主 SPA 与 `aihub.html` 独立入口必须同时注册路由。
- 模型服务管理面通过 BFF `/api/bff/aistack/v2/*`，推理面仅开放 `/v1/models` 与 `/v1/chat/completions`；目录通过 `/api/bff/aihub/*`。
- 微调和评估通过统一任务中心 `/api/bff/tgc-aihub/api/v1/tasks`；创建能力在上游契约就绪前 fail-closed。
- 权限、租户和写操作必须由服务端校验，前端不得只依赖按钮或路由隐藏。

## 路由与页面

| 页面 | 路由 | 主要组件 |
|---|---|---|
| 我的模型 | `/aihub/models/my-models` | `MyModelsPage` |
| 模型微调 | `/aihub/models/fine-tuning` | `FineTuningPage` |
| 模型管理 | `/aihub/models/management` | `ModelManagementPage` |
| 模型评估 | `/aihub/models/evaluation` | `ModelEvaluationPage` |

## 分期

### 第一期：模型中心壳层与共享基础

- [x] 顶部导航和路径高亮
- [x] `ModelCenterLayout` 左侧导航与响应式布局
- [x] 四个页面路由和默认重定向
- [x] 模型中心类型、状态映射、服务适配层（类型与状态基础）
- [x] 共享页面壳、状态和空态组件
- [x] 主 SPA 与独立入口同步
- [x] 单元测试与类型检查
- [x] 自评、问题记录与修复

### 第二期：我的模型与模型管理

- [x] 我的模型列表、搜索、详情、参数、文件
- [x] 创建/部署表单、发布/上下架、删除、调试、文件上传删除
- [x] 发布记录、访问日志、接口文档、示例
- [x] 模型管理卡片、筛选、搜索、详情和体验入口
- [x] AIStack 服务适配与响应归一化
- [x] 单元测试与类型检查
- [x] 自评、问题记录与修复

### 第三期：模型微调与模型评估

- [x] 两模块任务列表、筛选、详情、状态与操作
- [x] 微调基本信息、参数、资源、日志和结果占位
- [x] 评估测试集、指标、参数、监控和结果占位
- [x] 创建/启动能力按上游契约 fail-closed
- [x] 单元测试与类型检查
- [x] 自评、问题记录与修复

### 第四期：闭环、体验与最终验收

- [x] Playground 参数设置、流式消息和历史会话
- [x] 权限边界、危险操作确认、错误与降级状态
- [x] 移动端侧边栏和键盘可用性
- [x] 全量相关测试、类型检查和构建
- [x] 逐项复核需求表覆盖
- [x] 自评、问题记录与修复

## 功能点覆盖

| 模块 | 功能点覆盖 |
|---|---|
| 我的模型 | 列表/搜索/详情/概述/参数 #80–82、#87–89；删除/下架/上架/发布 #83–86；访问日志 #90；文档与示例 #91–93；文件 #94；发布记录与状态 #95–96；新建与基础信息 #97–98、#103；部署表单与文件上传 #99–101；外部模型和接口配置 #102、#104；调试 #105 |
| 模型微调 | 新建、基本信息、参数、草稿、启动、删除、日志、结果、发布 #106–114；列表、详情、事件、停止已接任务中心，创建与启动在上游契约完成前 fail-closed |
| 模型评估 | 测试集、列表、指标、基本信息、参数、监控、启动、结果、删除 #115–123；列表、详情、事件、停止已接任务中心，创建与启动在上游契约完成前 fail-closed |
| 模型管理 | 模型市场清单/卡片/筛选/搜索 #213–216；目录详情/概述/参数 #217、#219、#221；模型服务清单、体验 #218、#226–229；服务接口文档/文件/发布记录/日志/示例 #220、#222–225 |

## 已知边界

- 当前部署 `AISTACK_ENABLED` 未启用，AIStack 实机响应字段和发布路由契约只能通过适配层与单测覆盖，尚不能做本地端到端验证。
- Playground 发送端使用 `/api/bff/aistack/v1/chat/completions`；BFF 已开放 `/v1/models` 与 `/v1/chat/completions`，并对 SSE 取消 60 秒总读超时。真实推理仍需有效的 AIStack 服务账号、已就绪模型和目标路由。
- AIStack 模型文件接口是“登记来源并异步下载”，没有 model_id 反向过滤；模型页只能按名称搜索并展示候选文件，无法保证文件与模型的严格一对一关联。
- AIStack 提供的是聚合 usage breakdown，不是逐请求访问日志；模型页展示日期、请求数和 Token 总量，逐请求审计需后续专用 BFF/后端能力。
- aidevops 的微调/评估创建模板与 JSON 任务接口尚未就绪，因此完整表单只读展示，提交按钮保持禁用。
- 当前本地 AIStack 密钥只有推理权限；管理面返回 403 时模型列表自动进入只读模式。替换为 Org OWNER 服务密钥后，`readOnly` 会随 `/v2/models` 成功自动解除，无需再改前端。

## 审计记录

| 时间 | 阶段 | 自检结果 | 问题 | 修复 |
|---|---|---|---|---|
| 2026-12-04 | 计划建立 | 分支和范围已确认 | 暂无 | 暂无 |
| 2026-12-04 | 第一期 | 导航单测、功能注册测试通过；tsc 通过 | 功能注册测试只识别旧 `tgcAihub.entries.*` 导航词条 | 扩展测试以识别并校验 `tgcAihub.modelCenter.nav.*`，重跑 20 个测试通过 |
| 2026-12-04 | 第二期 | AIStack 适配、页面测试、tsc 通过 | Jest 环境无全局 `Response`；mock 变量不符合提升规则；筛选词与卡片词重复导致断言歧义 | 使用最小 JSON Response 替身、重命名 `mockUseFeatureFlags`、将断言限定在模型卡片内；补做发布/下架、文件上传删除、外部模型缺口 |
| 2026-12-04 | 第三期 | 微调/评估任务页测试、tsc 通过 | 上游 aidevops 创建接口和模板 schema 未就绪 | 表单完整呈现但提交按钮 fail-closed；列表、详情、事件、停止接入现有任务中心 |
| 2026-12-04 | 第四期（初次实现，后续复审计已扩展） | 31 个相关测试、ESLint、tsc、生产构建通过 | jsdom/旧 WebView 无 `crypto.randomUUID`；当时推理代理尚未实施 | 增加安全 UUID 回退；BFF `/v1` 代理与 Playground 状态修复在后续“四期复审计·第四期”完成 |
| 2026-12-04 | 初次最终复核（触发复审计） | 当时四期界面、路由和测试通过，构建成功 | 未按 AIStack 线上 OpenAPI 和 D26-A 数据主权逐字段重查，导致目录来源、分页、发布态和 Provider 契约仍有偏差 | 不放行最终交付，转入四期复审计；构建既有告警保留为 Browserslist、Tailwind 旧插件和大 chunk |
| 2026-12-04 | 四期复审计·第一期 | 对照 AIStack 线上 OpenAPI 重查；`tsc --noEmit` 通过；模型中心及功能注册 6 套件、31 个测试通过 | ① 分页参数误用 `page_size`；② 分类筛选误用 `tags`；③ 模型创建把来源统一塞入不存在的 `source_ref`；④ 列表响应误按裸数组读取；⑤ 页面查询键仍为裸数组，与仓库强制约定不符 | ①②改为 `perPage` 与重复 `categories` 参数；③按来源分别发送 `huggingface_repo_id` / `model_scope_model_id` / `local_path`，版本与上下文写入 `meta`；④按 `{ items, pagination }` 归一化；⑤新增 `modelCenterKeys` 查询键工厂并迁移模型、任务查询 |
| 2026-12-04 | 四期复审计·第二期 | Catalog 适配、Provider 适配、页面测试通过；`tsc --noEmit` 通过；模型中心 6 套件、17 个测试通过；ESLint 通过 | ① 模型管理错误地把 AIStack `/v2/models` 当成目录；② `running` 被误判为“已发布”；③ 外部模型字段被塞入 `POST /v2/models`；④ 原访问日志请求 `/v2/usage` 并不存在；⑤ 模型文件上传按 multipart 发送，但 AIStack 契约是登记来源并异步下载 | ①拆为“模型市场（aihub `/markets/models`）+ 模型服务（AIStack）”双页签；②通过 model-route-targets + route access 单独推导发布态；③外部模型改走 `POST /v2/model-providers`；④访问记录改走 `POST /v2/usage/breakdown` 并按日期聚合；⑤文件入口改为登记 Hugging Face / ModelScope / 本地路径；文件与模型关联度、逐请求日志仍受上游粒度限制 |
| 2026-12-04 | 四期复审计·第三期 | `tsc --noEmit` 通过；模型中心 6 套件、17 个测试通过；ESLint 通过 | ① 运行中微调/评估任务无自动刷新；② 列表未提供停止能力，详情停止前无确认；③ 详情状态徽标使用 `as never` 绕过类型检查；④ 任务列表缓存失效键与实际查询键前缀不一致 | ①列表 15 秒、详情 10 秒轮询活跃任务；②按后端 `capabilities.cancel` 显示停止，并在列表/详情增加确认；③改用 `normalizeTaskStatus`；④新增 `jobLists(kind)` 前缀键并统一失效；创建与启动继续因 aidevops 模板契约未就绪而 fail-closed |
| 2026-12-04 | 四期复审计·第四期 | 前端 7 套件、37 个测试通过；BFF `aistack.test.ts` 17 个测试通过；前后端 `tsc`、ESLint、生产构建通过；Playwright 桌面/移动端验收通过，控制台无错误、移动端横向溢出 0 | ① BFF 白名单仅 `/v2`，Playground 的 `/v1/chat/completions` 必然 404；② BFF 60 秒总读超时会中断长时间 SSE；③ Playground 把非 SSE JSON 响应误当流读取；④ 停止生成后占位消息永久停留在“正在生成”；⑤ 目录卡片突出仓库名而非人类可读 label；⑥ 模型文件 multipart 上传契约不成立 | ①仅新增 `/v1/models` 与 `/v1/chat/completions`，资源/身份/Key 面继续封闭；②SSE 路径取消总读超时，仍保留客户端断开取消与流清理；③按 Content-Type 区分 JSON/SSE；④Abort 后写入“已停止生成”；⑤新增 `displayName` 并优先展示目录 label；⑥改为来源登记对话框并异步下载；逐请求日志和文件严格关联仍受上游接口限制 |
| 2026-12-05 | 管理密钥前预适配 | `tsc --noEmit` 通过；模型中心及功能注册 9 套件、42 个测试通过；ESLint 通过 | ① 微调/评估弹窗使用未受控 Input，受共享组件 `value=''` 实现影响无法输入；② 只读权限通过“是否存在 readOnly 模型”推断，空列表时可能误启用新建；③ `updateModel` 直接发送前端 camelCase 字段，不符合 ModelUpdate；④ 缺少模型编辑入口；⑤ 写入弹窗未回填后端错误 | ①任务名称、版本、描述、训练/评估/资源字段全部改为受控状态并补输入测试；②`ModelListPage.readOnly` 显式表示权限，管理列表 200 才解除只读；③按 source 字段、meta、categories 映射 ModelUpdate，并保留原 meta；④新增编辑模型弹窗与详情入口；⑤创建、编辑、Provider、文件弹窗统一显示后端失败原因 |
