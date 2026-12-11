# 九步交付报告 — 弹层与次级页面 · 移动端适配阶段二第二批（第 3～8 项）（module: mobile-overlays）

> 分支：`feat/mobile-pages`（批次一 `86d6069` 之上，未合并）· 报告：2026-12-11
> 上游：批次一报告 [REPORT-mobile-pages-2026-12-11.md](./REPORT-mobile-pages-2026-12-11.md)；范围 = 阶段一报告 §7 遗留建议第 3～8 项（第 8 项真机验证受限，见 §五）
> 手册 v1.0 · [Spec](../spec/mobile-overlays-spec.md) · [大纲](../outline/mobile-overlays.md) · 用例 [TC-MO-01…06](../cases/mobile-overlays/)

## 一、结论摘要

| # | 用户可见的问题 | 修法 | 证据 |
|---|---|---|---|
| 1 | 触屏上各页面的行内操作看不见（悬停才显隐，约 20 处；模板「使用」等主操作不可达） | 各调用点补 `pointer-coarse:` 常显兜底（含「⋯」与消息操作条两个共享组件）；aria-label 一批 | TC-MO-01-01/05 + 产物反查（pointer-coarse 相比基线增加 16 处）+ 单测 2 套 |
| 2 | 弹窗/面板在手机上超宽或过窄（`!w-[560~900px]` Modal 8 处、解析方法弹窗 195px、模板预览 Sheet 130px、悬浮窗出屏、PDF 抽屉 195px、四处页面定宽容器） | 定宽 Modal 统一 `min(原宽, calc(100vw-2rem))`；`50vw` 型用断点式 `max-w-[50vw] max-md:max-w-[calc(100vw-2rem)]`（评审整改：首稿的 `min(50vw,…)` 是全视口 no-op）；模板 Sheet 手机全宽、桌面恢复默认；定宽容器补 `max-md:w-full` | TC-MO-02-01…04 |
| 3 | 宽表格（模型中心 5 表、任务中心 7 列、数据源日志 1280px 表体） | 次要列 `hidden md:table-cell` 成对隐藏（th/td 逐对），容器横滑保留 | TC-MO-03-06 + 产物特征反查 |
| 4 | 两栏页挤压（解析结果、分块查看器、多模型调试、搜索页） | 手机上上下堆叠、各占满宽；搜索设置改全屏覆盖层 | TC-MO-03-05/07（解析结果/分块/多模型无桩数据，产物反查 + 单测口径） |
| 5 | 自带侧栏挤压（记忆页；模板页与管理后台复核后另有结论） | 记忆侧栏改横向条；模板页复核后确认其侧栏手机上本就隐藏（处置修订见 §八）；管理后台侧栏横排导航（登录墙内，代码评审口径） | TC-MO-03-03 + 评审记录 |
| 6 | 安装向导 390px 溢出（实测 20 个元素出屏） | 卡片 `max-md:w-full`、步骤条收窄 + 内部横滑、页边距收窄 | TC-MO-03-01 |
| 7 | 聊天输入框会被手势条压住 | 输入区容器 `pb-[max(1.25rem,env(safe-area-inset-bottom))]`（桌面 env()=0 等于原值） | TC-MO-04-03（产物 + 计算内边距双口径） |
| 8 | 重型页（知识图谱、分块查看器、智能体画布）无窄屏提示 | 新增 `DesktopHint` 组件挂三处页面顶部；桌面不渲染 | TC-MO-04-01/02 |
| 9 | 铃铛等图标按钮无可读名称 | 铃铛 + 「⋯」+ 消息操作条 + 文件行等约 15 组补 aria-label | 单测 2 套 + 评审核对 |

桌面/平板零变化由 18 项像素回归（六页 × 1440/1024/768px，全部 ≤0.02%，实测全 0%）与代码评审逐 hunk 比对保证；`src/components/ui/` 锁定目录零改动。

## 二、用例执行结果

