# tgc-aihub（AI 中台）方案总纲与管理入口

> 本文档是 tgc-aihub 方案的**唯一管理入口**：总体架构、关键决策日志、分期路线图与状态、文档索引、管理约定。
> 变更方案时先改这里（决策日志 + 状态），再同步对应子文档；逐项功能进度以 [requirement-mapping.md](./requirement-mapping.md) 为准。
> 最后更新：2026-12-01。

## 1. 项目目标

对标《3.9软件开发（AI中台）-自评.xlsx》（229 个功能点，基准站 aistudio.tgc.edu.cn）建设 AI 中台：

- **前端**：agentui 内建独立 vite entry 子项目（tgc-aihub web，`aihub.html`），顶栏替换为五大中心（开发/应用/组件/知识/模型）
- **后端**：组合既有生态（intellect-team / intellect-aistack / intellect-rag+kb-app / ontoweb-kg+sy-kg-mcp / intellect-aidevops / intellect-auth），缺口由新建 Go 工程 tgc-aihub-backend 承接
- **推进方式**：P1 → P2 → P2b → P3 分期，逐项推进，台账制管理

## 2. 总体架构（生态终局）

```
tgc-aihub 门户（agentui 双入口：index.html 主 SPA + aihub.html 门户）
 顶栏五中心：开发中心 / 应用中心 / 组件中心 / 知识中心 / 模型中心
 ├─ 智能体/会话/Agent 编排   → intellect-team（gateway :9091，/v1/runs+审批澄清）+ canvas DSL(intellect-rag)
 ├─ 模型服务 MaaS（模型管理域）→ intellect-aistack（GPUStack fork，/v2 管理 + /v1 OpenAI）【P2 集成】
 ├─ 知识图谱/知识工程        → ontoweb-kg(:8089 /sy，已集成七页签) + sy-kg-mcp(:8000 MCP，P2 注册)
 │                            └─ G3 智能问数（图谱问数口径）基于 query_graph+本体 schema【P3，依赖 sy-kg-mcp】
 ├─ 训练执行/算力/数据资产    → intellect-aidevops（Cube Studio fork，Pipeline/NNI/任务模板/多集群）【G1 执行底座】
 ├─ 知识库 RAG               → intellect-rag/kb-app（已集成，/api /v1 直达）
 ├─ 统一认证                 → intellect-auth（casdoor fork，OIDC；agentui /auth 已通）
 └─ 缺口承接                 → tgc-aihub-backend（Go+gin+GORM+MySQL，P2b 建：
                               多人标注/数据集版本/成员权限/敏感词/成长记录/组件访问日志/门户侧任务聚合）
```

BFF 管道三件（均缺省关闭、fail-closed 404）：`/api/bff/tgc-aihub/*`（Go 后端）、`/api/bff/aistack/*`（AIStack，服务账号 Key）、`/api/bff/kg/*`（ONTOWEB，既有）。

## 3. 关键决策日志（Decision Log）

| # | 日期 | 决策 | 影响 | 状态 |
|---|---|---|---|---|
| D0 | 2026-12-01 | tgc-aihub web=agentui 独立 vite entry 子项目；后端缺口建 Go 工程；训练域放 P3；顶栏替换为五中心（方案批准） | 全局 | ✅ 已实施（P1） |
| D1 | 2026-12-01 | 模型管理域（#80-105/#213-229，43 行）集成 intellect-aistack，改判 P2 | 矩阵 P1=137/P2=54 | ✅ 管道已铺，页面待 P2 |
| D2 | 2026-12-01 | 组件中心增补：注册 sy-kg-mcp（27 工具）为门户首批真实 MCP 组件 | P2 新增项 | 待实施 |
| D3 | 2026-12-01 | **G3 智能问数验收口径=图谱问数**（sy-kg-mcp query_graph+LinkML 本体 schema，只读沙箱兜底）；数仓 NL2SQL 路径取消；依赖 D2 | G1/G3 行 | ✅ 已写入矩阵 |
| D4 | 2026-12-01 | **G1 训练执行底座=intellect-aidevops**（Pipeline/NNI/任务模板），tgc-aihub-backend 仅做门户侧任务聚合；备选算力 AIStack `/v2/gpu-instances` | G1 全部 18 行 | ✅ 已写入矩阵 |
| D5 | 2026-12-01 | **应用管理/门户/上架下发不考虑用 hiedu 承接**（与 tgc-aihub 功能目标不一致）——应用中心由 agentui applications 承载+自建扩展；tgc-aihub-backend 不做 hiedu 通道③收端 | 应用中心/团队域 | ✅ 已定 |
| D6 | 2026-12-01 | 多人标注（G4）维持 P2b 自建（ontoweb 标注域是语料标注，QA 对 schema 不匹配；仅任务/审核模型参考） | G4 行 | ✅ 已定 |
| D7 | 2026-12-01 | 生态仓库本地化：intellect-aidevops（全量历史）、intellect-aistack{,-ui} 均放 `~/workspace/` 项目同级 | 环境 | ✅ 已完成 |

## 4. 分期路线图与状态

