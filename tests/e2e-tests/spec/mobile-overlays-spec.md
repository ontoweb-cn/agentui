# 移动端适配阶段二第二批（第 3～8 项）· 实施与修复方案（Spec）

> 模块：`mobile-overlays` · 2026-12-11 · 批准门产物
> 上游：手册 [弹层与次级页面用户手册 v1.0](../../../docs/mobile-overlays-manual.md) · 大纲 [outline/mobile-overlays.md](../outline/mobile-pages.md 的同目录 mobile-overlays.md) · 前置 [mobile-pages-spec](./mobile-pages-spec.md)（批次一 `86d6069`）
> 授权状态：用户对「下一批做第 3～8 项」回复「确认」；按阶段二开工约定「要拍板的取舍先按推荐意见实施、在报告里单列」，视为**预先授权**；本 spec 作为留痕，不阻塞后续步骤。

---

## 1. 基线执行结果（步骤 5）

构建批次一终态 `86d6069`（`.tmp/dist-86d6069`）。合计 **PASS 22 / FAIL 15**（TC-MO-05 像素回归同产物对比全 0%；TC-MO-06 锁定目录无改动通过），逐项见大纲 §4 与 `results/mobile-overlays/baseline/`。执行器本身经过四轮修正（探针裁剪判定、合法横滑容器清单、probe 解析、桩路由键），定稿基线见 `results/mobile-overlays/baseline`。

## 2. 缺陷清单

| # | 缺陷 | 严重度 | 依据 |
|---|---|---|---|
| F-01 | 约 20 处行内操作靠悬停显隐，触屏不可见：会话/聊天卡/知识库卡「⋯」、消息操作条、文件页行操作、技能卡、数据源/聊天渠道/MCP/模型设置、智能体卡与任务卡、白名单行、记忆消息行、模板「使用模板」（主操作完全不可达）等 | **P1** | 全仓 grep + 大纲 D-01；浏览器实测「⋯」透明度 0 |
| F-02 | 文件行「详情」HoverCard 只认悬停，触屏点击打不开（实测 `open:false`），文档详情在手机上不可达 | **P1** | TC-MO-01-03 |
| F-03 | `!w-[560~900px]` Modal 8 处：智能体日志详情、dataflow 切步/重跑、删除渠道/数据源确认、个人资料、记忆新建、消息内容查看——390px 全部超宽 | **P1** | 大纲 D-03 |
| F-04 | 解析方法弹窗 `max-w-[50vw]`：390px 下 195px，表单不可用（修复方式为断点式；首稿的 `min(50vw,…)` 是全视口 no-op，评审 P0 指出后废弃） | **P1** | TC-MO-02-03（产物反查） |
| F-05 | 模板预览右侧 Sheet 用默认 `w-1/3`：390px 下 130px | P2 | 大纲 D-05 |
| F-06 | 悬浮聊天窗 `w-[380px]` 固定定位，390px 下左边缘出屏（定位边距不动：收窄宽度后左缘已在屏内） | P2 | 大纲 D-06 |
| F-07 | 页面定宽容器：搜索首页 `w-[780px]`、搜索设置 `w-[440px]`、记忆设置 `w-[768px]`、MCP 空态 `w-[590px]` | **P1/P2** | 大纲 D-07 |
| F-08 | 模型中心 5 张表 `min-w-[780~1180px]`，内容区仅 ~326px（图标栏之外） | P2 | 大纲 D-08 |
| F-09 | 聚合任务中心 7 列固定宽表 + 数据源日志表体 `min-w-[1280px]` | P2 | TC-MO-03-06（表头 7 列实测） |
| F-10 | 解析结果页 `w-2/5 + w-3/5` 双栏，390px 下 140/216px 双窄条 | **P1** | 大纲 D-11 |
| F-11 | 分块查看器同构双栏（156/234px） | **P1** | 大纲 D-12 |
| F-12 | 多模型调试 3 卡横排 + 输入框 `px-[20%]`（手机收成 `px-3`）+ header `px-10`（手机收成 `px-3`） | **P1** | 大纲 D-13 |
| F-13 | 搜索页主区 + `w-[440px]` 设置面板并排（手机上面板改内容区内的全屏覆盖层，`max-md:absolute inset-0`） | **P1** | 大纲 D-14 |
| F-14 | 模板页侧栏（复核后不适用：该路由渲染 `ee/features/data/templates.tsx`，侧栏手机上本就隐藏；被重定向取代的旧页不在路由上） | — | 大纲 D-15（处置修订） |
| F-23（评审新增） | 模板预览 Sheet 首稿 `w-[min(600px,100vw)]` 无断点门，768～1799px 桌面从 480px 变 600px | P1（已整改） | 质量评审 P1-1；终稿 `max-md:w-full`，桌面恢复默认 `w-1/3 max-w-[600px]` |
| F-15 | 记忆页侧栏 `w-[200px]` 恒显，内容区 ~150px | **P1** | 大纲 D-16 |
| F-16 | 管理后台 `aside.w-72` 恒显（`w-screen` 行），内容区 ~30px | **P1** | 大纲 D-17（受限：登录墙内，代码评审口径） |
| F-17 | 安装向导 390px 溢出（实测 20 个元素超出右边缘：步骤条、介绍卡片文字被裁） | **P1** | TC-MO-03-01 修复前截图 |
| F-18 | 全仓库无 `env(safe-area-inset-bottom)`：聊天输入框会被手势条压住 | P2 | TC-MO-04-03 |
| F-19 | 重型页（知识图谱 G6、分块查看器、智能体画布）无任何窄屏提示 | P2 | TC-MO-04-01 |
| F-20 | 聊天引用 PDF 抽屉 `width='50vw'`：390px 下 195px（修复方式同 F-04：桌面保持内联 50vw，抽屉类加 `max-md:!w-[calc(100vw-2rem)]`） | P2 | 大纲 D-21 |
| F-21 | 顶栏铃铛是无名图标链接（顶栏其余按钮都有 aria-label） | P3 | 大纲 D-22 |
| F-22 | 约 10 组用户可见的无名图标按钮（「⋯」、消息点赞/点踩、文件行操作等） | P3 | 大纲 D-23 |