| 用例组 | 项数 | 基线（`86d6069`） | 终轮（`final`，`--with-gates`） |
|---|---|---|---|
| TC-MO-01 触屏行内操作 | 5 项执行（02 受限改单测口径） | PASS 1 / FAIL 4 | PASS PASS 4 / FAIL 0（基线 PASS 1 / FAIL 3） |
| TC-MO-02 弹层与面板宽度 | 4 | PASS 0 / FAIL 4 | PASS PASS 4 / FAIL 0（基线全 FAIL） |
| TC-MO-03 两栏页与自带侧栏 | 6 项执行（02 受限） | PASS 1 / FAIL 5 | PASS PASS 6 / FAIL 0（基线 PASS 1 / FAIL 5） |
| TC-MO-04 重型页提示与安全区 | 3 | PASS 1 / FAIL 2 | PASS PASS 3 / FAIL 0（基线 PASS 1 / FAIL 2） |
| TC-MO-05 桌面/平板像素回归 | 18 | 18 项全 0%（同产物对比） | 18 项全 0% |
| TC-MO-06 静态门禁与产物反查 | 4（`--with-gates` 时 6） | PASS 2 / FAIL 1（02 反查失败属预期） | PASS PASS 4 / FAIL 0（含 jest 门禁 33 套 / 417 项与 tsc 0） |
| **合计** | **37** | **PASS 22 / FAIL 15** | **PASS 39 / FAIL 0** |

- 两个前置模块保持全绿：`mobile-pages`（标签 `p2b-pages`）**PASS 39 / FAIL 0**；`mobile-shell`（标签 `p2b-shell`）**PASS 60 / FAIL 0**（60 项，用例集合与阶段一终轮一致）。
- 单测：新增 5 套 10 项（desktop-hint 2、more-button 2、group-button 2、dataset-action-cell 3、bell-button 1）全过；全量 jest **154 套 / 1329 项**通过（批次一终态为 149/1319）。
- 门禁：`tsc --noEmit` 0；改动文件 eslint 0 错误（console 类警告既有）、oxlint 0；`git diff --stat 86d6069 -- src/components/ui` 为空。
- 构建：Dockerfile 口径构建通过；产物反查含 `pointer-coarse` 新增规则、`env(safe-area-inset-bottom)`、「建议在桌面端使用」。

## 三、修复过程中发现并修掉的问题

1. **评审抓到两处批量补丁事故（P1）**：给表格单元格加 `hidden md:table-cell` 时把 `cache-services` 与 `deployments` 两处模板字面量的 `$` 吃掉，桌面会渲染字面量 `#{service.clusterId}`。这两页不在像素回归页面清单里，界面回归拦不住，安全评审逐 hunk 比对拦住。已修复并 grep 清零；顺带发现 `ee/features/data/ml/evaluation/index.tsx` 有同款写法但属基线既有、本批未触碰（记入 §七 遗留）。
2. **评审抓到修复方案本身错了（P0）**：`50vw` 型的收口写成 `min(50vw, calc(100vw-2rem))`——数学上恒等于 50vw，缺陷原样保留而产物断言（字符串消失）假绿。已返工为断点式（桌面 50vw 保留、手机 `max-md:` 收口），断言改为双条件。
3. **评审抓到一处桌面回归（P1）**：模板预览 Sheet 首稿 `w-[min(600px,100vw)]` 无断点门，768～1799px 桌面从 480px 变 600px（所有像素截图都是关抽屉状态，门禁全盲）。已改 `max-md:w-full`。
4. **模板页路由真相**：`/dev/agents/templates` 实际渲染 `ee/features/data/templates.tsx`（卡片网格 + 预览抽屉，侧栏手机上本就隐藏）；`pages/agents/agent-templates.tsx` 与 `template-card.tsx` 的「使用模板」覆盖层是被重定向取代的旧页、不在路由上。两条用例与手册/大纲/Spec 已改到真实对象（D-15 处置修订）。
5. **执行器自身的口径问题**（四轮修正后定稿）：探针裁剪判定最初把 `overflow-hidden` 的裁切与页面级横滑都当「合法横滑」，向导的 19 个溢出元素被空过——修正为「只认明显比页面窄的 auto/scroll 容器 + 表格包裹层 + 阶段一页签条」；probe 双重 `JSON.parse`；`/canvas/templates` 桩路由键多了 `/api/bff` 前缀（桩会剥前缀）；`--only` 不跳过昂贵导航（改整组短路）；有 FAIL 或零结果时以非 0 退出；`assertProbes()` 启动语法防线沿用批次一。
6. **评估后放弃的改法**：详情 HoverCard 在触屏上补 `onOpenChange`（外部点击/Esc 关闭）——Radix 的悬停开合在触屏上会在点按后立刻把卡片关掉，与点按语义冲突；回落为「再点一次收起」，外部关闭记为已知限制。

## 四、交付物清单

**源码**（`git diff --stat 86d6069`，55 文件 +1327 行左右，含未跟踪新文件）