| 批次 | 内容 | 状态 |
|---|---|---|
| **P1 门户骨架+存量重组** | aihub.html 双入口、五中心顶栏替换、/aihub/* 门户页（dev/apps 中心内嵌存量页）、BFF 三管道（tgc-aihub/aistack 缺省关+既有 kg）、需求矩阵、部署增量 | ✅ **已实施（未提交）**，全量验证绿（jest 898/bff 1516/双入口构建/浏览器冒烟） |
| **P2 缺口轻量批** | ①AIStack 模型管理域页面集成（清单/详情/发布记录/上下架/文件/外部模型/调试/接口文档/访问日志）②模型体验 Playground（复刻 aistack-ui playground 四件套）③**sy-kg-mcp 注册（D2，G3 前置）**④知识中心深化（G10）⑤数据集版本（G11）⑥关联对话流（G12） | 待实施 |
| **P2b Go 后端一期** | `~/workspace/tgc-aihub-backend`：多人标注（G4）、自动标注、数据集版本/成员权限（G5/G11 落库）、敏感词/成长记录（G8）、组件访问日志落盘（G6）；门户侧任务聚合（D4） | 待实施（工程未建） |
| **P3 训练域与重缺口** | 模型微调/评估（**执行底座=aidevops**，见 D4）、智能问数图谱问数（D3，依赖 P2 sy-kg-mcp）、高代码应用（G2：git 工程+webhook） | 待实施 |

统计（矩阵 v3.1）：**P1=137 / P2=54 / P2b=15 / P3=23**（229 项）。

## 5. 文档索引

| 文档 | 职责 |
|---|---|
| [requirement-mapping.md](./requirement-mapping.md) | **逐项台账（唯一进度真源）**：229 行 ×（承载方式/缺口簇/分期/状态）+ 簇索引 G1-G14 |
| [aistack-integration.md](./aistack-integration.md) | 模型管理域集成：AIStack 能力映射（序号→端点）、BFF 管道与鉴权演进、UI 参考资产 |
| [kg-ecosystem-integration.md](./kg-ecosystem-integration.md) | KG 生态评估：ontoweb-kg + sy-kg-mcp 能力面、覆盖判定、集成路径 |
| 本文档 | 总纲：架构/决策日志/路线图/管理约定 |

## 6. 生态环境（本地仓库位置）

| 仓库 | 本地路径 | 说明 |
|---|---|---|
| **tgc-aihub-backend** | `~/workspace/tgc-aihub-backend` | 本项目缺口后端（Go，独立仓；gitee.com/wustbd/tgc-aihub-backend 待建） |
| **tgc-aihub-web** | `~/workspace/tgc-aihub-web` | 门户**发布镜像仓**（gitee.com/wustbd/tgc-aihub-web 待建）；单一事实源在 agentui，经 `scripts/sync-tgc-aihub-web.sh` 单向同步 |
| intellect-aidevops | `~/workspace/intellect-aidevops` | Cube Studio fork，全量历史（802 commits）；G1 执行底座 |
| intellect-aistack / -ui | `~/workspace/intellect-aistack{,-ui}` | GPUStack fork 快照；模型管理域上游 |
| ontoweb-kg / sy-kg-mcp | `~/workspace/ontoweb-kg`、`~/workspace/sy-kg-mcp` | KG 平台（已集成）/ 知识工程 MCP |
| intellect-team / -rag / -dsl / -mem / -kb-app / -auth | `~/workspace/intellect-*` | 既有生态（会话/知识库/画布/记忆/认证） |

## 7. 管理约定

1. **单一进度真源**：功能点进度只看 requirement-mapping.md「状态」列；每批实施完成立即更新，并在本 README §4 回写批次状态。
2. **决策管理**：任何方向性变更（分期调整/上游换承接方/验收口径）先在本 README §3 追加决策行（带日期+拍板人），再同步矩阵与子文档；簇号只增不重编，废弃簇标注「已并入/已取消」。
3. **文档一致性**：新增/修订文档后跑一遍交叉核对（序号范围 vs 矩阵实测、簇号、分期统计、env 变量名、文件引用存在性）——上次评审修复过 4 处（#209→#213、G7/G9 空洞、标注行口径、kg 代理入图），勿再引入同类问题。
4. **矩阵重生成**：requirement-mapping.md 由脚本从 xlsx 生成（生成器规则见会话记录/文档头注释），重生成后需手工回填：分期口径措辞、簇索引、以及历次手工修正。
5. **上游零侵入**：aidevops/aistack 均遵循 fork 可同步原则——tgc-aihub 不要求改其核心；增量走插件/外围（参考 intellect-gpustack-plugin 模式）。
6. **安全基线**：所有 BFF 代理缺省 fail-closed；白名单按域最小开放；服务凭证（API Key/断言私钥）一律 BFF 代持，不落前端。

## 8. 风险与依赖（当前）

| 风险/依赖 | 影响 | 缓解 |
|---|---|---|
| 全部改动**未提交**（24+ 文件） | 版本管理风险 | 待用户确认后 git 提交（建议开分支 `feat/tgc-aihub-p1`） |
| AIStack/aidevops 服务地址与服务账号未配置 | BFF 管道缺省关闭，P2 联调前置 | 部署侧提供 AISTACK_BASE_URL+API_KEY、aidevops 通道 |
| tgc-aihub-backend 未建 | P2b 全部阻塞 | P2 期间并行启动 Go 工程骨架 |
| GPU 集群可用性 | P3 训练域执行 | aidevops 多集群纳管现状待核实（cs5/cs6） |
| aidevops×aistack serving 重叠 | 模型服务边界 | 沿用「并存互补」原则（aidevops 文档已评估），边界在 P2 详设时细化 |