## 3. 修复方案

| 缺陷 | 落点 | 做法 |
|---|---|---|
| F-01 | 各调用点（约 20 个文件）+ 共享组件 `more-button.tsx`、`message-item/group-button.tsx` | 悬停显隐类上补 `pointer-coarse:` 兜底（`pointer-coarse:opacity-100` / `pointer-coarse:flex` / `pointer-coarse:block`），与批次一 dataset 的现成模式同口径；桌面不变 |
| F-02 | `src/pages/dataset/dataset/dataset-action-cell.tsx` | HoverCard 改受控：`open` 状态 + 触发器 `onClick` 切换（触屏点按可开合），悬停行为保留；单测锁点击展开 |
| F-03 | 8 个 `!w-[...]` Modal 调用点 | 统一改为 `!w-[min(原宽,calc(100vw-2rem))]`：桌面取原宽（像素不变），手机取屏宽减 2rem |
| F-04 | `chunk-method-dialog/index.tsx` | `max-w-[50vw]` → `max-w-[min(50vw,calc(100vw-2rem))]`；内边距负 margin 同步收口 |
| F-05 | `src/ee/features/data/templates.tsx`（使用处，Sheet 组件锁定） | 覆盖宽度 `w-[min(600px,100vw)]` |
| F-06 | `floating-chat-widget.tsx` 3 处 | `max-md:` 下宽度改 `calc(100vw-2rem)`、定位贴边距收窄 |
| F-07 | 4 个页面容器 | 定宽类补 `max-md:w-full` / `max-md:max-w-full`；搜索设置面板手机上改全屏覆盖层（`max-md:` 全屏 + 关闭按钮） |
| F-08 | 模型中心 5 张表（providers/deployments×2/routes/cache-services） | 次要列加 `hidden md:table-cell`（与批次一隐藏列同口径），表格容器横滑保留 |
| F-09 | 任务中心列表表、数据源日志表 | 同 F-08 口径；数据源日志表体 `min-w-[1280px]` 改 `md:min-w-[1280px]` |
| F-10 / F-11 | `dataflow-result/index.tsx`、`chunk/parsed-result/.../knowledge-chunk/index.tsx` | 双栏 flex 补 `max-md:flex-col`，两栏宽度改 `max-md:w-full md:w-2/5` 等；上下堆叠、各自满宽 |
| F-12 | `next-multiple-chat-box.tsx`、`chat/index.tsx` | 卡片容器 `max-md:flex-col`、输入框 `px-[20%]` → `max-md:px-0`、header `px-10` → `max-md:px-3` |
| F-13 | `next-search/index.tsx`、`search-setting.tsx`、`search-home.tsx` | hero 与主区 `max-md:w-full`；设置面板手机上全屏覆盖（`max-md:fixed inset-0`，关闭按钮已有） |
| F-14 / F-15 | `agents/template-sidebar.tsx`、`memory/sidebar/index.tsx` | 侧栏在 `max-md` 下改横向条：`max-md:w-full max-md:flex-row max-md:overflow-x-auto`，内容区占满宽度（与知识库页签条同观感） |
| F-16 | `src/pages/admin/layouts/navigation-layout.tsx` | aside 改 `max-md:flex-col` 版式（导航条在上方、`max-md:w-full max-md:overflow-x-auto`） |
| F-17 | `src/ee/pages/wizard/index.tsx` | 步骤条与卡片在 `max-md` 下收窄：容器 `max-md:w-full max-md:px-4`、步骤间距收窄、步骤文字已 `hidden sm:inline` 保持 |
| F-18 | `single-chat-box.tsx`（输入区容器） | 底部内边距改 `pb-[max(1.25rem,env(safe-area-inset-bottom))]`（与顶栏安全区同写法）；无头环境 env()=0，像素回归不受影响 |
| F-19 | 新增 `src/components/desktop-hint.tsx`；知识图谱页、分块查看器、智能体画布（canvas-plugin 编辑器头部） | `<768px` 时页面顶部渲染提示条「此页面交互较重，建议在桌面端使用」（`data-testid="desktop-hint"`），常驻不阻断 |
| F-20 | `pdf-drawer/index.tsx` | `width='50vw'` → `width='min(50vw, calc(100vw-2rem))'`（样式属性里用 min()） |
| F-21 / F-22 | `bell-button.tsx` 及约 10 组图标按钮 | 补 `aria-label`（读屏名称），外观零改动；`bell-button` 有既有单测可扩 |
| 测试 | 单测新增：`desktop-hint` 组件、`more-button` 与 `message-item/group-button` 的触屏常显类、`dataset-action-cell` 点击展开「详情」、`bell-button` aria-label；执行器 `fixtures/mobile-overlays/run.mjs`；桩新增 agent 模板路由 | 见大纲 §2 |