- 触屏常显：17 处调用点 + `more-button.tsx`、`message-item/group-button.tsx`；aria-label：铃铛、⋯、消息操作条、文件行、技能卡、模型设置、会话嵌入、白名单行、记忆行、模板（真实路由组件自带）
- 弹层收口：8 处 `!w-` Modal、`chunk-method-dialog`、`api-service/chat-api-key-modal`、`pdf-drawer`、`ee/features/data/templates.tsx` 预览 Sheet、`floating-chat-widget` 3 处、`search-home`/`search-setting`/`memory-setting`/`mcp` 定宽容器
- 表格列隐藏：模型中心 providers/routes/cache-services/deployments(主+实例)、任务中心列表、数据源日志（TanStack columnVisibility + `max-md:min-w-0`）
- 两栏堆叠：`dataflow-result`（含 Less 高度自适应）、分块查看器（含分隔线改横向）、多模型调试、搜索设置全屏覆盖层
- 侧栏：记忆（横条）、管理后台（导航横排）；向导（卡片收宽、步骤条内部横滑）
- 安全区：`single-chat-box` 输入区容器；重型页提示：新增 `src/components/desktop-hint.tsx`，挂知识图谱/分块查看器/画布编辑器
- 受控 HoverCard：`dataset-action-cell.tsx`（按 `pointer: coarse` 分流，桌面保持纯悬停）
- 单测：新增 5 套（见 §二）

**测试资产**：执行器 `fixtures/mobile-overlays/run.mjs`；桩新增 `/canvas/templates` 路由；用例 TC-MO-01…06、大纲（D-01…D-26）、Spec（F-01…F-23，含评审增补）；结果 `results/mobile-overlays/{baseline,final}/` 与前置模块 `results/mobile-pages/p2b-pages`、`results/mobile-shell/p2b-shell`；手册 v1.0。

## 五、受限注记（逐条）

1. **桩数据覆盖不到的页面不进界面回归**：模型中心表格、管理后台白名单行、记忆消息行、文件页（/files）行操作、应用卡、技能卡、聊天渠道、MCP、模型设置、数据源卡片的触屏常显与列隐藏，以「产物反查 + 共享组件/抽样单测」覆盖；行级验证依赖真实环境。
2. **`env(safe-area-inset-bottom)` 在无头 Chrome 恒为 0**：视觉效果无法截证；由代码位置、单测与产物反查保证，真机验证不在本轮。
3. **`/admin` 在管理员登录墙内**：布局页 e2e 进不去，管理后台侧栏改排（D-17）只有代码评审与产物口径；`/login` 登录态下不可见（阶段一同口径）。
4. **多模型调试、解析结果、分块查看器需要桩没有的会话/文档数据**：堆叠改排以产物反查与单测覆盖；分块查看器堆叠后的实际高度分配属真机/手动项。
5. **触屏是模拟的**：`(pointer: coarse)` 由 DevTools 打开；HoverCard 真机触摸行为、微信内核未验证。
6. **桌面像素回归只在同机、同视口、同桩数据下可比**；模板预览抽屉为开合态交互，像素门只覆盖关闭态（该处由代码评审逐 hunk 把关）。
7. **真机验证（第 8 项）不在本轮**：刘海/手势条的视觉、软键盘、微信内置浏览器。
8. **消息操作条（聊天页）**：桩会话无消息，由组件单测锁定类名。

## 六、需要你确认的取舍（9 条，按推荐意见实施）

1. **触屏常显仍按 `pointer-coarse`**，不按屏宽（与批次一取舍 3 同口径）。
2. **弹窗收口分两式**：定宽 Modal 用 `min(原宽, calc(100vw-2rem))`；`50vw` 型用断点式。桌面像素零变化；手机上贴近全宽、内部自有滚动。
3. **两栏页手机上一律上下堆叠**，不做页签切换（解析结果、分块查看器、多模型调试同构）。
4. **自带侧栏手机上变成内容区上方横向条**，不做抽屉；模板页复核后确认本就无侧栏（无需改）。
5. **搜索设置手机上是全屏覆盖层**（内容区内 absolute，与阶段一聊天设置面板同观感）。
6. **重型页提示常驻、不提供关闭**：是建议非阻断；记忆用户选择需另加存储，本批不做。
7. **宽表格只隐藏次要列 + 保留容器横滑**，不做卡片化；各表保留列见代码注释。
8. **aria-label 直接写中文、不走 i18n**（批次内新增文案不含词条）；会话嵌入按钮原用 `t()`，已统一为中文硬编码。
9. **详情 HoverCard 触屏上「再点一次收起」**，不做点外/Esc 关闭：Radix 悬停开合与点按语义冲突（点按后指针离开会立刻关卡片）；桌面悬停行为不变。

