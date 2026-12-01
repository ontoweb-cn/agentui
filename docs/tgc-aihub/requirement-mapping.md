# tgc-aihub 需求对照矩阵（逐项推进台账）

> 需求源：《3.9软件开发（AI中台）-自评.xlsx》（229 个功能点，对标 aistudio.tgc.edu.cn 两站点）。
> 自评列 = 对标站点的实现情况；「分期/缺口簇」= 我方（agentui + intellect-* + AIStack + KG 生态 + tgc-aihub-backend）的建设计划。
> 每批实施完成后更新「状态」列，作为逐项推进的唯一台账。

## 分期口径

- **P1（已实施）**：门户骨架（aihub.html 独立入口 + 五中心顶栏 + HubLayout 二级菜单）+ 存量页面重组映射 + BFF 管道三件（tgc-aihub / aistack / 既有 kg，均缺省关闭、fail-closed 404）
- **P2（缺口轻量批）**：**模型管理域集成 AIStack**（GPUStack fork，能力映射见 docs/tgc-aihub/aistack-integration.md）——模型清单/详情/发布记录/上下架/文件/外部模型(model-providers)/调试(test-model)/接口文档/访问日志(usage)；模型体验 Playground（复刻 aistack-ui playground 逻辑）；**组件中心增补：注册 sy-kg-mcp（27 工具）为门户首批真实 MCP 组件**（见 docs/tgc-aihub/kg-ecosystem-integration.md §4）；知识中心深化；数据集版本；关联对话流
- **P2b（Go 后端一期 `tgc-aihub-backend`）**：多人标注、自动标注、数据集版本/成员权限、敏感词、成长记录、组件访问日志落盘（经 BFF `/api/bff/tgc-aihub/*` 管道）
- **P3（训练域与重缺口）**：模型微调、模型评估（**执行底座已拍板=intellect-aidevops（Cube Studio fork）Pipeline/NNI/任务模板**，tgc-aihub-backend 仅做门户侧任务聚合；算力=aidevops 多集群纳管，备选 AIStack `/v2/gpu-instances`）、智能问数（**验收口径已拍板=图谱问数**：基于 sy-kg-mcp `query_graph` + LinkML 本体 schema 实现，只读 Cypher 沙箱兜底；依赖 P2 的 sy-kg-mcp 注册；原数仓 NL2SQL 路径取消）、高代码应用

## 缺口簇索引

| 簇 | 内容 | 分期 | 详细文档 |
|---|---|---|---|
| G1 | 训练域（微调/评估；执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板） | P3 | aistack-integration.md §5 |
| G2 | 高代码应用（git 工程+webhook） | P3 | — |
| G3 | 智能问数（验收口径=图谱问数，2026-12-01 拍板） | P3 | kg-ecosystem-integration.md §3.2 |
| G4 | 多人标注/自动标注 | P2b | kg-ecosystem-integration.md §3.2 |
| G5 | 数据集成员权限 | P2b | — |
| G6 | 组件访问日志落盘 | P2b | — |
| G7 | 外部模型接入（历史簇号，已并入 G14） | P2 | aistack-integration.md |
| G8 | 敏感词/成长记录 | P2b | — |
| G9 | 模型体验 Playground（历史簇号，已并入 G14） | P2 | aistack-integration.md §4 |
| G10 | 知识中心深化（高级搜索/模板/解析/片段） | P2 | kg-ecosystem-integration.md §3.3 |
| G11 | 数据集版本管理 | P2 | — |
| G12 | 关联对话流 | P2 | — |
| G13 | 加入项目 | P2 | — |
| G14 | 模型管理集成 AIStack | P2 | aistack-integration.md |

## 汇总统计

- P1: 137 项
- P2: 54 项
- P2b: 15 项
- P3: 23 项

## 对照表