## 4. 取舍说明（按推荐意见实施，待用户确认）

1. **触屏常显仍按 `pointer-coarse` 判断，不按屏宽**（与批次一取舍 3 同口径）：触屏平板同样常显，窄窗口用鼠标仍可悬停。
2. **弹窗收口分两式**：定宽 `!w-[原宽]` 的 Modal 用 `min(原宽, calc(100vw-2rem))`（宽视口取原宽、窄视口取屏宽减边距）；`50vw` 型的 max-width 用断点式 `max-w-[50vw] max-md:max-w-[calc(100vw-2rem)]`——首稿把两者都写成 `min(50vw,…)`，数学上是全视口 no-op（评审 P0 指出后返工）。桌面像素零变化；手机上弹窗贴近全宽、内部自有滚动。
3. **两栏页在手机上一律上下堆叠**，不做页签切换：解析结果、分块查看器、多模型调试同构处理，实现最小、可预期。
4. **自带侧栏（记忆/模板/管理后台）在手机上变成内容区上方的横向条**，不做抽屉：与知识库页签条观感一致；条内可横滑；桌面侧栏不变。
5. **搜索设置在手机上是全屏覆盖层**（与阶段一聊天设置面板同口径），不再挤压主区。
6. **重型页提示常驻显示、不提供「不再提示」**：这类页面在手机上能渲染但交互受限，提示是建议而非阻断；后续若要记忆用户选择需另加存储，本批不做。
7. **宽表格只隐藏次要列 + 保留容器横滑**，不重排列、不做卡片化：与批次一表格取舍一致；各表保留的列见代码注释。
8. **模型中心各服务的列选择**按「名称 / 状态 / 主要操作优先」：不同服务表列多寡不一，逐表人工挑选，清单在各自文件的注释里。
9. **a11y 只补 `aria-label`，不做可视化文案**：图标按钮外观零变化；中文名称直接写中文（与界面语言一致），不走 i18n（批次内新增文案不含可翻译词条）。

## 5. 验收口径（通过标准，非执行记录）

- 界面回归（本模块）：`node tests/e2e-tests/fixtures/mobile-overlays/run.mjs --dist .tmp/dist-mobile-overlays --baseline-dist .tmp/dist-86d6069 --label final --with-gates` → 全部 PASS（基线 FAIL 项翻绿、基线 PASS 项保持）。
- 两个前置模块保持全绿：`mobile-pages`（39 项）与 `mobile-shell`（60 项）以 `.tmp/dist-mobile-overlays` 重跑。
- 门禁：`tsc --noEmit` 0；改动文件 eslint/oxlint 0 错误；全量 jest 通过；`git diff --stat 86d6069 -- src/components/ui` 为空。
- 桌面/平板像素回归 ≤0.02%（六页 × 1440/1024/768px）。
- 三方一致：手册条目 ↔ 用例验证点 ↔ 实测结果逐条对得上。

## 6. 回退方案

按区域还原即可，互不依赖：悬停常显（各调用点类名）、弹窗收口（各 Modal/Sheet/抽屉调用点）、两栏页与侧栏（各页面文件的断点类）、安全区（single-chat-box 一行）、重型页提示（删 `desktop-hint.tsx` 与四处引用）、a11y（各 aria-label）。测试资产（执行器/用例/桩模板路由）可整体保留不影响产品。

## 7. 遗留（不在本轮）

- 真机验证（手册 §5）；登录页、PDF 全屏预览、Monaco 的专项适配。
- 门户与管理后台详情页内部的中小栅格问题、jsonjoy 表单编辑器内部控件、悬浮窗内部的悬停按钮。
- 模型中心窄屏下图标栏（w-16）与横滑 chips 的进一步合并。
- 多模型调试、解析结果、分块查看器的桩数据建设（当前以产物反查 + 单测覆盖）。