## 七、遗留建议（不阻塞）

下一批（阶段二收尾）：真机验证（第 8 项）；登录页、PDF 全屏预览、Monaco 的专项适配；管理后台详情页内部栅格、门户小栅格、jsonjoy 编辑器内部控件。

本轮新发现：

1. `ee/features/data/ml/evaluation/index.tsx:343` 的 `#{task.task_id}` 缺 `$`（基线既有，本批未触碰），桌面会渲染字面量。
2. 分块查看器堆叠后两栏的高度分配（内部 `flex-1 h-0` 套路）在真机/手动验证下可能需要再调。
3. 两个执行器里 `check()` 逐字重复 25 行（批次一遗留，本轮未动）；`--only` 已整组短路，组内单项过滤仍会跑组内前置导航。
4. 阶段一已提交的结果文件里含本机绝对路径（既有做法）；本批与批次一的执行器已改记相对路径。
5. `pages/agents/agent-templates.tsx` 与 `template-card.tsx` 不在路由上（死代码），其触屏补丁实际不生效——若确认废弃可一并清理。

## 八、代码评审与修复（同日）

两路互相独立的只读评审（安全 / 质量），全部发现已闭环：

**安全评审**：无安全问题。4 条硬约束逐条 PASS。发现 2 处 P1（模板字面量丢 `$`，见 §三.1）已修复；1 条 P3（HoverCard 外部关闭）经实现验证与触屏语义冲突，回落并记入取舍 9 与 §七。其余关注点（aria 无插值、`min()` 均为字面量、桩路由 localhost + 静态假数据、`guardCommit` 生效、XSS 面零新增、canvas-plugin 仅插两行）逐项核对无问题。

**质量评审**：1 项 P0、3 项 P1、3 项 P2、9 项 P3。已整改——P0 `min(50vw,…)` no-op（§三.2）；P1 模板 Sheet 桌面回归（§三.3）；P1 管理后台横排未完成（已补）；P1 PDF 抽屉同款 no-op（同 P0 修法）；P2 执行器零结果假绿、tasks 兜底恒真（已修）；P3 采纳：分块查看器分隔线、dataflow 预览高度、向导错误文案 break-words、spec 三处措辞对齐、aria 口径统一、dataset-action-cell 桌面分支单测。记入 §七：check() 重复、`--only` 组内粒度、类名级单测断言属静态锁、`--with-gates` jest 门禁的套件选择。评审同时逐对核对了 6 张表 21 对 th/td 隐藏配对、8 处 `!w-` 的桌面解析、安全区与 `p-5` 的层叠顺序（产物 CSS 偏移佐证）、`pointer-coarse` 三种变体的产物存在性——全部无问题。

评审整改后的源码变化已重新构建并全量验证：fix4 **PASS 36 / FAIL 1**（唯一失败为断言算术：两个弹窗类串相同、Tailwind 去重后共用一条规则，断言口径已修正为 ≥1），随后进入 §二 的终轮三套回归。

## 九、九步闭环声明

| 步骤 | 产物 |
|---|---|
| 1 调研 | 大纲 §0（全仓盘点 + 390px 浏览器实测） |
| 2 手册 | `docs/mobile-overlays-manual.md` v1.0（修复后按实际效果更正：模板页真相、弹窗贴边形态） |
| 3 手册↔代码检视 | 大纲 §1 差异清单 D-01…D-26 + 反向检视（D-15 处置修订） |
| 4 大纲/用例/夹具 | 大纲 §2 矩阵、用例 TC-MO-01…06、执行器 + 桩模板路由 |
| 5 基线 | PASS 22 / FAIL 15（四轮执行器修正后定稿） |
| 6 修复 | §三 的 6 类问题全部修掉；源码落点见 §四 |
| 7 审查+构建 | 两路独立评审 + 整改（§八）；eslint/oxlint/tsc/全量 jest/Dockerfile 口径构建全过 |
| 8 回归 | `final` 三套：本模块 37 项 + 前置 39 + 60 全过（数字见 §二）+ tsc + 锁定目录核对 |
| 9 终检+报告+归档 | 本报告；提交 `feat/mobile-pages` 推 Gitee origin（合并等用户发话）；项目记忆更新 |

范围控制：本次为阶段二第二批（第 3～8 项，第 8 项受限）。按约定汇报后等确认；合并 main/simon 等用户发话。