| 序号 | 一级功能 | 二级功能 | 功能点 | 对标自评 | 承载方式 / 缺口簇 | 分期 | 状态 |
|---|---|---|---|---|---|---|---|
| 1 | 开发中心 | 我的应用 | 应用列表 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 2 | 开发中心 | 我的应用 | 删除功能 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 3 | 开发中心 | 我的应用 | 复制功能 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 4 | 开发中心 | 我的应用 | 应用搜索 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 5 | 开发中心 | 我的应用 | 应用详情 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 6 | 开发中心 | 我的应用 | 新建应用 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 7 | 开发中心 | 我的应用 | 高代码应用新建 | 未实现（当前仅支持工作流/助手，无此入口） | G2 高代码应用(git 工程+webhook) | P3 | 待实施 |
| 8 | 开发中心 | 我的应用 | 工程创建 | （空） | G2 高代码应用(git 工程+webhook) | P3 | 待实施 |
| 9 | 开发中心 | 我的应用 | 组件与模型信息自动回写 | （空） | G2 高代码应用(git 工程+webhook) | P3 | 待实施 |
| 10 | 开发中心 | 我的应用 | 编排应用新建 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 11 | 开发中心 | 我的应用 | 开始节点 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 12 | 开发中心 | 我的应用 | 结束节点 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 13 | 开发中心 | 我的应用 | 异常捕获 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 14 | 开发中心 | 我的应用 | 条件分支 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 15 | 开发中心 | 我的应用 | LLM | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 16 | 开发中心 | 我的应用 | 代码执行 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 17 | 开发中心 | 我的应用 | 组件 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 18 | 开发中心 | 我的应用 | 变量聚合 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 19 | 开发中心 | 我的应用 | 模版转换 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 20 | 开发中心 | 我的应用 | 参数提取 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 21 | 开发中心 | 我的应用 | 并行 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 22 | 开发中心 | 我的应用 | 智能体应用新建 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 23 | 开发中心 | 我的应用 | 人设与回复逻辑 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 24 | 开发中心 | 我的应用 | 大模型配置 | 已实现｜A：打开根站 → 顶部「构建」→「应用」… | 门户 /aihub/dev(内嵌智能体/会话,编排=画布 /agent/:id) | P1 | 待实施 |
| 25 | 开发中心 | 我的应用 | 智能问数新建 | 未实现（当前仅支持工作流/助手，无此入口） | G3 智能问数(验收口径=图谱问数，2026-12-01 拍板：sy-kg-mcp query_graph+LinkML 本体 schema，只读沙箱兜底，依赖 P2 sy-kg-mcp 注册；见 kg-ecosystem-integration.md §3.2) | P3 | 待实施 |
| 26 | 开发中心 | 我的应用 | 关联对话流 | 未实现（当前仅支持工作流/助手，无此入口） | G3 智能问数(验收口径=图谱问数，2026-12-01 拍板：sy-kg-mcp query_graph+LinkML 本体 schema，只读沙箱兜底，依赖 P2 sy-kg-mcp 注册；见 kg-ecosystem-integration.md §3.2) | P3 | 待实施 |
| 27 | 开发中心 | 我的组件 | 组件清单 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 28 | 开发中心 | 我的组件 | 组件列表 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 29 | 开发中心 | 我的组件 | 组件搜索 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 30 | 开发中心 | 我的组件 | 组件详情 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 31 | 开发中心 | 我的组件 | 组件详情 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 32 | 开发中心 | 我的组件 | 组件概述 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 33 | 开发中心 | 我的组件 | 组件接口文档 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 34 | 开发中心 | 我的组件 | 组件请求示例、响应示例 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 35 | 开发中心 | 我的组件 | 组件访问日志 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 36 | 开发中心 | 我的组件 | 组件编辑 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 37 | 开发中心 | 我的组件 | 组件接口编辑 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 38 | 开发中心 | 我的组件 | 组件发布 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 39 | 开发中心 | 我的组件 | 组件下架 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 40 | 开发中心 | 我的组件 | 组件调试 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 41 | 开发中心 | 我的组件 | 新建组件 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 42 | 开发中心 | 我的组件 | 配置组件基础信息 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 43 | 开发中心 | 我的组件 | 配置HTTP接口信息 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 44 | 开发中心 | 我的组件 | 组件调试 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 45 | 开发中心 | 我的组件 | 组件保存 | 已实现｜A：根站 → 「构建」→「工具」（内置/… | 工具页 /files/skills、MCP(user-setting/mcp；sy-kg-mcp 27 工具为首批真实组件候选，见 kg-ecosystem-integration.md §4) | P1 | 待实施 |
| 46 | 开发中心 | 数据集 | 数据清单 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 47 | 开发中心 | 数据集 | 数据列表 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 48 | 开发中心 | 数据集 | 数据集搜索 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 49 | 开发中心 | 数据集 | 数据集详情 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 50 | 开发中心 | 数据集 | 查看历史版本 | 未实现（适配中） | G11 数据集版本管理 | P2 | 待实施 |
| 51 | 开发中心 | 数据集 | 数据集删除 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 52 | 开发中心 | 数据集 | 新增版本 | 未实现（适配中） | G11 数据集版本管理 | P2 | 待实施 |
| 53 | 开发中心 | 数据集 | 成员权限管理 | （空） | G5 数据集成员权限 | P2b | 待实施 |
| 54 | 开发中心 | 数据集 | 数据创建 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 55 | 开发中心 | 数据集 | 配置数据基本信息 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 56 | 开发中心 | 数据集 | 数据集上传 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 57 | 开发中心 | 数据集 | 数据详情 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 58 | 开发中心 | 数据集 | 标注 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 59 | 开发中心 | 数据集 | 手动标注 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 60 | 开发中心 | 数据集 | 自动标注 | 未实现（适配中） | G4 自动标注 | P2b | 待实施 |
| 61 | 开发中心 | 数据集 | 导入 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 62 | 开发中心 | 数据集 | 发布 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 63 | 开发中心 | 数据集 | 新增数据 | 已实现｜A：根站 → 「数据集」（搜索/创建数据… | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 64 | 开发中心 | 数据标注 | 标注任务列表 | 已实现｜A：根站 → 「标注」→「创建标注任务」 | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 65 | 开发中心 | 数据标注 | 搜索 | 已实现｜A：根站 → 「标注」→「创建标注任务」 | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 66 | 开发中心 | 数据标注 | 详情 | 已实现｜A：根站 → 「标注」→「创建标注任务」 | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 67 | 开发中心 | 数据标注 | 导入 | 已实现｜A：根站 → 「标注」→「创建标注任务」 | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 68 | 开发中心 | 数据标注 | 新增数据 | 已实现｜A：根站 → 「标注」→「创建标注任务」 | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 69 | 开发中心 | 数据标注 | 发布 | 已实现｜A：根站 → 「标注」→「创建标注任务」 | 知识库数据集 /knowledge/dataset | P1 | 待实施 |
| 70 | 开发中心 | 多人标注 | 任务列表 | 未实现（适配中） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 71 | 开发中心 | 多人标注 | 创建任务 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 72 | 开发中心 | 多人标注 | 任务分配 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 73 | 开发中心 | 多人标注 | 保存任务 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 74 | 开发中心 | 多人标注 | 标注进度 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 75 | 开发中心 | 多人标注 | 标注任务信息 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 76 | 开发中心 | 多人标注 | 标注任务列表内容 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 77 | 开发中心 | 多人标注 | 结束标注 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 78 | 开发中心 | 多人标注 | 删除 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 79 | 开发中心 | 多人标注 | 停止 | （空） | G4 多人标注(tgc-aihub-backend 自建，QA 对 schema 与 ontoweb 标注域不匹配；任务/审核模型参考 ontoweb) | P2b | 待实施 |
| 80 | 开发中心 | 我的模型 | 模型清单 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 81 | 开发中心 | 我的模型 | 模型搜索 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 82 | 开发中心 | 我的模型 | 模型详情 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 83 | 开发中心 | 我的模型 | 模型删除 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 84 | 开发中心 | 我的模型 | 模型下架 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 85 | 开发中心 | 我的模型 | 模型上架 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 86 | 开发中心 | 我的模型 | 模型发布 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 87 | 开发中心 | 我的模型 | 模型详情 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 88 | 开发中心 | 我的模型 | 模型概述 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 89 | 开发中心 | 我的模型 | 模型参数 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 90 | 开发中心 | 我的模型 | 访问日志 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 91 | 开发中心 | 我的模型 | 模型接口文档 | （空） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 92 | 开发中心 | 我的模型 | 模型请求示例、响应示例 | （空） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 93 | 开发中心 | 我的模型 | 模型调用示例 | （空） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 94 | 开发中心 | 我的模型 | 模型文件 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 95 | 开发中心 | 我的模型 | 模型发布记录列表 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 96 | 开发中心 | 我的模型 | 发布状态 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 97 | 开发中心 | 我的模型 | 新建模型 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 98 | 开发中心 | 我的模型 | 配置模型基本信息 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 99 | 开发中心 | 我的模型 | 模型工程创建 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 100 | 开发中心 | 我的模型 | 上传模型文件 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 101 | 开发中心 | 我的模型 | 模型部署 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 102 | 开发中心 | 我的模型 | 新建外部模型 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 103 | 开发中心 | 我的模型 | 配置模型基本信息 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 104 | 开发中心 | 我的模型 | 配置模型接口 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 105 | 开发中心 | 我的模型 | 模型调试 | （空） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 106 | 开发中心 | 模型微调 | 新建任务 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 107 | 开发中心 | 模型微调 | 配置任务基本信息 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 108 | 开发中心 | 模型微调 | 配置参数 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 109 | 开发中心 | 模型微调 | 创建训练任务 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 110 | 开发中心 | 模型微调 | 启动训练任务 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 111 | 开发中心 | 模型微调 | 删除训练任务 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 112 | 开发中心 | 模型微调 | 查看日志 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 113 | 开发中心 | 模型微调 | 训练结果 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 114 | 开发中心 | 模型微调 | 发布模型 | 已实现｜A：根站 → 「模型」→「模型微调」→「… | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 115 | 开发中心 | 模型评估 | 测试集选择 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 116 | 开发中心 | 模型评估 | 模型评估任务列表 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 117 | 开发中心 | 模型评估 | 评估指标配置 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 118 | 开发中心 | 模型评估 | 评估任务创建基本信息 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 119 | 开发中心 | 模型评估 | 评估任务创建参数配置 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 120 | 开发中心 | 模型评估 | 评估过程监控 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 121 | 开发中心 | 模型评估 | 开启 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 122 | 开发中心 | 模型评估 | 训练结果 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 123 | 开发中心 | 模型评估 | 删除 | 已实现｜A：根站 → 「评测」→「创建」 | G1 训练域(执行底座=aidevops Pipeline/NNI 任务模板，2026-12-01 拍板；tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack /v2/gpu-instances) | P3 | 待实施 |
| 124 | 开发中心 | 我的团队 | 团队清单 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 125 | 开发中心 | 我的团队 | 团队清单 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 126 | 开发中心 | 我的团队 | 团队搜索 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 127 | 开发中心 | 我的团队 | 团队详情 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 128 | 开发中心 | 我的团队 | 团队详情 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 129 | 开发中心 | 我的团队 | 团队概述 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 130 | 开发中心 | 我的团队 | 添加成员 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 131 | 开发中心 | 我的团队 | 删除成员 | 已实现｜A：根站 → 「系统」→「组织与成员」/… | 团队设置 /user-setting/team、admin /admin/teams | P1 | 待实施 |
| 132 | 开发中心 | 我的团队 | 加入项目 | （空） | G13 加入项目 | P2 | 待实施 |
| 133 | 应用中心 | 应用管理 | 应用清单 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 134 | 应用中心 | 应用管理 | 应用筛选 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 135 | 应用中心 | 应用管理 | 应用搜索 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 136 | 应用中心 | 应用管理 | 应用详情 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 137 | 应用中心 | 应用管理 | 应用体验 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 138 | 应用中心 | 应用管理 | 应用详情 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 139 | 应用中心 | 应用管理 | 接口文档 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 140 | 应用中心 | 应用管理 | 基本信息 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 141 | 应用中心 | 应用管理 | 智能体配置 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 142 | 应用中心 | 应用管理 | 关联FAQ知识 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 143 | 应用中心 | 应用管理 | 关联文档知识 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 144 | 应用中心 | 应用管理 | 关联对话流 | 未实现（当前仅支持工作流/助手，无此入口） | G12 关联对话流 | P2 | 待实施 |
| 145 | 应用中心 | 应用管理 | 关联应用 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 146 | 应用中心 | 应用管理 | 敏感词 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | G8 敏感词/成长记录持久化 | P2b | 待实施 |
| 147 | 应用中心 | 应用管理 | 成长记录 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | G8 敏感词/成长记录持久化 | P2b | 待实施 |
| 148 | 应用中心 | 应用管理 | 问答界面 | 已实现｜A：根站 → 「构建」→「应用」（筛选/… | 门户 /aihub/apps(内嵌应用列表)、/applications | P1 | 待实施 |
| 149 | 组件中心 | 组件管理 | 组件清单 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 150 | 组件中心 | 组件管理 | 组件卡片清单 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 151 | 组件中心 | 组件管理 | 组件筛选 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 152 | 组件中心 | 组件管理 | 组件搜索 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 153 | 组件中心 | 组件管理 | 组件详情 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 154 | 组件中心 | 组件管理 | 组件详情 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 155 | 组件中心 | 组件管理 | 组件概述 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 156 | 组件中心 | 组件管理 | 组件接口文档 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 157 | 组件中心 | 组件管理 | 组件使用示例 | 已实现｜A：根站 → 「构建」→「工具」 | 门户 /aihub/components、工具页、资源市场 /hub | P1 | 待实施 |
| 158 | 组件中心 | 组件管理 | 访问日志 | 未实现（适配中） | G6 访问日志落盘 | P2b | 待实施 |
| 159 | 知识中心 | FAQ知识 | FAQ知识清单 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 160 | 知识中心 | FAQ知识 | FAQ卡片清单 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 161 | 知识中心 | FAQ知识 | FAQ卡片搜索 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 162 | 知识中心 | FAQ知识 | FAQ重置 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 163 | 知识中心 | FAQ知识 | FAQ卡片新建 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 164 | 知识中心 | FAQ知识 | FAQ卡片查看详情 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 165 | 知识中心 | FAQ知识 | FAQ卡片删除 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 166 | 知识中心 | FAQ知识 | FAQ知识详情 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 167 | 知识中心 | FAQ知识 | FAQ知识卡片编辑 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 168 | 知识中心 | FAQ知识 | FAQ知识卡片状态 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 169 | 知识中心 | FAQ知识 | FAQ类目新增 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 170 | 知识中心 | FAQ知识 | FAQ类目编辑 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 171 | 知识中心 | FAQ知识 | FAQ类目删除 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 172 | 知识中心 | FAQ知识 | FAQ类目查询 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 173 | 知识中心 | FAQ知识 | FAQ知识排序 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 174 | 知识中心 | FAQ知识 | FAQ知识搜索 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 175 | 知识中心 | FAQ知识 | FAQ搜索重置 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 176 | 知识中心 | FAQ知识 | FAQ高级搜索 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 177 | 知识中心 | FAQ知识 | FAQ知识新增 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 178 | 知识中心 | FAQ知识 | FAQ知识导入 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 179 | 知识中心 | FAQ知识 | FAQ知识导出 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 180 | 知识中心 | FAQ知识 | FAQ下载导入模板 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 181 | 知识中心 | FAQ知识 | FAQ知识查看 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 182 | 知识中心 | FAQ知识 | FAQ知识编辑 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 183 | 知识中心 | FAQ知识 | FAQ知识发布 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 184 | 知识中心 | FAQ知识 | FAQ知识删除 | 已实现｜A：根站 → 「知识」→「QA知识库」 | 知识 hub /knowledge(QA 知识库) | P1 | 待实施 |
| 185 | 知识中心 | 文档知识 | 文档知识清单 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 186 | 知识中心 | 文档知识 | 文档卡片清单 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 187 | 知识中心 | 文档知识 | 文档卡片搜索 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 188 | 知识中心 | 文档知识 | 文档重置 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 189 | 知识中心 | 文档知识 | 文档卡片新建 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 190 | 知识中心 | 文档知识 | 文档卡片查看详情 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 191 | 知识中心 | 文档知识 | 文档知识详情 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 192 | 知识中心 | 文档知识 | 文档知识卡片删除 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 193 | 知识中心 | 文档知识 | 文档知识卡片权限管理 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 194 | 知识中心 | 文档知识 | 文档类目新增 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 195 | 知识中心 | 文档知识 | 文档类目编辑 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 196 | 知识中心 | 文档知识 | 文档类目删除 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 197 | 知识中心 | 文档知识 | 文档类目查询 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 198 | 知识中心 | 文档知识 | 文档知识排序 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 199 | 知识中心 | 文档知识 | 文档知识搜索 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 200 | 知识中心 | 文档知识 | 文档搜索重置 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 201 | 知识中心 | 文档知识 | 文档高级搜索 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 202 | 知识中心 | 文档知识 | 导入文档 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 203 | 知识中心 | 文档知识 | 文档知识导入 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 204 | 知识中心 | 文档知识 | 文档知识导出 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 205 | 知识中心 | 文档知识 | 文档下载导入模板 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 206 | 知识中心 | 文档知识 | 文档知识查看 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 207 | 知识中心 | 文档知识 | 文档知识编辑 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 208 | 知识中心 | 文档知识 | 文档知识发布 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 209 | 知识中心 | 文档知识 | 文档知识删除 | 已实现｜A：根站 → 「知识」→「文档知识库」 | 知识 hub /knowledge(文档知识库) | P1 | 待实施 |
| 210 | 知识中心 | 文档知识 | 文档解析详情 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 211 | 知识中心 | 文档知识 | 解析设置 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 212 | 知识中心 | 文档知识 | 文档片段生效配置 | 未实现（适配中） | G10 知识中心深化(高级搜索/模板/解析/片段——KG 双仓不覆盖，kb-app 能力核验+自建，见 kg-ecosystem-integration.md §3.3) | P2 | 待实施 |
| 213 | 模型中心 | 模型管理 | 模型清单 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 214 | 模型中心 | 模型管理 | 模型卡片清单 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 215 | 模型中心 | 模型管理 | 模型筛选 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 216 | 模型中心 | 模型管理 | 模型搜索 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 217 | 模型中心 | 模型管理 | 模型详情 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 218 | 模型中心 | 模型管理 | 模型体验 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 219 | 模型中心 | 模型管理 | 模型概述 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 220 | 模型中心 | 模型管理 | 模型接口文档 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 221 | 模型中心 | 模型管理 | 模型参数 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 222 | 模型中心 | 模型管理 | 模型文件 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 223 | 模型中心 | 模型管理 | 发布记录 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 224 | 模型中心 | 模型管理 | 访问日志 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 225 | 模型中心 | 模型管理 | 使用示例 | 已实现｜A：根站 → 「模型」→「模型管理」；B… | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 226 | 模型中心 | 模型管理 | 模型体验 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 227 | 模型中心 | 模型管理 | 模型参数设置 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 228 | 模型中心 | 模型管理 | 模型消息发送 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
| 229 | 模型中心 | 模型管理 | 历史消息 | 未实现（适配中） | AIStack /v2 对应端点（docs/tgc-aihub/aistack-integration.md §2） | P2 | 待实施 |
