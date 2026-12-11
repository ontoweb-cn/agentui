# UI 代码风格一致性审计与整改清单

- 审计日期：2026-12-11
- 评审日期：2026-12-11（对首轮分析做独立复核，修正 16 处，新增 9 类发现；T6 定下来之后又复核了一遍数字，修正 6 处，见 2.4）
- 审计分支：`simon`
- 源码基线：`7324541 docs(report): §10 任务中心移植评审整改记录`
- 审计范围：`src/`（1303 个 ts、tsx，另有 38 个 less、css）和 `packages/canvas-plugin/src/`（343 个 ts、tsx）。`bff/` 和 `tests/` 不在范围内。
- 审计性质：只读审计，未修改任何业务代码，未在浏览器里做视觉比对。
- 文档用途：整改跟踪。每项有编号、优先级、现状、做法和验收口径，改完一项把标题后的 `[ ]` 改成 `[x]`。
- 决策记录：见 5.1。2026-12-11 视觉口径五项（T6、T7、T8、T11、T12）和类名命名策略全部确认，连同 I1、U2 共七项已定；T3 和 T9 随 T6 解决。动工前还差两件：锁定目录 `src/components/ui/` 里 5 个文件的改动要你同意，非默认皮肤的主按钮跟不跟皮肤的品牌色要你定。

## 1. 结论

1. 不统一是成片的，不是随机漂移。git 首次入库记录显示代码来自四批（第 4 节），各批沿用各自的令牌口径、组件写法、注释语言和格式化状态。
2. 最重的问题首轮没发现，是评审确认的：2026-12-09 的 Tailwind v4 迁移（`c6fba58`）漏掉了 v3 配置里的 `borderWidth: { 0.5: '0.5px' }`，现在 `border-0.5` 系列 79 处不生成任何规则，涉及 `src/components/ui/button.tsx` 的基类和 outline、dashed、transparent 三个变体；裸 `rounded` 从 6px 变成 4px，涉及 21 处。迁移前的生产构建产物和迁移后的编译结果可以逐条对照（T1、T2）。
3. 另有 42 种类名从来没有生效过（T4、T5），例如 `bg-bg-secondary` 在 43 处用了但令牌不存在，登录页翻转卡片用的 `perspective-1000`、`transform-style-3d` 也不是有效的类名；`bg-background` 能生成规则，但在浅色模式下解析成非法颜色（T3）。
4. 没有任何环节拦这些问题：没有提交钩子，CI 只跑 type-check 和 jest，lint 和 Prettier 哪里都不跑，lint 范围只到 `src`，守卫脚本只拦新增（6.1 节）。
5. 口径类问题（颜色、字号、圆角、提示条、弹层）数量最大，需要先定口径再改（6.2、6.4 节）。
6. 2026-12-11 已定七项（见上）；同日在分支 `feat/style-tokens-shadcn-root` 完成 T2/T3/T6/T7/T8/T9/T12 的实施并通过回归，报告在 `tests/e2e-tests/reports/REPORT-style-tokens-2026-12-11.md`。门户页面要支持英文（I1），弹层统一用 shadcn `dialog`（U2），颜色以 shadcn 标准变量为根、设计令牌做别名（T6），新代码写 shadcn 标准名、存量的类名不批量改（命名策略），主按钮改成品牌色（T7），错误色用 TRAE 那组红的数值（T8），字号只留 Tailwind 六档（T11），圆角留四档加全圆（T12）。T3 和 T9 随 T6 解决。整改一项都还没开始。

## 2. 评审结论

### 2.1 对首轮分析的修正

首轮用正则统计。评审改用三种更可靠的方法复核：TypeScript 编译器的语法树（核对数字）、Tailwind v4 编译器（判断类名是否生效）、迁移前的构建产物和 v3 配置（判断是否迁移回归）。各项结论的方向和量级都成立，以下 16 处需要修正。

| # | 首轮说法 | 评审结论 | 修正后 |
| --- | --- | --- | --- |
| 1 | 裸 `rounded` 948 处，v4 下是 5px | 数字和取值都不对。grep 的 `\b` 会把 `rounded-md` 等一并算进去；5px 是跟着源码注释说的，编译结果是 4px | 21 处、16 个文件，实际 4px。回归成立，但范围小 |
| 2 | （未发现） | `border-0.5` 系列在 v4 下不生成规则，是迁移回归 | 79 处、49 个文件 |
| 3 | （未发现） | `bg-background` 在浅色模式下是非法颜色值 | 24 个文件、29 处 |
| 4 | `notification` 37 个文件 | 正则把 `@/utils/api` 的导入也算进去了 | 2 个文件，都是请求层 |
| 5 | 颜色口径：设计令牌 354、shadcn 语义 108、trae 12、调色板 42，混用 90 | 正则漏了单引号字符串和模板字符串片段 | 397、134、13、49，混用 117 |
| 6 | `any` 608 处、186 个文件 | 正则漏了 `Record<string, any>` 这类写法 | 765 处、208 个文件；画布插件另有 95 处、53 个文件 |
| 7 | 注释：纯中文 245、纯英文 317、混排 79 | 正则把字符串里的 `//` 当成了注释起点 | 251、302、65 |
| 8 | `useTranslate` 46 个文件 | 有 1 个文件只是提到它，没有导入 | 45 个文件 |
| 9 | 命名色 6 个文件 11 处 | 多数是误报，命中的是接口文档示例里的字符串 | 约 3 处 |
| 10 | `icon` 和 `accent` 两个 variant 没有调用 | `icon` 在布局组件里经变量传入，是在用的 | 只有 `accent` 无人使用 |
| 11 | 代码来自三批 | git 首次入库记录显示是四批 | 见第 4 节 |
| 12 | 硬编码中文 60 个组件、1576 处 | 数字略高 | 58 个、1456 处；未接 i18n 的 40 个不变 |
| 13 | `text-trae-*` 21 处、7 个文件 | 首轮只列了部分档位 | 53 处、13 个文件 |
| 14 | 导入：别名 3353、相对 1670、478 个文件混用 | 正则有少量漏计 | 3258、1587、474 |
| 15 | 没有提交钩子 | 成立，并补充：CI 也不跑 lint 和 Prettier | `Jenkinsfile:183-199` 的验证段只有 type-check 和 jest |
| 16 | 123 处用 `../` 穿进共享目录 | 正则只看了路径末段，把模块内部同名的目录（如 `ee/features/models/center/components`）也算进去了 | 3 处、2 个文件 |

### 2.2 评审新增的发现

首轮没有覆盖、评审补上的 9 类：

1. 两处 v4 迁移回归（T1、T2），以及 `bg-background` 浅色模式无效（T3）。
2. 无效类名的系统扫描：用编译器逐个验证全仓库 2013 个类名，人工分拣后 42 种不生成规则（T4、T5，全表见 7.3）。
3. 确认框：`window.confirm`、`window.prompt` 在 13 个文件里用了 21 处，风格化弹窗只有 1 个文件在用（U3）。
4. 提示信息：Tooltip 组件 33 个文件，原生 `title` 属性 30 个文件（U4）。
5. `ui` 目录里成对的同义组件：`pagination` 和 `tabs-underlined` 在业务代码里零引用（U9）。
6. 表单写法：react-hook-form 97 个文件，裸 `<form>` 57 个文件，antd 兼容类型还有 7 个文件在引用（U10、U11）。
7. 类型建模：`enum` 和 `as const` 按模块各用一种，彼此对立（C7）。
8. 两份约定文档对 query key 工厂的命名不一致：`CLAUDE.md` 要求 `LlmKeys`，项目技能的示例是 `todoKeys`（D1）。
9. 画布插件的 lint 现状：ESLint 3 个错误、35 条告警（G3）；`src/utils/store-util.ts` 零引用（F3）。

### 2.3 复核后维持不变的部分

Prettier 漂移 388 个文件、ESLint 107 条告警是工具原始输出。目录与文件命名、测试放置、queryKey 写法、请求层、弹层、图标、词条文件位置的结论，用直接检索复核后数字只有个位数出入。

### 2.4 T6 定下来之后的复核修正（2026-12-11）

用户确认 T6 的方向之后，为了写实施清单把相关数字用脚本重新数了一遍，发现 5.2 和 T6 里 6 处不对。下表是修正记录，正文里已经改过。

| 位置 | 原来写的 | 问题 | 改成 |
| --- | --- | --- | --- |
| 5.2、T6、7.7 | shadcn 官方主题有 34 个颜色变量 | 数错了。官方 Theming 页 `:root` 块里是 31 个颜色变量加 `--radius` | 31 个 |
| 5.2 | 3491 处设计令牌里 2467 处能对应到 shadcn 标准名 | 把别名表之外 8 个令牌的 78 处也算了进去，和下面 8 行别名表加不起来 | 别名表 8 个令牌合计 2389 处 |
| 5.2、T6 | `@theme inline` 里要改 33 行 | 漏了 4 行 `rgba(var(--x) / 0.05)` 的浅底写法 | 37 行 |
| 5.2、T6 | 直接读变量的文件 22 个（less、css 6 个，tsx、ts 16 个） | 只数了 `src`，也没区分写法；画布插件 3 个文件和 `src/global.less` 没算进去 | 按三元组取值的写法 38 处、14 个文件，逐处清单见 T6 |
| 5.2、7.7 | 皮肤必填的 27 个变量里有 7 个是 shadcn 标准名 | `--sidebar-background` 在官方主题里叫 `--sidebar` | 6 个同名 |
| 5.2、T3 | 把 `src/components/jsonjoy-builder/index.css` 当成在用的文件 | 全仓库没有任何地方引用它 | 记入 F3，可以直接删 |
| 5.2、T6 | 别名表 8 个令牌全部并入官方名 | 实施设计复核发现 `bg-input`/`bg-component` 与官方 `--input`/`--card` 值不同，并入会改变官方名用法的外观 | 别名落地 6 个、合计 2297 处，两个保留为扩展变量 |
| 5.2、T8 | `--destructive`/`--state-error`/`--trae-error*` 全指向一个值 | 截图比对发现暗色 destructive 按钮白字压 #F87171 只有 2.54（改前 4.28），填充和文字对红的需求相反 | 拆成填充/文字成对：填充 #DC2626 两模式同值，文字深色 #F87171；tgc/graphite 各按设计包与对比度定值 |

## 3. 口径与复核方法

- 「组件文件」指非测试、非 stories 的 tsx 文件：`src` 下 711 个，画布插件下 207 个。「文件」不带限定时同此口径。
- 「令牌」指 `tailwind.css` 里起过名字的颜色变量。给同一个角色（比如「正文文字色」）起名字的写法在仓库里有四套，下面四个叫法是本文起的，不是项目里的官方术语：

  | 叫法 | 是什么 | 定义位置 | 类名长什么样 |
  | --- | --- | --- | --- |
  | 设计令牌 | RAGFlow 上游带来的一套，按用途命名，跟随明暗和皮肤 | `tailwind.css:514-579`，源码注释里叫 design colors | `text-text-primary`、`bg-bg-base`、`border-border-default`、`text-state-error`、`bg-accent-primary` |
  | shadcn 语义色 | shadcn 组件库自带的一套，按角色命名 | `tailwind.css:416-445` | `text-foreground`、`bg-background`、`text-muted-foreground`、`text-destructive`、`bg-primary` |
  | trae 令牌 | TRAE Work 设计规范引入的一套 | `src/less/variable.less:7-132` | `text-trae-ink`、`bg-trae-card`、`text-trae-grey` |
  | 调色板 | Tailwind 自带的固定色值，不是变量，不跟随明暗和皮肤 | 无 | `text-red-500`、`bg-gray-900`、`text-white` |

  设计令牌的类名看起来重复（`bg-bg-base`、`text-text-primary`），是因为 Tailwind 会在变量名前面再加一层用途前缀：变量叫 `bg-base`，写成背景类就是 `bg-bg-base`。
- 标「约」的数字是正则统计，误差在 5% 以内；其余数字来自语法树统计或工具输出。
- 评审用的三个手段：`verify.mjs` 用 TypeScript 编译器的语法树重新统计；`deadclass.mjs` 把源码里的类名逐个交给项目的 Tailwind v4 编译，不生成规则的记为无效；`fixcheck.mjs` 在内存里给 `tailwind.css` 打补丁再编译，用来验证修复配方。这些是一次性脚本，放在 `/tmp/agentui-style-audit/`，需要固化成守卫时可以移进 `scripts/`。
- 对照用的迁移前产物是 `dist/assets/css/main-kOn2jrhF.css`（2026-12-08 构建，早于迁移提交）。
- 没做的事：没有在浏览器里比对视觉；没有逐个判断每处无效类名的原意。这两点留在对应条目的「验收」里。

## 4. 代码来源分层

| 批次 | 首次入库 | 主要模块 | 注释语言 | 主要特征 |
| --- | --- | --- | --- | --- |
| RAGFlow 上游 | `456d449`，2026-06-25 | `pages/dataset`、`pages/user-setting`、`components/ui`、`components/jsonjoy-builder`、`hooks` | 英文 | 设计令牌与 shadcn 语义色并存；`enum` 式 queryKey；`interface` Props |
| 画布插件迁入 | `e7a1bd4`，2026-07-20 | `packages/canvas-plugin` | 英文 | `memo` 包裹 207 个组件里的 73 个；`type` Props；几乎全用相对路径导入 |
| TRAE Work 规范重构 | `a30f968`，2026-07-30 | `components/trae-work`、`layouts` 部分 | 中文 | trae 令牌；同文件混用 `--trae-*` 和 `--accent-*` |
| 近期移植 | `036c9a2`、`dc446d3`（2026-12-05），`8e718d5`（2026-12-07） | `pages/portal`、`ee/features/models`、`ee/features/data` | 混合 | 硬编码中文；`as const`；字符串式 queryKey；Prettier 漂移最重 |

## 5. 整改总览

优先级口径：P0 是样式已经失效或外观已经回归，用户可见；P1 是用户能感知的不一致；P2 是只影响代码内部一致性。「需决策」表示要先由人定口径，不能直接批量改；标「已有推荐」的见 5.2，标「已决策」的见 5.1，标「随 T6 解决」的条目不单独动，并进 T6 的实施和验收。

| 编号 | 优先级 | 问题 | 规模 | 需决策 |
| --- | --- | --- | --- | --- |
| G1 | P0 | 没有提交钩子，lint-staged 是死配置 | 全仓库 | 否 |
| G2 | P1 | CI 不跑 lint 和 Prettier | `Jenkinsfile` | 否 |
| G3 | P1 | lint 和类型检查只覆盖 `src` | 画布插件 343 个文件 | 否 |
| G4 | P2 | ESLint 107 条告警、oxlint 9 条未清理 | 69 个文件 | 否 |
| G5 | P0 | 守卫只拦新增，覆盖面有洞，不查无效类名 | `scripts/` | 否 |
| G6 | P2 | 约定文档和源码注释与实际不符 | 3 个文件 | 否 |
| T1 | P0 | `border-0.5` 系列不生成规则（迁移回归） | 79 处、49 个文件 | 否 |
| T2 | P0 | 裸 `rounded` 从 6px 变成 4px（迁移回归） | 21 处、16 个文件 | 否 |
| T3 | P0 | `bg-background` 在浅色模式下无效 | 29 处、24 个文件 | 随 T6 解决 |
| T4 | P0 | 引用了不存在的令牌 | 约 80 处 | 是 |
| T5 | P1 | 工具类拼错或动画名未定义 | 24 处 | 是 |
| T6 | P1 | 四种颜色口径并存 | 117 个文件混用 | 已完成 |
| T7 | P1 | 「主色」有四个值 | 约 300 个文件（有重叠） | 已完成 |
| T8 | P1 | 「错误色」有三个值 | 约 135 个文件（有重叠） | 已完成 |
| T9 | P2 | 令牌值格式三种，品牌色靠手工双镜像 | `tailwind.css`、`src/skins/` | 随 T6 解决 |
| T10 | P2 | 8 个令牌只在暗色段定义 | 1 处使用 | 否 |
| T11 | P1 | 字号三套刻度，同名不同值 | 约 1900 处 | 已决策 |
| T12 | P2 | 圆角档位混用，相邻档只差 1px | 约 900 处 | 已完成 |
| T13 | P1 | Tailwind 默认调色板硬编码 | 49 个文件 | 否 |
| T14 | P1 | 裸色值存量 | 63 个文件 298 处 | 否 |
| S1 | P2 | Tailwind、CSS Modules、全局 less、内联样式混用 | 711 个组件 | 是 |
| S2 | P2 | 类名拼接三套工具 | 225 个文件 | 否 |
| S3 | P2 | CSS 类名 camelCase 与 kebab-case 并存 | less 文件 | 是 |
| S4 | P2 | 内联样式承担视觉属性 | 64 个文件 | 否 |
| S5 | P2 | 暗色模式两种做法 | 34 个文件 | 否 |
| S6 | P2 | 断点多个口径 | 全仓库 | 是 |
| S7 | P1 | 状态色映射各写一套 | 2 个文件 | 是 |
| U1 | P1 | 提示条三条链路，位置和时长不同 | 73 个文件 | 是 |
| U2 | P1 | 弹层两套 API | 105 个文件 | 已决策：`dialog` |
| U3 | P1 | 确认框用浏览器原生弹窗 | 13 个文件 21 处 | 否 |
| U4 | P2 | Tooltip 组件与原生 `title` 并存 | 63 个文件 | 是 |
| U5 | P2 | 加载态五种做法 | 约 100 个文件 | 是 |
| U6 | P2 | 分隔线三种做法 | 约 110 个文件 | 是 |
| U7 | P2 | 图标来源混用 | 27 个文件混用 | 否 |
| U8 | P2 | 原生 `<button>` 绕过 Button，死 variant | 67 个文件 107 处 | 否 |
| U9 | P2 | `ui` 内成对的同义组件 | 4 对 | 是 |
| U10 | P2 | 表单写法不一 | 154 个文件（有重叠） | 是 |
| U11 | P2 | antd 兼容类型残留 | 7 个文件 | 否 |
| C1 | P2 | 组件声明形态不一 | 711 个组件 | 是 |
| C2 | P2 | 默认导出与具名导出混用 | 63 个文件 | 是 |
| C3 | P2 | Props 用 `interface` 还是 `type` 不一 | 267 个文件 | 是 |
| C4 | P2 | React 导入方式不一 | 53 个文件 | 否 |
| C5 | P2 | `'use client'` 残留 | 64 个文件 | 否 |
| C6 | P2 | `any`、`@ts-ignore`、`eslint-disable` 存量 | 261 个文件 | 否 |
| C7 | P2 | `enum` 与 `as const` 按模块对立 | 207 处 | 是 |
| C8 | P2 | 巨型文件 | 30 个文件 | 否 |
| I1 | P1 | 硬编码中文，未接 i18n | 58 个文件 1456 处 | 已决策：支持英文 |
| I2 | P2 | `defaultValue` 写中文的第三种 i18n 写法 | 11 个文件 96 处 | 否 |
| I3 | P2 | `useTranslate` 与 `useTranslation` 并存 | 45 个文件 | 否 |
| I4 | P2 | 词条文件四处放 | 15 处目录 | 是 |
| I5 | P2 | 词条 key 命名混用 | `src/locales/en.ts` 54 个 key | 否 |
| D1 | P1 | queryKey 四种写法，约定本身不一致 | 76 个文件 267 处 | 是 |
| D2 | P2 | 请求层三份实现 | 63 个文件 | 否 |
| D3 | P2 | hook 直接引用请求层 | 6 个文件 | 否 |
| D4 | P2 | `registerServer` 与 `registerNextServer` 并存 | 各 7 个文件 | 否 |
| D5 | P2 | 日期处理不统一 | 约 38 个文件 | 否 |
| D6 | P2 | 文档写 Zustand，`src` 里零使用 | `CLAUDE.md` | 否 |
| N1 | P2 | 单复数目录并存 | 3 对 | 是 |
| N2 | P2 | hooks 和工具函数各有几处落点 | 5 处 | 是 |
| N3 | P2 | 文件名同义变体 | 约 110 个文件 | 是 |
| N4 | P2 | 测试文件三种放法，stories 两种扩展名 | 142 个文件 | 是 |
| N5 | P2 | 导入路径别名与相对路径混用 | 474 个文件 | 是 |
| F1 | P1 | Prettier 漂移 | 449 个文件 | 否 |
| F2 | P3 | 注释语言按模块分界 | 65 个文件混排 | 是 |
| F3 | P2 | 零引用文件 | 2 个文件 | 否 |

### 5.1 决策记录

| 编号 | 事项 | 结论 | 定于 | 状态 |
| --- | --- | --- | --- | --- |
| I1 | 门户页面是否支持英文 | 需要支持 | 2026-12-11 | 已决策 |
| U2 | 弹层统一用哪套 | shadcn `dialog` | 2026-12-11 | 已决策 |
| T6 | 四套颜色口径留哪套 | 以 shadcn 官方主题的 31 个颜色变量为根，设计令牌做别名，见 5.2 | 2026-12-11 | 已决策 |
| 命名策略 | 新代码写哪种类名 | 新代码写 shadcn 标准名；存量的设计令牌类名作为别名长期保留，不批量改 | 2026-12-11 | 已决策 |
| T3 | `bg-background` 浅色无效，修复后会出现显式白底 | 不单独改，随 T6 解决；29 处的底色放进 T6 的验收 | 2026-12-11 | 随 T6 解决 |
| T9 | 令牌值统一成哪种格式 | 随 T6 解决：根层存完整色值，品牌色只留 `--accent-primary` 一个来源 | 2026-12-11 | 随 T6 解决 |
| T7 | 主色用哪个值 | 主按钮改成品牌色（推荐的是保持黑白，用户没有采纳），文字色按皮肤配套，见 5.2 | 2026-12-11 | 已决策 |
| T8 | 错误色用哪个值 | TRAE 那组红的数值；实施时细化为填充/文字成对（`--destructive` 填充 #DC2626 两模式同值，`--state-error` 文字安全值深色 #F87171），见 5.2 | 2026-12-11 | 已决策 |
| T11 | 字号留几档 | Tailwind 六档，见 5.2 | 2026-12-11 | 已决策 |
| T12 | 圆角留几档 | 4、6、8、12px 加全圆，见 5.2 | 2026-12-11 | 已决策 |
| T6、T7 动工前 | 锁定目录 `src/components/ui/` 里有 5 个文件要改：`button.tsx`、`sidebar.tsx`、`date-picker.tsx`、`radio-group.tsx`、`radio.tsx` | | | 待你同意 |
| 非默认皮肤的主按钮 | 跟着各皮肤的品牌色走（T7 里写的做法），还是四个皮肤都用 #11C566 | | | 待决策 |
| U1 | 提示条的位置和时长 | | | 待决策 |
| 其余标「需决策」的条目 | 见总览表 | | | 待决策 |

### 5.2 视觉口径推荐（五项均已确认）

五项都是先给结论，再给依据。对比度的原始数据见 7.5，使用量见 7.6。2026-12-11 五项都已由用户确认：T6 的方向和命名策略按推荐；T7 的主按钮没有按推荐（推荐的是保持黑白），改成品牌色，其余按推荐；T8、T11、T12 按推荐。具体做法以第 6 节的条目为准。

**颜色口径留哪套（T6）：以 shadcn 标准变量为根，设计令牌变成别名。（2026-12-11 二次分析时修正了原先的方向，当天用户确认。）**

起因是用户问：「全换成 shadcn 语义色之后，新皮肤能不能直接贴别人的方案？」结论是这个好处是真的，但它取决于「变量以谁为根」，不取决于「组件里写哪个类名」。皮肤只覆盖 CSS 变量、不碰类名，所以推荐改成下面这样。

1. 现在做一个皮肤要手写 54 个变量，贴 shadcn 主题基本不生效。
   - 每个皮肤浅色、深色各 27 个变量（`scripts/check-skins.mjs` 的 `L1_REQUIRED` 23 个，加品牌镜像 4 个）。其中只有 6 个与 shadcn 官方主题同名（`--sidebar-background` 在官方主题里叫 `--sidebar`），其余 20 个是本项目自己的名字，明细见 7.7。
   - 三种取值格式并存：完整色值、rgb 三元组、hsl 三元组，靠 512 行的守卫脚本校验。shadcn v4 官方主题用的是 oklch 完整色值，贴进来格式对不上。
   - 主题里最核心的 5 个变量在皮肤里是死键。`--background`、`--foreground`、`--card`、`--secondary`、`--border` 被 `@theme inline` 映射到了别的变量，皮肤覆盖了也不生效，守卫脚本的 `DEAD_KEYS` 明确禁止覆盖。
2. 但把类名全换成 shadcn 名，也拿不到完整的收益。
   - 设计令牌的 3491 处里，能一一对应到 shadcn 标准名的是下面别名表里的 6 个，合计 2297 处：`text-secondary` 对 `muted-foreground` 1130 处，`text-primary` 对 `foreground` 456 处，`state-error` 对 `destructive` 331 处，`bg-card` 对 `muted` 249 处。
   - 其余约 1200 处是 shadcn 标准集里没有的角色：细边框 `border-button` 386 处，品牌色 `accent-primary` 和它的文字色 184 处，警告色 118 处，成功色 99 处。这些角色不管叫什么名字都要在标准集之外扩展，每个皮肤仍然要自己定。
   - 皮肤工作量的大头不在命名，在漏网的硬编码：调色板 49 个文件，裸色值 63 个文件，12 个 less 和 css 文件里写死的颜色（其中 `src/components/jsonjoy-builder/index.css` 一个文件 38 处；这个文件没有任何地方引用，可以直接删，见 F3）。这些换什么类名都不跟皮肤走。
   - 全换的代价：约 397 个文件；`src/components/ui` 是锁定目录；上游同步脚本 `scripts/sync-upstream-web.mjs` 设计上会用 rsync 把上游代码覆盖回 `src/` 的共享层，只排除 `ee/` 等 11 处，而上游代码用的是设计令牌名。需要说明的是，这个机制目前没有配置上游 remote，提交记录里也没有跑过，所以是潜在约束，不是现实约束。
3. 推荐的做法：
   - 根层用 shadcn 官方主题的 31 个颜色变量，按 v4 的约定存完整色值。新皮肤等于贴一份主题（浅色、深色各 31 个变量），再定几个项目扩展变量。
   - 设计令牌在 `tailwind.css` 里改成引用根层的别名。要动的是 `@theme inline` 里 37 行按三元组取值的映射：33 行 `rgb(var(--x))`、`hsl(var(--x))` 去掉函数包装，4 行 `rgba(var(--x) / 0.05)` 的浅底改成用 `color-mix()` 派生。组件里的 3491 处类名一行不用改，视觉上自动跟随新皮肤。这一点已用编译器验证：根层改成完整色值、`--text-primary` 改成 `var(--foreground)` 之后，`bg-text-primary`、`text-text-primary/50`、`bg-accent-primary-5` 都能正常生成规则。
   - 项目扩展变量控制在少数几个。现在不在官方集和别名表里、类名又在用的令牌有 45 个、1001 处：细边框 `border-button` 386 处，品牌色 `accent-primary` 121 处和它的文字色 63 处，警告色 118 处，成功色 99 处，禁用文字 `text-disabled` 61 处，这 6 个角色占 848 处；trae 颜色令牌 12 个共 51 处、Intellect 的 `--colors-*` 别名 5 个共 11 处，改成引用根层或品牌色，能算的用 `color-mix()` 算；其余 22 个零散令牌共 91 处，单个都不超过 11 处，实施时逐个定去留。能用 `color-mix()` 从品牌色或根层算出来的就派生，不手填。
   - 能对应上的设计令牌按下面的表做别名；表外的角色进扩展变量：

     | 设计令牌（保留为别名） | 指向 shadcn 标准变量 | 出现次数 |
     | --- | --- | --- |
     | `text-secondary` | `muted-foreground` | 1130 |
     | `text-primary` | `foreground` | 456 |
     | `state-error` | `destructive` | 331 |
     | `bg-card` | `muted` | 249 |
     | `bg-base` | `background` | 79 |
     | `border-default` | `border` | 52 |

     别名表两次收窄的原因：`bg-input`（80 处，透明底）和 `bg-component`（12 处，实底白）虽然名字能对上官方的 `--input`/`--card`，但取值不同——官方 `--input` 是浅灰、`border-input` 在 `ui/toggle.tsx` 等 6 处当可见边框用，官方 `--card` 走半透明纱（`--background-inverse-standard`）。并入会让这几十处官方名用法变外观，所以这两个保留为自有扩展变量，不并入。

   - trae 的颜色令牌退役，品牌镜像和 `DEAD_KEYS` 随之消失，`scripts/check-skins.mjs` 可以大幅简化。T3（`bg-background` 浅色无效）和 T9（三种取值格式）在这一步顺手解决。
   - 新代码写 shadcn 标准名；存量的设计令牌类名作为别名长期保留，不批量改（2026-12-11 已确认）。T6 的「类名混用」降级成纯代码风格问题，按模块慢慢改，不再阻塞换肤。
   - 需要一起改的还有直接按三元组读变量的地方：`rgb(var(--x))`、`hsl(var(--x))` 这类写法共 38 处、14 个文件，根层存完整色值之后它们会解析失败。逐处清单见 T6 的做法。
4. 这样做之后一个新皮肤的工作：贴一份 shadcn 主题，选一个品牌色，跑一遍守卫，再人工排查漏网的硬编码。

**主色用哪个值（T7）：主按钮用品牌色，文字用配套的文字色。（推荐的是保持黑白单色；2026-12-11 用户决定改成品牌色，其余按推荐。）**

- 主操作色用 `--primary`，取每个皮肤自己的品牌色。`Button` 的默认变体改成 `bg-primary text-primary-foreground`。
  - 推荐黑白时的依据：全站的主按钮用的是 `Button` 的默认变体 `bg-text-primary`，它作底、`bg-base` 作字，对比度 13.68 到 18.07。
  - 改成品牌色之后，文字色必须按皮肤定，一种颜色通吃不了八种组合：深色字 #0D0F0E 在六种里达标（5.06 到 10.71），ocean 浅色和 tgc 浅色要用白字（5.17、5.67）。逐皮肤的数值见 T7 的表。
  - 默认皮肤浅色下，绿按钮对白底的边界对比度只有 2.28，低于界面组件要求的 3。按钮里的深色字本身是 8.43。
  - 影响面：全仓库不带 `variant` 的 `<Button>` 有 193 处、125 个文件，改默认变体这一行就全部生效；写成 `text-primary` 的 18 处要换成文字安全的品牌色。做法见 T7。
- 品牌强调色和主操作色合并成一个来源：`--accent-primary` 改成 `var(--primary)` 的别名，继续只用在图标、描边、状态圆点、开关、选中态浅底。当文字用时用 `--accent-primary-text`，对比度 5.43 到 12.90，全部达标。
- 按这个做法，graphite 和 ocean 皮肤的主按钮是橙色和蓝色，因为它们各自的品牌色不是绿。
- 蓝色的 `--button-blue-text`、紫色的 `--colors-text-core-standard` 和 `--colors-outline-sentiment-primary` 无人引用，直接删。「主色有四个值」最后只剩 `--primary` 一个来源。

**错误色用哪个值（T8）：数值用 TRAE 那组红，名字保留 `state-error`。**

- 三个候选当文字用都不达标。`--state-error` 的 #D8494B 在八种皮肤和明暗组合里是 3.87 到 4.61，只有 ocean 暗色过 4.5。`--destructive` 在默认皮肤暗色下只有 1.83，graphite 暗色下 2.79，基本看不见。
- TRAE 的错误色是唯一接近达标的：浅色 #DC2626 是 4.43 到 4.83（只有 graphite 浅色差一点），深色 #F87171 是 6.21 到 7.03。它自带暗色变体，`src/less/variable.less:17-19` 的注释写明了是按对比度调出来的。
- 决策（2026-12-11 用户确认按推荐，实施时按填充/文字成对细化）：`--destructive` 定为**填充**色，#DC2626 两种模式同值（白字压底 4.83 达标）；`--state-error` 定为**文字安全**值，浅色同填充，深色 #F87171（深色底上 6.21 到 7.03）。名字保留 `state-error`，因为它有 97 个文件在用（都是文字用法），`destructive` 只有 22 个。`--trae-error` 指向填充、`--trae-error-text` 指向文字值。
  - 成对的原因：实施截图比对发现最初的「三者都指向一个值」在暗色下有回归——destructive 按钮是白字压底，压 #F87171 只有 2.54，比改前的 #D8494B（4.28）还差。填充需要深红保白字，文字需要亮红保深底，一个值满足不了两个方向，所以拆开。
- 错误按钮的底色用填充值：白字压 #DC2626 是 4.83（浅、深两种模式相同），压 #EF4444 只有 3.76。
- tgc 皮肤用学校设计包：填充 `--destructive` #BC4F3D 两种模式（白字压底 4.61）；文字 `--state-error` 浅色同填充，深色用设计包为文字调亮的 #C77768。graphite 浅色填充加深为 #CC2424（#DC2626 在 graphite 底上只有 4.43）。
- 成功色和警告色当文字用同样不达标：`--state-success` 浅色 3.03 到 3.30，`--state-warning` 浅色 1.74 到 1.90。建议这次一并按「填充色加文字色」成对定义，做法和 `accent-primary`、`accent-primary-text` 一样。

**字号留几档（T11）：只留 Tailwind 六档。**

- 使用量（`src` 加画布插件）：`text-sm`（14px）948 处、`text-xs`（12px）704 处，占九成；`text-base`（16px）99 处、`text-lg`（18px）40 处、`text-2xl`（24px）38 处、`text-xl`（20px）25 处；`text-3xl`、`text-4xl` 合计 5 处，`text-5xl` 零使用。
- 决策（2026-12-11 用户确认）：界面文字只用 12、14、16 三档，标题用 18、20、24 三档。`3xl`、`4xl` 只留给登录页和空状态这类展示场景，`5xl` 删。
- 归并规则：10px 和 11px 的 33 处归到 `text-xs`；13px、13.5px、14.5px、15px 归到 `text-sm`；trae 刻度的 21 处按同一规则归并；less 里写死的 12 处一并处理。
- 10px 集中在徽章和元信息上，归到 12px 后行高会涨 1 到 2px，改的时候看一眼密集表格。确实放不下的话，新增一个正式的 11px 档，不要再写任意值。

**圆角留几档（T12）：四档加全圆，4、6、8、12px。**

- 使用量（`src` 加画布插件）：`rounded-md`（6px）421 处、`rounded-lg`（7px）237 处、`rounded-full` 122 处、`rounded-sm`（5px）73 处、裸 `rounded` 和 `rounded-xs`（4px）24 处、`rounded-xl`（8px）15 处、`rounded-2xl`（10px）14 处、`rounded-3xl`（12px）3 处、`rounded-4xl` 零使用，trae 圆角 8 处。
- 决策（2026-12-11 用户确认）：`sm` 4、`md` 6、`lg` 8、`xl` 12，外加 `rounded-full`。这是 shadcn 的默认四档，其中的 6、8、12 和 TRAE Work 的档位一致；TRAE 独有的 3px 和 10px 没有使用量支撑。
- 改法以改令牌值为主：`--radius-sm` 从 5 改 4，`--radius-lg` 从 7 改 8，`--radius-xl` 从 8 改 12，删掉 `xs`、`2xs`、`3xs`、`2xl`、`3xl`、`4xl` 和 trae 圆角令牌。这样 421 处 `rounded-md` 和 237 处 `rounded-lg` 的写法都不用动，只是 `rounded-lg` 大 1px。
- 需要改写法的：24 处裸 `rounded` 和 `rounded-xs`（T2 已经要改），15 处 `rounded-xl` 并入 `rounded-lg`，17 处 `rounded-2xl` 和 `rounded-3xl` 并入 `rounded-xl`，8 处 trae 圆角。
- 四档的值写成跟随 `--radius` 的 `calc()`，以后整体调圆角只改一个变量。

**还需要你确认的**

1. 锁定目录 `src/components/ui/` 里有 5 个文件要改，动工前需要你点头：`button.tsx`（默认变体换成品牌色、删 accent 变体、link 变体的文字色）、`sidebar.tsx:530`（两处 `hsl(var(--sidebar-*))`）、`date-picker.tsx:300`、`radio-group.tsx:34`、`radio.tsx:86`（把 `text-primary` 换成文字安全的品牌色）。
2. 非默认皮肤的主按钮跟着各皮肤的品牌色走（graphite 橙、ocean 蓝、tgc 深绿），还是四个皮肤都用 #11C566。T7 里写的做法是前一种。
3. U1（提示条的位置和时长）没有给推荐，仍待定。

## 6. 整改清单

### 6.1 门禁与工具链

#### G1 没有提交钩子，lint-staged 是死配置 `[ ]` P0

- 现状：`package.json` 配了 lint-staged（对暂存的 ts、tsx 跑 Prettier 和 ESLint），但 `.husky/` 下没有任何用户钩子脚本，git 也没跟踪该目录下的文件，`core.hooksPath` 指向的 `.husky/_` 里只有 husky 自带的壳。这份配置没有任何东西调用它。
- 影响：提交时不格式化、不跑 ESLint，是 F1 里 449 个文件漂移的直接原因。
- 做法：先做 F1 的整体格式化提交，再执行 `npx husky .husky/pre-commit "npx lint-staged"`。顺序不能反，否则每个提交都会混进无关的格式化改动。
- 验收：`git ls-files .husky` 能看到 `pre-commit`；暂存一个未格式化的文件再提交，文件会被自动改写。

#### G2 CI 不跑 lint 和 Prettier `[ ]` P1

- 现状：`Jenkinsfile:183-199` 的「验证」段只有 `npm run type-check` 和 `npm test`；`.github/workflows/bff.yml` 只管 BFF。lint 和 Prettier 在提交和 CI 两个环节都不跑。
- 做法：在「宿主」验证段加 `npm run lint`。F1 完成后可以再加 `prettier --check`。
- 验收：Jenkinsfile 该段包含 lint；流水线因未通过的 lint 而变红一次（可用临时改动验证后还原）。

#### G3 lint 和类型检查只覆盖 `src` `[ ]` P1

- 现状：`package.json` 的 lint 脚本是 `eslint src` 和 `oxlint src`；`tsconfig.json` 的 `include` 只有 `src`。画布插件有自己的 tsconfig 和 type-check 脚本，但根脚本不调用它。
- 画布插件现状：ESLint 3 个错误（`no-unused-vars`、`no-irregular-whitespace`、`no-prototype-builtins` 各 1）、35 条告警（23 个文件）；oxlint 21 条告警。
- 做法：先清这 3 个错误，再把 lint 脚本和根 type-check 扩到 `packages/canvas-plugin/src`。
- 验收：`npm run lint` 的输出覆盖画布插件路径；CI 的 type-check 覆盖到它。

#### G4 ESLint 107 条告警、oxlint 9 条未清理 `[ ]` P2

- 现状：`no-console` 60 条（44 个文件）、`react-hooks/exhaustive-deps` 22 条（21 个文件）、`@typescript-eslint/no-use-before-define` 25 条（10 个文件，其中 `src/components/ui/tree-view.tsx` 一个文件 13 条）。ESLint 零错误，所以流水线不会拦。
- 做法：`no-console` 逐个删除或改成 `console.warn`；`exhaustive-deps` 逐个判断，其中可能有真实的闭包过期问题，不能一律加禁用注释；`tree-view.tsx` 调整声明顺序。
- 验收：`npx eslint src --ext .ts,.tsx` 无输出；`npx oxlint src` 无输出。

#### G5 守卫只拦新增，覆盖面有洞，不查无效类名 `[ ]` P0

- 现状：`scripts/check-color-tokens.mjs` 是棘轮，只拦新增。它只扫 `src` 下的 ts、tsx；正则只认 6 位和 8 位 hex 以及 `rgb()`、`hsl()`，不拦命名色和 3 位 hex；不扫 less、css 和 `packages/`。全仓库没有任何工具检查「类名是否生成规则」，所以 T1 到 T5 这类问题无法被发现。
- 做法：把评审用的类名编译校验固化成 `scripts/check-tailwind-classes.mjs` 并接进 type-check；颜色守卫扩到 `packages/` 和 less、css；基线每清一批就执行一次 `--prune`。
- 验收：在修复 T1 之前跑新守卫会失败；修复后通过。

#### G6 约定文档和源码注释与实际不符 `[ ]` P2

- `CLAUDE.md:8` 写 React 18（`package.json` 实际是 `^19.3.1`），`:11` 写 Tailwind 3（实际 `^4.3.5`），`:12` 写状态管理用 Zustand（`src` 里零使用，见 D6）。
- `tailwind.css:13-14` 和 `:216-217` 说裸 `rounded` 是 5px 且「已全部改为显式 rounded-md」，实际是 4px，还有 21 处没改。
- `src/skins/ocean.css:14` 的注释还指向已删除的 `tailwind.config.js`。
- 做法：改文档；T2 做完后把 `tailwind.css` 的注释改对。
- 验收：文档里的版本号与 `package.json` 一致；注释描述与编译结果一致。

### 6.2 视觉令牌与无效样式

#### T1 `border-0.5` 系列不生成规则（迁移回归） `[ ]` P0

- 现状：79 处、49 个文件。`pages/admin` 18 处、`components/ui` 14 处、`layouts/components` 7 处、`pages/portal` 6 处、`pages/user-setting` 5 处，画布插件 1 处。`src/components/ui/button.tsx:12` 的基类在用，`:47` 的 outline 变体和 `:61` 的 transparent 变体各自又写了一遍，`:53` 的 dashed 变体靠基类才有边框；`src/components/ui/dialog.tsx` 用的是 `border-b-0.5`。
- 证据：迁移前的 v3 配置有 `extend.borderWidth: { 0.5: '0.5px' }`；迁移前的产物里有 `.border-0\.5{border-width:.5px}`；现在用项目自带的 Tailwind v4 编译，这个类名不生成规则。
- 影响：这些位置的实际边框宽度是 0（v4 的 preflight 默认 `border: 0 solid`），按钮的 outline、dashed、transparent 变体因此没有可见边框。
- 做法（已用编译器验证）：在 `tailwind.css` 的 `@theme inline` 里加 `--border-width-0\.5: 0.5px;`，可以恢复 `border-0.5`、四个单边变体和 `hover:border-0.5`。`divide-x-0.5`（3 处）用这个办法仍不生成规则，需要改成显式边框或任意值写法。
- 验收：编译产物里 `.border-0\.5` 的宽度是 `0.5px`；浅色和暗色模式下，按钮 outline 变体在浏览器里有细边框。

#### T2 裸 `rounded` 从 6px 变成 4px（迁移回归） `[x]` P0 已完成（并入 T12 实施）

- 现状：21 处、16 个文件：`src/components/next-message-item/clarify-card.tsx`（3 处）、`src/components/ui/button.tsx`（3 处）、`src/ee/features/data/annotations/qa-annotate.tsx`（2 处），其余 13 个文件各 1 处。
- 证据：v3 配置里 `DEFAULT: '0.375rem'`（6px），迁移前的产物是 `.rounded{border-radius:.375rem}`；现在编译出来是 `0.25rem`（4px），与 `rounded-xs` 同值。
- 影响：这些位置的圆角比迁移前小 2px。`button.tsx:104` 和 `:110` 的尺寸档位用裸 `rounded`，覆盖了 `:11` 基类里的 `rounded-md`。
- 做法：把 21 处改成 `rounded-md`，这也是迁移注释的原意。不建议用 `@theme { --radius: … }` 去补：`tailwind.css:445` 已经有一个运行时的 `--radius: 0.5rem`，两层会互相干扰。
- 验收：全仓库没有作为完整类名的 `rounded`；按钮各尺寸档位的圆角是 6px。

#### T3 `bg-background` 在浅色模式下无效 `[x]` P0 已随 T6 解决

- 现状：`tailwind.css:41` 把 `--color-background` 映射成 `var(--background)`，而 `:416` 的 `--background` 值是裸的 hsl 三元组 `0 0% 100%`。编译结果是 `.bg-background { background-color: var(--background) }`，代入后 `background-color: 0 0% 100%` 不是合法颜色，按 CSS 规范该属性回到初始值，也就是透明。暗色段（`:583`）的值是 `rgba(11, 10, 18, 1)`，所以暗色下有效。
- 位置：24 个文件、29 处。`src/components/ui/sidebar.tsx`（3 处）、`src/components/ui/avatar.tsx`、`src/components/ui/transfer-list.tsx`、`src/components/avatar-upload.tsx`（各 2 处）等。`src/components/jsonjoy-builder/index.css:192` 也定义了 `--background`，但这个文件没有任何地方引用，见 F3。
- 来源：v3 配置同样写的是 `var(--background)`，不是迁移造成的。
- 影响：这些元素没有显式背景，靠透出底色「碰巧」正常。
- 做法：不单独改。T6 定了根层存完整色值（2026-12-11），`--background` 自然变成合法颜色，这一条随之解决。原先想的改法是把它统一成 hsl 三元组，不再需要。
- 仍要做的：改完后这些位置会出现显式白底，放进 T6 的验收，在浅色模式下看 sidebar、avatar、transfer-list 的背景。本条的「无效」是按 CSS 规范推断的。
- 验收：随 T6 验收。浅色模式下 `bg-background` 的元素计算后的背景色等于 `--background`。

#### T4 引用了不存在的令牌，样式静默失效 `[ ]` P0 需决策

- 现状：下面这些类名对应的令牌在 `tailwind.css` 里没有定义，迁移前的产物里也没有对应规则。也就是说这些代码写的时候令牌就不存在，不是迁移造成的。

| 类名 | 处数 | 示例位置 |
| --- | --- | --- |
| `bg-bg-secondary`、`hover:bg-bg-secondary`、`file:bg-bg-secondary` | 43 | `src/ee/features/aihub/components/agent-chat.tsx` |
| `text-text-tertiary` | 13 | `src/ee/pages/sso-settings/index.tsx` |
| `border-border-normal`、`divide-border-normal` | 8 | `src/components/document-preview/csv-preview.tsx` |
| `bg-background-paper` | 7 | `src/components/document-preview/csv-preview.tsx` |
| `border-border-card` | 2 | `src/components/ui/input-select.tsx` |
| `bg-bg-muted` | 2 | `src/ee/pages/harness-backends.tsx` |
| `text-text-base` | 2 | `src/pages/user-setting/chat-channel/component/delete-channel-modal.tsx` |
| `bg-bg-primary` | 1 | `src/components/ui/badge.tsx` |
| `border-border-subtle` | 1 | `src/pages/dataset/versions/index.tsx` |
| `border-border-secondary`、`bg-bg-elevated` | 各 1 | `src/pages/skills/components/markdown-viewer.tsx` |
| `hover:border-border-hover` | 1 | `src/ee/pages/wizard/index.tsx` |
| `text-color-white` | 1 | `src/pages/memory/memory-setting/index.tsx` |
| `bg-state--success`（多了一个连字符） | 1 | `packages/canvas-plugin/src/editor/log-sheet/tool-timeline-item.tsx` |

- 表外的同类问题：`src/pages/dataflow-result/components/time-line/index.tsx:83` 写的是 `rgb(var(--))`，变量名是空的，时间轴的连线颜色现在就不生效。T6 改这一行时一并修掉。
- 影响：该出现的次级背景、三级文字色、边框都没有出现。
- 做法：逐类确定原意，映射到现有令牌，或者确认要新增令牌。次级背景可能在 `bg-bg-component`、`bg-bg-card`、`bg-bg-list` 里选，三级文字色可能在 `text-text-secondary`、`text-text-disabled` 里选。`bg-bg-secondary` 一个就占 43 处，先定它。
- 验收：G5 的类名校验通过；`aihub` 聊天组件的次级背景在浏览器里确认。

#### T5 工具类拼错或动画名未定义 `[ ]` P1 需决策

- 拼错或不存在的类名，17 处：`whitespace-wrap` 5 处（`src/components/data-pipeline-select/index.tsx:88`、`:133` 等 5 个文件）；`mask-path` 2 处（`src/pages/login-next/bg.tsx:93`、`:103`）；其余各 1 处：`animate`（`src/components/ui/button.tsx:172`）、`hypens-auto`（`src/pages/agents/template-card.tsx:45`）、`padding-0`（`src/pages/next-search/document-preview-modal/index.tsx:59`）、`transition-color`（`src/pages/admin/roles.tsx`）、`text-truncate`（`src/pages/dataset/components/metedata/manage-modal.tsx`）、`perspective-1000` 和 `transform-style-3d`（`src/pages/login-next/card.tsx:68`、`:70`）、`origin-top-center`（`src/components/ui/navigation-menu.tsx`）、`xs:grid-cols-2`（`src/components/jsonjoy-builder/components/schema-editor/schema-type-selector.tsx`，没有 `xs` 断点）、`prose-sm`（`src/components/floating-chat-widget-markdown.tsx:299`，没有装 typography 插件）。
- 动画名未定义，7 处：`animate-glow`、`animate-highlight`（`src/pages/login-next/bg.tsx`）、`animate-fade-in-up`（`src/pages/next-search/index.tsx`）、`animate-slide*AndFade` 4 处（`src/components/ui/input-select.tsx`）。
- 影响：登录页的翻转卡片没有透视效果，背景光晕和入场动画不会播放。
- 做法：拼错的按原意改成正确的类名（`hyphens-auto`、`p-0`、`transition-colors`、`truncate`、`break-words` 或 `whitespace-normal`）。动画要么补 `@keyframes` 和 `--animate-*` 令牌，要么删掉类名，需要先确认这些位置原本是否该有动效。
- 验收：G5 的类名校验通过；登录页背景、检索页入场在浏览器里确认。

#### T6 四种颜色口径并存，按模块各用一套 `[x]` P1 已完成（2026-12-11 实施）

- 现状：711 个组件文件里，设计令牌（`bg-bg-*`、`text-text-*`、`text-state-*`）397 个，shadcn 语义色（`bg-background`、`text-muted-foreground`、`text-destructive`）134 个，trae 令牌（`*-trae-*`）13 个，Tailwind 默认调色板 49 个。117 个文件在同一文件里混用两种以上，29 个混用三种以上。
- 按出现次数看差距更大：设计令牌 3491 处，shadcn 语义色 774 处，trae 颜色类约 60 处（7.6）。`src/ee/features/models` 60 个组件没有一个用 shadcn 语义色。
- `src/components/ui` 内部分两种情况。`calendar`、`toggle`、`toast`、`navigation-menu`、`transfer-list`、`tabs-underlined`、`sonner` 是原样引入的 shadcn 组件，只用 shadcn 语义色。`button`、`multi-select`、`select`、`input-select`、`dialog`、`table` 等被改过的文件两套混用，`button.tsx` 里 shadcn 语义色 34 处、设计令牌 65 处。
- 同文件混用的例子：`src/components/data-pipeline-select/index.tsx:88` 用 `text-text-primary`，`:104` 用 `text-muted-foreground`；`src/components/document-download-button/index.tsx:47` 与 `:58` 同样。
- 决策（2026-12-11，用户确认）：以 shadcn 官方主题的 31 个颜色变量为根层，设计令牌在 `tailwind.css` 里改成引用根层的别名，组件里的类名不动；trae 的颜色令牌退役；36 个无人引用的颜色令牌删掉。同时定了命名策略：新代码写 shadcn 标准名，存量的设计令牌类名作为别名长期保留，不批量改。T3、T9 随本条解决。
- 做法（2026-12-11 决策后按脚本盘点，类名使用量的口径同 7.6）：

  1. 根层，`tailwind.css` 的 `@layer base`（浅色 `:323-436`，深色 `:438-514`；实施后行号，改动前是 415-580/582-719）：按官方主题的 31 个颜色变量加 `--radius` 重写，值存完整色值。现在有对应令牌的是 26 个，缺 `--chart-1` 到 `--chart-5`，`tailwind.css:552-568` 的 `--chart-*` 现在是从设计令牌派生的；`--sidebar-background`（`:484`）改成官方名 `--sidebar`。
  2. `@theme inline`（`tailwind.css:32-299`）：122 个颜色令牌里有 37 行是函数包变量的写法，去掉 `rgb()`、`hsl()` 包装。4 个浅底令牌（`accent-primary-5`、`state-success-5`、`state-warning-5`、`state-error-5`）改成 `color-mix(in oklab, … 5%, transparent)`，已用编译器验证。别名表里的 6 个令牌改成引用根层；`bg-input` 和 `bg-component` 与官方 `--input`/`--card` 值不同（见 5.2 表下注），保留自有运行时变量。建议让 `--text-primary` 这些运行时的名字留着，值指向根层，这样直接写 `var(--bg-base)`、`var(--bg-card)` 的地方不用动。
  3. 扩展变量：标准集里没有的角色继续由项目自己定义，共 45 个令牌、1001 处，构成见 5.2。trae 颜色令牌和 `--colors-*` 别名改成引用根层或品牌色，能算的用 `color-mix()` 算，`--trae-green` 系列不再手工双镜像。
  4. 皮肤：`src/skins/graphite.css`、`ocean.css`、`tgc.css` 改成覆盖官方变量加扩展变量，值存完整色值。`scripts/check-skins.mjs` 的 `L1_REQUIRED`、`BRAND_MIRROR`、`DEAD_KEYS` 和三种格式的校验（`:94-110`）随之改写；`tests/e2e-tests/fixtures/tgc-skin/contrast-check.mjs:43` 的 `parseColor` 只认十六进制、`rgb(r, g, b)` 和三元组，要补新的写法。
  5. 直接按三元组读变量的 38 处、14 个文件。根层存完整色值之后 `rgb(var(--x))` 会解析失败，这些必须跟着改：

     | 范围 | 文件数 | 处数 | 位置 |
     | --- | --- | --- | --- |
     | `src` 的 tsx、ts | 7 | 22 | `src/components/trae-work/constants.ts`（7 处）、`src/pages/admin/task-executor-detail.tsx`（5 处）、`src/pages/dataset/dataset/constant.ts`（4 处）、`src/pages/dataflow-result/components/time-line/index.tsx`（2 处）、`src/components/ui/sidebar.tsx:530`（2 处）、`src/components/originui/timeline.tsx:255`、`src/pages/dataset/dataset/parsing-status-cell.tsx:31` |
     | 画布插件 | 3 | 5 | `packages/canvas-plugin/src/editor/canvas/edge/index.tsx`（`:47`、`:58`、`:76`）、`packages/canvas-plugin/src/editor/canvas/index.tsx:293`、`packages/canvas-plugin/src/editor/canvas/background.tsx:7` |
     | less | 4 | 11 | `src/components/json-edit/css/index.less`（6 处）、`src/components/json-edit/css/cloud9_night.less`（2 处）、`src/global.less`（`:67`、`:71`）、`src/components/next-markdown-content/index.module.less:128` |

  6. 另外三处要一起看：
     - `src/utils/common-util.ts:168` 的 `parseColorToRGB` 只认十六进制和三元组两种写法，根层改成完整色值后要重写。调用方是 `src/components/spotlight.tsx:31` 和 `src/components/originui/timeline.tsx:272`。
     - `src/components/ui/sidebar.tsx:530` 在锁定目录里，改它需要你明确同意（5.1）。不改的话，按 CSS 规范推断，这一行的描边阴影会消失。
     - `src/pages/dataflow-result/components/time-line/index.tsx:83` 写的是 `rgb(var(--))`，变量名是空的，现在就不生效，属于 T4 那类问题。改这一行时顺手修掉。

- 验收：皮肤文件里只剩 shadcn 标准变量和少数扩展变量；贴一份 shadcn 官方主题后页面整体跟随；`text-text-secondary` 这类别名类名在新皮肤下取值正确；四种皮肤、明暗两种模式与改动前逐张截图比对，除了 T3 那 29 处出现显式底色之外没有差异，T3 的差异逐处看过。类名混用降级为代码风格问题，按模块慢慢改。

#### T7 「主色」有四个值 `[x]` P1 已完成（2026-12-11 实施）

- `--primary` 是近黑色（`tailwind.css:431`），`bg-primary` 在 18 个文件里当强调色用。
- `--accent-primary` 是绿色（`tailwind.css:539`），`bg-accent-primary` 在 33 个文件里用，`text-accent-primary` 在 48 个文件里用。
- `--button-blue-text` 是蓝色（`tailwind.css:455`），`--colors-text-core-standard` 和 `--colors-outline-sentiment-primary` 是紫色（`:461`、`:457`）。这三个令牌无人引用。
- 三个皮肤都单独覆盖了 `--primary`（`src/skins/graphite.css:36`、`src/skins/ocean.css:47`、`src/skins/tgc.css:44`），tgc 皮肤把它改成了品牌绿。
- `src/components/ui/button.tsx` 内部就四种口径：`:21` 用 `bg-text-primary`，`:35` 用 `bg-accent-primary`，`:58` 用 `text-foreground`，`:92` 用 `text-primary`。
- 决策（2026-12-11，用户确认）：主按钮改成品牌色，其余按推荐。原先推荐的是保持黑白单色，用户没有采纳。主操作色和品牌强调色合并成一个来源，蓝、紫三个无人引用的令牌删掉。
- 做法（2026-12-11 决策后按语法树和对比度脚本盘点）：

  1. 根层：`--primary` 在每个皮肤里取自己的品牌色，`--accent-primary` 改成 `var(--primary)` 的别名。默认皮肤是 #11C566；graphite 是橙 #C86A08、#F59E0B；ocean 是蓝 #2563EB、#60A5FA；tgc 是绿 #00773D、#3CDB8A（tgc 现在的 `--primary` 已经就是这个值）。按这个做法，graphite 和 ocean 皮肤的主按钮是橙色和蓝色，不是绿色。
  2. 按钮文字色 `--primary-foreground` 每个皮肤、每种模式各定一个，一种颜色通吃不了八种组合：

     | 皮肤 | 模式 | 品牌色 | 白字 | 深色字 #0D0F0E | 采用 |
     | --- | --- | --- | --- | --- | --- |
     | 默认 | 浅 | #11C566 | 2.28✗ | 8.43 | 深色 |
     | 默认 | 深 | #11C566 | 2.28✗ | 8.43 | 深色 |
     | graphite | 浅 | #C86A08 | 3.80△ | 5.06 | 深色 |
     | graphite | 深 | #F59E0B | 2.15✗ | 8.96 | 深色 |
     | ocean | 浅 | #2563EB | 5.17 | 3.72△ | 白色 |
     | ocean | 深 | #60A5FA | 2.54✗ | 7.57 | 深色 |
     | tgc | 浅 | #00773D | 5.67 | 3.39△ | 白色 |
     | tgc | 深 | #3CDB8A | 1.80✗ | 10.71 | 深色 |

  3. `src/components/ui/button.tsx:21` 的默认变体从 `bg-text-primary text-bg-base` 改成 `bg-primary text-primary-foreground`。这在锁定目录里，需要你同意。改这一行，全仓库不带 `variant` 的 `<Button>`（193 处、125 个文件）一起变，其中 `src/pages/portal` 56 处、`src/pages/user-setting` 23 处、`src/ee/features/data` 20 处、`src/ee/features/models` 12 处，不用逐个改。
  4. 文字场景继续用文字安全的品牌色 `--accent-primary-text`（对比度 5.43 到 12.90）。现有写成 `text-primary` 的 18 处、15 个文件要改成 `text-accent-primary-text`，否则品牌色直接当文字，在默认皮肤浅色下只有 2.28。其中 4 个文件在 `ui/` 里：`button.tsx:92`（link 变体）、`date-picker.tsx:300`、`radio-group.tsx:34`、`radio.tsx:86`。
  5. shadcn 写法的 `bg-primary` 一族（`src` 里 26 处、17 个文件，`ui/` 占 6 个）不用动：实底的都配了 `text-primary-foreground`，根层改完底色和文字色一起变对。
  6. 把文字色当按钮底的写法 `bg-text-primary` 一族有 14 处、11 个文件，逐处判断是不是主按钮：是就改成 `bg-primary text-primary-foreground`，不是就保留。`src/components/ui/button.tsx` 自己的 `:21` 和 `:30`（highlighted 变体）随第 3 步处理，其余 11 处在 10 个文件里，例如 `src/components/collapse.tsx:131`、`src/components/message-input/next.tsx:310`、`src/layouts/components/global-navbar.tsx:113`。
  7. `src/components/ui/button.tsx:35` 的 accent 变体是品牌绿底配白字（2.28），全仓库没人用，删除。

- 需要你知道的代价：
  - 默认皮肤浅色下，绿按钮对白底的边界对比度只有 2.28，低于界面组件要求的 3（WCAG 1.4.11）。按钮里的深色字本身是 8.43，没有问题。其余七种组合的边界对比度在 3.49 到 9.56。
  - 所有主按钮的观感一起变，门户、用户设置这些面向用户的页面也在内。改完要四种皮肤、明暗两种模式各过一遍。
- 验收：主操作只有一个来源（`--primary`），品牌强调色与它同值；主按钮文字在八种皮肤和明暗组合里都不低于 4.5；链接和强调文字用 `--accent-primary-text`；四种皮肤、明暗两种模式下各看一遍主按钮、链接和开关。

#### T8 「错误色」有三个值、三种写法 `[x]` P1 已完成（2026-12-11 实施，填充/文字成对）

- 令牌层：`--destructive` 是纯红 `0 100% 50%`（`tailwind.css:440`），`--state-error` 是 `216 73 75`（`:549`），`--trae-error` 是 `239 68 68`，文字色另有一个 `--trae-error-text`（`src/less/variable.less:17-19`）。
- 用法层：`text-state-error` 97 个文件，`text-destructive` 22 个文件，`text-red-*` 16 个文件。
- 对比度（7.5）：三种红当文字用都不达标。`--state-error` 在八种皮肤和明暗组合里是 3.87 到 4.61，只有 ocean 暗色过 4.5。`--destructive` 在默认皮肤暗色下只有 1.83，graphite 暗色下 2.79，基本看不见。
- 决策（2026-12-11，用户确认按推荐）：数值用 TRAE 那组红，名字保留使用最多的 `state-error`；实施时按「填充/文字成对」细化，见 5.2。成功色和警告色当文字用同样不达标，一并按「填充色加文字色」成对处理。
- 验收：错误色只有一个来源；`text-red-*` 降到 0；错误文字在各皮肤、各明暗模式下的对比度不低于 4.5。

#### T9 令牌值格式三种，品牌色靠手工双镜像 `[x]` P2 已随 T6 解决

- 完整色值（`bg-bg-base`）、rgb 三元组（`rgb(var(--text-primary))`）、hsl 三元组（`hsl(var(--primary))`）三种格式并存，消费侧写法各不相同。T3 的根因就是格式不一致。
- 品牌色有两份镜像：`--accent-primary` 和 `--trae-green` 系列，靠人工同步（`src/skins/ocean.css:39-41`、`src/skins/tgc.css:36-38`），只有 `scripts/check-skins.mjs` 在管。
- 做法：随 T6 解决。根层统一存完整色值；品牌色只留 `--accent-primary` 一个来源，`--trae-green` 系列改成从它派生，皮肤里的品牌镜像随之消失。改动面是 `tailwind.css`、`src/less/variable.less` 和三个皮肤文件。
- 验收：`scripts/check-theme-tokens.mjs` 通过；四种皮肤（默认加三种）、明暗两种模式各看一遍。

#### T10 8 个令牌只在暗色段定义 `[ ]` P2

- `--background-inverse-weak`、`--background-core-standard`、`--background-core-weak`、`--colors-background-neutral-weak` 等及其前景色，只在 `.dark` 段有定义（实施前 `:617-636`，实施后在 `:475-481` 一带），`:root` 段没有。
- 实际只有一处使用：`src/layouts/components/language-menu.tsx:72` 的 `bg-background-core-weak`，浅色模式下没有底色。
- 做法：给这 8 个令牌补浅色值，或者删掉没有使用的 7 个。`scripts/check-theme-tokens.mjs` 只检查「某处有定义」，查不出「只在暗色段定义」，可以顺手补上这条检查。
- 验收：语言菜单里的语言简称徽标在浅色模式下有底色。

#### T11 字号三套刻度，同名不同值 `[ ]` P1 已决策：按推荐

- Tailwind 刻度占了绝大部分。`src` 加画布插件：`text-sm`（14px）948 处、`text-xs`（12px）704 处，两者占九成；`text-base`（16px）99 处、`text-lg`（18px）40 处、`text-2xl`（24px）38 处、`text-xl`（20px）25 处；`text-3xl`、`text-4xl` 合计 5 处，`text-5xl` 零使用。
- trae 刻度 21 处、7 个文件：12px 9 处、13px 10 处、14px 2 处。
- 任意像素值 47 处、26 个文件：`text-[11px]` 20 处、`text-[10px]` 13 处，其余是 12 到 36px 的零星用法。
- 同名不同值：`text-base` 是 16px，`text-trae-base` 是 14px；`text-xl` 是 20px，`text-trae-xl` 是 16px。
- less 文件里另有 12 处写死的 `font-size`（8px 1 处、12px 5 处、14px 4 处、15px 和 16px 各 1 处）。
- 决策（2026-12-11，用户确认按推荐）：只留 Tailwind 六档，界面文字用 12、14、16，标题用 18、20、24。归并规则见 5.2。
- 验收：`text-[Npx]`、`text-trae-*`、less 里写死的字号都降到 0。

#### T12 圆角档位混用，相邻档只差 1px `[x]` P2 已完成（2026-12-11 实施）

- 编译后的实际值：裸 `rounded` 和 `rounded-xs` 是 4px，`rounded-sm` 是 5px，`rounded-md` 是 6px，`rounded-lg` 是 7px，`rounded-xl` 是 8px。
- 使用分布（`src` 加画布插件）：`rounded-md` 421 处、`rounded-lg` 237 处、`rounded-full` 122 处、`rounded-sm` 73 处、裸 `rounded` 和 `rounded-xs` 24 处、`rounded-xl` 15 处、`rounded-2xl` 14 处、`rounded-3xl` 3 处、`rounded-4xl` 零使用，另有 `rounded-trae-*` 8 处、`rounded-[..]` 27 处（其中 14 处是画布插件的 `var(--cell-radius)`）。
- 决策（2026-12-11，用户确认按推荐）：留四档加全圆，4、6、8、12px，对应 `sm`、`md`、`lg`、`xl`。以改令牌值为主，需要改写法的只有几十处。
- 验收：`rounded-xs`、`rounded-2xl` 及以上、`rounded-trae-*` 降到 0；按钮、卡片、弹层三类的圆角在浏览器里过一遍。

#### T13 Tailwind 默认调色板硬编码 `[ ]` P1

- 现状：49 个组件文件用了默认调色板，其中 29 个用了有彩色（`text-red-500`、`bg-gray-900` 等），20 个只用了 `text-white`、`bg-black`。调色板不随明暗和皮肤变化。
- 例子：`src/pages/admin/sandbox-settings.tsx:1054-1061`（`bg-red-50 dark:bg-red-900/20`，手写了明暗两套），`src/components/floating-chat-widget.tsx`（`text-white` 13 处），`src/pages/dataset/dataset-overview/overview-table.tsx`（`bg-gray-900`、`ring-blue-500`）。
- 做法：有彩色按语义换成 `text-state-error`、`text-state-success`、`text-state-warning`；`text-white`、`bg-black` 逐个判断是否该用 `text-bg-base`、`text-text-primary`。
- 验收：`scripts/check-color-tokens.mjs --prune` 后基线里的调色板条目清零；G5 守卫对新增调色板类报错。

#### T14 裸色值存量 `[ ]` P1

- 现状：`scripts/color-token-baseline.json` 记录 63 个文件 298 处，`src/components/jsonjoy-builder` 68 处、`src/pages/dataset` 37 处、`src/components/file-status-badge.tsx` 26 处、`src/components/floating-chat-widget.tsx` 19 处。
- `src/components/file-status-badge.tsx:26-35` 手写了 `bg-[rgba(59,160,92,0.1)]`，而 `bg-state-success/10` 是现成的。
- 守卫管不到的地方：画布插件 7 个文件 14 处；less、css 文件里的裸色值（119 处 hex、156 处 `rgb()`、`hsl()`）；`src/components/ui` 在白名单里，例如 `src/components/ui/modal/modal.tsx:59-63` 用 `text-yellow-500`、`text-blue-500` 表示弹窗类型。
- 做法：按模块清，每清一批执行一次 `--prune`。`file-status-badge.tsx` 可以直接换成令牌，是最小的一步。
- 验收：基线总数下降；less、css 的裸色值纳入守卫。

### 6.3 样式书写方式

#### S1 Tailwind、CSS Modules、全局 less、内联样式混用 `[ ]` P2 需决策

- 现状：711 个组件里约 561 个用 Tailwind，16 个引 CSS Modules，21 个引全局 less 或 css，64 个有内联 `style={{}}`。同一个模块内也混，例如 `src/components/document-preview` 11 个组件里 7 个用 `classnames` 包、3 个用内联样式。
- 做法：定一种为主（现状是 Tailwind），新代码不再新增 `.module.less`；存量不急着迁。
- 验收：`.module.less` 文件数不再增加。

#### S2 类名拼接三套工具 `[ ]` P2

- `cn()`（`src/lib/utils.ts`）205 个文件，`classnames` 包 20 个文件，模板字符串 32 个文件。5 个文件同时引入了 `cn` 和 `classnames`：`src/components/message-item/index.tsx`、`src/components/next-markdown-content/index.tsx`、`src/components/next-message-item/index.tsx`、`src/pages/chunk/parsed-result/add-knowledge/components/knowledge-chunk/components/chunk-card/index.tsx`、`src/pages/dataflow-result/parser.tsx`。
- 做法：统一用 `cn`；`src/components/document-preview` 是 `classnames` 的集中地，可以一次清完。
- 验收：`git grep "from 'classnames'"` 在 `src` 下无结果。

#### S3 CSS 类名 camelCase 与 kebab-case 并存 `[ ]` P2 需决策

- less 文件里的类选择器：camelCase 149 个（如 `chartWrapper`、`apiLinkText`），kebab-case 121 个，单词 47 个。另有 52 个 snake_case，基本是 `ace_*`，属于第三方编辑器的覆盖样式。tsx 侧对 CSS Modules 的访问 `styles.xxx` 是 camelCase 65 处。
- 做法：CSS Modules 保持 camelCase，全局样式保持 kebab-case，写进约定即可，不必改存量。
- 验收：约定文档写明两种场景各用哪种。

#### S4 内联样式承担视觉属性 `[ ]` P2

- `src/components/floating-chat-widget.tsx` 20 处；`src/components/trae-work/task-card.tsx:122`、`:142` 用 `style={{ color }}`；`src/components/trae-work/task-progress.tsx:196` 在内联样式里写 `var(--trae-line)`；`src/components/skin-picker/skin-card.tsx:50-68`。
- 做法：值来自运行时变量的保留内联（悬浮挂件的主题色属于这类）；写死的颜色、字号改成类名。
- 验收：内联样式里不再出现字面量颜色。

#### S5 暗色模式两种做法 `[ ]` P2

- 34 个文件手写了 `dark:` 变体，共 86 处；其余靠令牌自动切换。`src/pages/admin/sandbox-settings.tsx:1054` 手写了明暗两套。
- 做法：优先换成令牌；没有对应令牌的先补令牌。
- 验收：`dark:` 的使用只剩确实没有令牌可用的位置。

#### S6 断点多个口径 `[ ]` P2 需决策

- Tailwind 响应式前缀 140 个文件；JS 侧 `useIsMobile`（`src/components/hooks/use-mobile.tsx`）和 `src/layouts/components/header.tsx:42` 的 `useMediaQuery('(max-width: 1023px)')`；less 里的 `@media` 有 480、640、768、1024、1280、1400、1536px 七种。
- 做法：定断点清单，JS 侧统一走 `useMediaQuery` 并把查询串收成常量。
- 验收：less 里的断点取值都在清单内。

#### S7 状态色映射各写一套 `[ ]` P1 需决策

- `src/components/trae-work/constants.ts:7-21` 同一张表里用了 `--trae-green` 和 `--accent-primary-text` 两族令牌。
- `src/components/file-status-badge.tsx:18-52` 用手写的 rgba 表示同样的成功、失败、警告。
- 做法：和 T8 一起定状态色的来源，然后抽一份共享的状态色映射。
- 验收：两处映射引用同一组令牌。

### 6.4 基础 UI 能力

#### U1 提示条三条链路，位置和时长不同 `[ ]` P1 需决策

- `src/components/ui/message.ts:3`：顶部居中，2.5 秒，字符串入参，52 个文件在用。
- `src/utils/notification.ts:3`：右上角，4 秒，对象入参，只有两个请求层在用（`src/utils/request.ts`、`src/utils/next-request.ts`），也就是接口报错走这条。
- 直接用 sonner：21 个文件，其中 18 个直接调 `toast.*`，位置跟随 `src/app.tsx:69` 的 `top-right`。
- `src/app.tsx:69-71` 同时挂了 sonner 的 `<Sonner>` 和 radix 的 `<Toaster />`，后者全仓库只有 1 个业务文件在引用。
- 影响：操作成功的提示出现在顶部居中，接口报错出现在右上角。
- 做法：定一个位置和时长，收敛到一个封装，卸掉没有实际使用的 radix Toaster。
- 验收：全仓库只有一个提示条挂载点；触发一次成功提示和一次接口报错，位置一致。

#### U2 弹层两套 API `[ ]` P1 已决策：统一用 shadcn `dialog`

- 自有的 `src/components/ui/modal/modal.tsx` 是 antd 风格的 API（`maskClosable`、`okText`、`confirmLoading`），30 个文件在用。
- shadcn 的 `dialog` 53 个文件、`sheet` 18 个文件、`alert-dialog` 4 个文件。
- 文件命名也分两派：`*-modal.tsx` 16 个，`*-dialog.tsx` 24 个。
- 做法（2026-12-11 已决策）：
  - 新代码一律用 `src/components/ui/dialog.tsx`，不再新增 `ui/modal` 的使用；文件命名用 `*-dialog.tsx`。
  - 存量 30 个 `ui/modal` 文件按模块迁。对应关系：`footer`、`okText`、`cancelText`、`showfooter` 换成 `DialogFooter` 加两个 `Button`；`confirmLoading` 换成 `Button` 的 `loading`；`onOk`、`onCancel` 换成 `onOpenChange` 加按钮事件；`maskClosable`、`destroyOnClose` 换成 `DialogContent` 的原生属性。这些 props 的现有使用量：`cancelText` 24 处、`okText` 18 处、`maskClosable` 16 处、`showfooter` 12 处、`confirmLoading` 9 处、`destroyOnClose` 5 处。
  - `ui/modal` 的命令式接口（`Modal.warning`、`Modal.success`、`Modal.info`、`modalIns.show`、`modalIns.hide`、`modalIns.destroy`，共 11 处）`dialog` 没有对应物。用 `src/components/ui/alert-dialog.tsx` 包一个命令式的确认框，U3 的 21 处原生 `confirm` 一并用它。
- 验收：`git grep "ui/modal" src` 无结果，`src/components/ui/modal/` 整体删除。

#### U3 确认框用浏览器原生弹窗 `[ ]` P1

- `window.confirm`、`window.prompt`、`window.alert` 在 13 个文件里用了 21 处，集中在 `src/ee/features/models`（5 个文件）、`src/ee/features/data`（3 个文件）和 `src/pages/portal`（3 个文件）。风格化的 `Modal.warning` 只有 `src/hooks/use-warn-empty-model.tsx:28` 一处在用。
- 影响：原生弹窗不跟随主题和皮肤，按钮文案也没法国际化。
- 做法：换成 U2 里基于 `AlertDialog` 的命令式确认框，文案走 i18n。`window.prompt`（`src/ee/features/data/annotations/components/review-panel.tsx:98`）需要一个带输入框的 `dialog`。
- 验收：`git grep "window\.\(confirm\|prompt\|alert\)(" ` 在 `src` 下无结果。

#### U4 Tooltip 组件与原生 `title` 并存 `[ ]` P2 需决策

- Tooltip 组件 33 个文件、227 处；原生 `title` 属性 30 个文件、123 处。原生 `title` 的延迟和样式与组件不一致。
- 做法：按钮和图标按钮统一用 Tooltip 组件；纯文本的完整内容保留 `title`，或按 `CLAUDE.md` 的约定用 `TruncatedText`。
- 验收：交互元素上不再用原生 `title`。

#### U5 加载态五种做法 `[ ]` P2 需决策

- `<Spin` 16 个文件，`<Skeleton` 6 个文件，`Loader2` 或 `animate-spin` 46 个文件，`table-skeleton`、`skeleton-card` 12 个文件，`LoadingState`、`ErrorState` 23 个文件 114 处。
- 做法：定三种场景各用一种：页面级用 `LoadingState`，列表和卡片用骨架屏，按钮内用 `Button` 自带的 `loading`。
- 验收：约定文档写明三种场景。

#### U6 分隔线三种做法 `[ ]` P2 需决策

- `<Separator` 13 个文件，`<Divider` 6 个文件，`border-t`、`border-b` 类约 90 个文件。
- 做法：定一个组件，归并另一个（见 U9）。
- 验收：`src/components/ui` 里只留一个分隔线组件。

#### U7 图标来源混用 `[ ]` P2

- lucide 273 个文件，`svg-icon`、`icon-font` 45 个文件，`@ant-design/icons` 6 个文件（antd 本身已经不是依赖），内联 `<svg>` 9 个文件。27 个文件混用了两套以上。
- `src/components/ui/button.tsx:6` 还用了 `LucideLoader2` 这种带前缀的别名导入。
- 做法：新图标一律用 lucide；`@ant-design/icons` 的 6 个文件换成 lucide 的对应图标。
- 验收：`git grep "@ant-design/icons" src` 无结果。

#### U8 原生 `<button>` 绕过 Button，死 variant `[ ]` P2

- 原生 `<button>` 67 个文件 107 处，其中 `src/components/ui` 之外有 60 个文件。最多的是 `src/components/floating-chat-widget.tsx`（7 处）和 `src/components/jsonjoy-builder/components/schema-editor/schema-property-editor.tsx`（6 处）。
- `src/components/ui/button.tsx` 里 `accent` 这个 variant 没有任何调用方；`:172` 的 `animate` 是无效类（见 T5）；variant 的字符串一半是单引号、一半是模板字符串（`:20-21` 与 `:23-27`）。
- 做法：先定哪些原生按钮是有意的（例如包裹整块内容的卡片式按钮），其余换成 `Button`；删掉 `accent` variant 要走 `src/components/ui` 的审批。
- 验收：`accent` variant 有调用方或被删除；无效的 `animate` 被移除。

#### U9 `ui` 内成对的同义组件 `[ ]` P2 需决策

- 业务代码的引用数（不含 `src/components/ui` 内部和 stories）：`pagination` 0 个，`intellect-pagination` 20 个；`tabs-underlined` 0 个，`tabs` 18 个；`separator` 10 个，`divider` 5 个。
- 做法：零引用的两个可以直接删；`separator` 和 `divider` 二选一。都在 `src/components/ui` 里，需要按锁定规则走审批。`ui/modal` 随 U2 整体退役，不在这项里处理。
- 验收：`src/components/ui` 里不再有零引用的组件。

#### U10 表单写法不一 `[ ]` P2 需决策

- react-hook-form 97 个文件（`useForm` 42 个），裸 `<form>` 57 个文件，也就是至少 15 个文件在用手写状态的表单。`z.object` 35 个文件，`resolver` 38 个文件。
- 做法：新表单一律用 react-hook-form 加 zod；存量不迁。
- 验收：约定文档写明。

#### U11 antd 兼容类型残留 `[ ]` P2

- `src/interfaces/antd-compat.ts` 还保留着 antd 形状的类型（`PaginationProps`、`FormInstance`、`UploadFile`），7 个文件在引用，`FormInstance` 出现在 3 个文件里。
- 做法：逐个换成项目自己的类型，最后删掉这个文件。
- 验收：`git grep antd-compat src` 无结果。

### 6.5 组件写法

#### C1 组件声明形态不一 `[ ]` P2 需决策

- `src` 的 711 个组件：function 声明 399 个，箭头函数 157 个，`forwardRef` 包装 24 个，`memo` 包装 28 个，`React.FC` 类型标注出现在 62 个文件里。
- 画布插件是另一套习惯：207 个组件里 73 个用 `memo`，`React.FC` 零使用。
- 做法：定一种写法（建议 function 声明加 `React.forwardRef` 的具名形式），只管新代码。
- 验收：约定文档写明；`React.FC` 不再出现在新代码里。

#### C2 默认导出与具名导出混用 `[ ]` P2 需决策

- `src` 的 711 个组件里默认导出 284 个，只用具名导出 427 个。连同画布插件，364 个有默认导出的组件文件里有 63 个同时还具名导出别的组件或常量（画布插件占 28 个）。
- `src/components/ui` 是「先声明、底部再 `export { }`」的写法，且经常一个文件放多个组件，例如 `src/components/ui/button.tsx:187` 附近的 `Button`、`ButtonLoading`、`BlockButton`。
- 做法：定一种。只管新代码，存量不动。
- 验收：约定文档写明。

#### C3 Props 用 `interface` 还是 `type` 不一 `[ ]` P2 需决策

- `src`：`interface` 169 个文件，`type` 98 个文件。画布插件反过来：27 个对 48 个。`ComponentProps<>` 只有 19 个文件在用。
- 做法：定一种（建议 `type` 加 `ComponentProps<>`，便于继承原生属性），只管新代码。
- 验收：约定文档写明。

#### C4 React 导入方式不一 `[ ]` P2

- 默认导入 `import React` 53 个文件，`React.useXxx` 这种命名空间调用 38 个文件 220 处，其余用具名导入。
- 做法：统一具名导入。改起来机械，可以放在 F1 之后用 codemod 做。
- 验收：`git grep "React\.use[A-Z]" src` 无结果。

#### C5 `'use client'` 残留 `[ ]` P2

- 64 个文件开头有 `'use client';`（`src/components/ui` 36 个，其它 28 个）。这是 Next.js 的指令，在 Vite 单页应用里没有作用，是从 shadcn 模板复制过来的。
- 做法：一次性删除。
- 验收：`git grep "^'use client'" src` 无结果。

#### C6 `any`、`@ts-ignore`、`eslint-disable` 存量 `[ ]` P2

- `any` 765 处、208 个文件，最多的是 `src/pages/skills/hooks.ts`（40 处）、`src/pages/user-setting/data-source/constant/index.tsx`（37 处）、`src/components/dynamic-form.tsx`（35 处）。画布插件另有 95 处、53 个文件。
- `@ts-ignore` 3 处：`src/components/svg-icon.tsx:36`、`src/components/ui/button.tsx:165`、`src/pages/admin/utils.tsx:29`。
- `eslint-disable` 29 处、15 个文件。
- 做法：`any` 按模块清，从 `src/pages/skills` 和 `data-source/constant` 两个重灾区开始；`@ts-ignore` 改成精确类型或 `@ts-expect-error` 并写明原因。
- 验收：`any` 的数量只减不增（可以给 `@typescript-eslint/no-explicit-any` 设成告警后看趋势）。

#### C7 `enum` 与 `as const` 按模块对立 `[ ]` P2 需决策

- `src/constants` 用了 36 个 `enum`、1 处 `as const`；`src/ee/features/models` 是 0 个 `enum`、38 处 `as const`；`src/services` 0 个 `enum`、15 处 `as const`；`src/hooks` 两者各半（13 个 `enum`、14 处 `as const`）。画布插件用了 58 个 `enum`。
- 做法：定一种（建议 `as const` 加联合类型），只管新代码。
- 验收：约定文档写明。

#### C8 巨型文件 `[ ]` P2

- 30 个非测试文件超过 1000 行，最大的五个：`src/pages/user-setting/data-source/constant/index.tsx`（2281 行）、`src/pages/portal/app-detail.tsx`（1764 行）、`src/components/file-upload.tsx`（1428 行）、`src/ee/pages/wizard/index.tsx`（1420 行）、`src/ee/features/models/center/service/deployments-page.tsx`（1218 行）。
- 做法：不专门拆。改到哪个文件时顺手拆，优先 I1 要动的 `src/pages/portal/app-detail.tsx`。
- 验收：不设硬指标；新增文件不超过 500 行。

### 6.6 国际化

#### I1 硬编码中文，未接 i18n `[ ]` P1 已决策：需要支持英文

- 58 个组件文件含中文字面量或 JSX 中文文本，共 1456 处，其中 40 个完全没接 i18n。
- 工作量集中在两处：`src/pages/portal` 28 个文件 1064 处（`src/pages/portal/app-detail.tsx` 一个文件 175 处，见 `:74-86`、`:146-162`），`src/ee/features/data` 14 个文件 193 处。其余 16 个文件约 200 处，零散在 `src/ee/pages`、`src/pages/admin`、`src/plugins` 等位置。
- 做法（2026-12-11 已决策）：
  - 门户词条新建 `src/pages/portal/locales/`，命名空间用 `portal.*`，挂载方式沿用 feature manifest 的写法（`zh: () => import('./locales/zh')`，见 `src/ee/features/data/manifest.ts:243-244`）。具体挂在哪个 manifest 下，做的时候看 `src/routes.tsx` 里门户路由的注册方式再定。
  - `ee/features/data` 的词条补进它已有的 `src/ee/features/data/locales/`。
  - 先做字段标签、表头、按钮这类重复出现的词，再做句子。英文按 `CLAUDE.md:68` 的要求句首大写。
  - `src/plugins` 里那 56 处要先看是不是日志或示例文本，日志不需要翻译。
  - 动手之前先把 I4 的词条位置定了，避免返工。
- 验收：非例外清单里的组件文件没有中文字面量；界面切到英文后，门户的应用详情、角色、项目、审计日志四个页面逐页走一遍，没有中文残留。

#### I2 `defaultValue` 写中文的第三种 i18n 写法 `[ ]` P2

- `t(key, { defaultValue: '中文' })` 这种写法有 11 个文件、96 处，例如 `src/ee/pages/sso-settings/index.tsx:58`。默认值应该是英文兜底，写成中文后缺词条时英文界面会冒出中文。
- 做法：`defaultValue` 改成英文，或者去掉 `defaultValue` 直接补词条。
- 验收：用 `grep -rnP "defaultValue:\s*['\"][^'\"]*[\x{4e00}-\x{9fff}]" src` 复核，无结果。

#### I3 `useTranslate` 与 `useTranslation` 并存 `[ ]` P2

- `useTranslate`（定义在 `src/hooks/common-hooks.tsx:140`）45 个文件在用，`useTranslation` 316 个文件在用。`CLAUDE.md:120` 明确要求优先后者。
- 做法：逐个换成 `useTranslation`，最后删掉 `useTranslate`。
- 验收：`git grep "useTranslate" src` 只剩测试 mock。

#### I4 词条文件四处放 `[ ]` P2 需决策

- `src/locales/*.ts`（17 种语言），`src/ee/locales/` 的两个私有词条文件，11 个 feature 目录各自的 `locales/`（`src/ee/features/` 下 5 个，`src/features/` 下 6 个），`src/components/jsonjoy-builder/i18n/locales`，画布插件还有一套 `packages/canvas-plugin/src/i18n`。
- 做法：定两种合法位置（共享词条在 `src/locales`，私有词条在模块的 `locales/`），其余归并。
- 验收：约定文档写明。

#### I5 词条 key 命名混用 `[ ]` P2

- `src/locales/en.ts` 里 camelCase 的 key 1628 个，snake_case 35 个，带引号的特殊 key 19 个。
- 做法：新 key 一律 camelCase，存量不动。
- 验收：约定文档写明。

### 6.7 数据层

#### D1 queryKey 四种写法，约定本身不一致 `[ ]` P1 需决策

- enum 段：`[ChatApiAction.FetchChat, id]`（`src/hooks/use-chat-request.ts:327`）。
- 路径字符串：`['admin/sso-config', 'check']`（`src/ee/pages/sso-settings/index.tsx:141`）。
- 普通字符串：`['overviewTotal']`（`src/pages/dataset/dataset-overview/hook.ts:21`）。
- 工厂对象：只有 `LlmKeys`（`src/hooks/use-llm-request.tsx:48`）、`modelCenterKeys`（`src/ee/features/models/center/query-keys.ts:4`）、`ChatKeys`（`src/pages/next-chats/chat/chat-box/single-chat-box.tsx:39`）三个域在用。
- 内联数组共 76 个文件、267 处，与 `CLAUDE.md:76` 的「禁止内联」相悖。
- 约定本身也有两套：`CLAUDE.md:90` 要求工厂命名为 `LlmKeys` 这种大驼峰，项目技能 `.agents/skills/tanstack-query-best-practices/rules/qk-factory-pattern.md` 的示例是 `todoKeys` 这种小驼峰。现有三个工厂两种写法都有。
- 做法：先统一约定（建议小驼峰，与 TanStack 官方示例一致），再按域补工厂。优先处理 `src/hooks`（17 个文件）和 `src/pages/admin`（12 个文件）。
- 验收：`git grep "queryKey: \[" src` 的结果只出现在工厂文件里。

#### D2 请求层三份实现 `[ ]` P2

- `src/utils/request.ts`（基于 umi-request，19 个文件引用）、`src/utils/next-request.ts`（基于 axios，9 个文件引用）、`src/utils/api.ts`（35 个文件引用）。前两个各自定义了一份 `RetcodeMessage`（`request.ts:32`、`next-request.ts:21`）。
- 做法：以 `next-request` 为准，把 `request.ts` 的调用方迁过去，最后删掉 `request.ts` 和 umi-request 依赖。
- 验收：`git grep "from '@/utils/request'" src` 无结果。

#### D3 hook 直接引用请求层 `[ ]` P2

- `CLAUDE.md:99` 禁止在 hook 里直接引用请求层，实际有 6 处：`src/hooks/logic-hooks.ts:15`、`src/hooks/use-chat-request.ts:21`、`src/hooks/use-document-request.ts:28`、`src/hooks/use-login-request.ts:22-23`、`src/hooks/use-send-agent-message-with-sse.ts:43`、`src/pages/next-search/hooks.ts:20`。
- 做法：把调用挪进对应的 service 文件。
- 验收：`git grep "@/utils/\(request\|next-request\|api\)'" -- 'src/hooks' 'src/pages/**/hooks.ts*'` 无结果。

#### D4 `registerServer` 与 `registerNextServer` 并存 `[ ]` P2

- 两个注册函数都定义在 `src/utils/register-server.ts`，各有 7 个 service 文件在用。
- 做法：统一到 `registerNextServer`。
- 验收：`registerServer` 没有调用方。

#### D5 日期处理不统一 `[ ]` P2

- `CLAUDE.md:133` 要求统一用 dayjs。实际 dayjs 11 个文件，`new Date()` 13 个文件，`toLocale*String` 11 个文件，`Intl` 3 个文件。工具函数散在 `src/utils/date.ts`、`date-group.ts`、`message-time.ts`、`format-duration.ts` 四个文件。
- 做法：格式化统一走 `src/utils/date.ts`，内部用 dayjs。
- 验收：组件文件里不再直接调 `toLocale*String`。

#### D6 文档写 Zustand，`src` 里零使用 `[ ]` P2

- `CLAUDE.md:12` 写「状态管理用 Zustand」，`src` 下没有任何文件引入 zustand（画布插件有 1 个文件），跨组件状态实际靠 Context（20 个文件）。
- 做法：改文档，或者确认是否要引入 Zustand。
- 验收：文档与实际一致。

### 6.8 目录与命名

#### N1 单复数目录并存 `[ ]` P2 需决策

- `src/pages/memory`（14 个文件）与 `src/pages/memories`（7 个）；`src/pages/dataset`（92 个）与 `src/pages/datasets`（8 个）；`src/pages/next-search`（17 个）与 `src/pages/next-searches`（4 个）。
- 做法：逐对确认是否是两个不同的页面。是的话至少在命名上区分开，不是的话归并。
- 验收：每一对都有明确结论并写进约定。

#### N2 hooks 和工具函数各有几处落点 `[ ]` P2 需决策

- `src/hooks/`、`src/hooks/logic-hooks.ts` 与 `src/hooks/logic-hooks/` 并存、`src/components/hooks/`（放着 `use-mobile`、`use-media-query`、`use-toast`）。
- `src/lib/utils.ts`（只有 `cn` 等三个函数）与 `src/utils/` 并存。
- 做法：`src/components/hooks` 里的通用 hook 挪到 `src/hooks`；`src/lib/utils.ts` 保留，但约定它只放 shadcn 相关的工具。
- 验收：`src/components/hooks` 不再存在，或只剩组件私有的 hook。

#### N3 文件名同义变体 `[ ]` P2 需决策

- `constant.ts(x)` 加 `constant/index.tsx` 共 13 个，`constants` 形式 6 个。
- `hook.ts` 5 个，`hooks.ts` 25 个。
- `interface.ts` 14 个，`types.ts(x)` 9 个。
- `*-service.ts` 24 个，`api.ts` 11 个，`admin.service.d.ts` 1 个。
- `src/hooks/use-warn-empty-model.tsx`、`src/hooks/plugin-hooks.tsx` 没有 JSX 却用 `.tsx`。
- 做法：定一组名字（建议 `constants`、`hooks`、`types`、`api`），只管新文件。
- 验收：约定文档写明。

#### N4 测试文件三种放法，stories 两种扩展名 `[ ]` P2 需决策

- 测试文件共 142 个（`src` 加 `packages`）：`__tests__/` 目录下 98 个，就近放 39 个，`tests/` 目录下 5 个。
- Storybook 文件 `.stories.ts` 7 个，`.stories.tsx` 17 个。
- 做法：定一种（建议 `__tests__/`），`src/hooks/tests`、`src/utils/tests` 和 `src/pages/dataset/components/metedata/hooks/tests` 三处归并。
- 验收：`tests/` 目录不再出现。

#### N5 导入路径别名与相对路径混用 `[ ]` P2 需决策

- 别名 `@/` 3258 处，相对路径 1587 处，474 个文件两者混用。混用主要来自各模块对「模块内部用相对路径还是别名」的习惯不同：`src/components/jsonjoy-builder` 几乎全用相对路径（113 处对 24 处），`src/components/ui` 几乎全用别名（98 处对 12 处）。
- 真正用相对路径穿进根级共享目录的只有 3 处：`src/pages/admin/login.tsx:38`、`src/pages/agents/agent-log-page.tsx:26`、`:34`。
- 7 个文件（都在 `src/components/jsonjoy-builder`）的导入带 `.ts`、`.tsx` 扩展名。
- 做法：定「跨模块用别名，模块内部用相对路径」。这 3 处和 7 处带扩展名的直接改，存量混用不动。
- 验收：`git grep -nE "from '\\.\\./(\\.\\./)+(components|hooks|utils|services|layouts|constants|interfaces|locales|lib)/" src` 的结果只剩模块内部引用；`git grep -nE "from '[^']+\\.tsx?'" src` 无结果。

#### F1 Prettier 漂移 `[ ]` P1

- 现状：`src` 下 1341 个文件里 388 个（28.9%）不符合 Prettier；画布插件 347 个文件里 61 个。漂移类型是 import 排序、缩进和 80 列折行，例如 `src/components/trae-work/task-card.tsx:8-14`、`src/hooks/use-chat-request.ts:100-110`。
- 做法：单独成一个提交执行 `npx prettier --write "src/**/*.{ts,tsx,css,less}" "packages/canvas-plugin/src/**/*.{ts,tsx,css,less}"`，不要和任何功能改动混在一起。这台 WSL 内存有限，一次性跑全量没有问题，但不要和构建并行。
- 验收：`npx prettier --check` 零输出；之后启用 G1。
- 按模块的漂移程度见 7.2。

#### F2 注释语言按模块分界 `[ ]` P3 需决策

- 纯中文注释 251 个文件，纯英文 302 个，中英混排 65 个。上游代码是英文（`src/pages/dataset/dataset-setting` 26 个英文、`src/components/jsonjoy-builder` 24 个英文、`src/components/ui` 21 个英文），私有代码是中文（`src/ee/features/kg` 11 个中文、`src/ee/features/data` 25 个中文、`src/layouts` 12 个中文）。
- 做法：写明「跟文件原语言走」即可，不必翻译存量。先处理 65 个混排文件里的同一文件内两种语言。
- 验收：约定文档写明。

#### F3 零引用文件 `[ ]` P2

- `src/utils/store-util.ts` 导出 `getOneNamespaceEffectsLoading` 和 `delay`，全仓库没有任何文件引用。
- `src/components/jsonjoy-builder/index.css` 是一份独立的 Tailwind 入口，自带 `@import 'tailwindcss'` 和一套 `@theme`。全仓库没有任何地方 import 它，它也不在 `tailwind.css` 的 `@source` 里。里面有 38 处裸色值（T14）和 27 处直接读 shadcn 变量的写法，删掉后 T14 和 T6 各少一个文件要处理。
- 做法：确认后删除。
- 验收：类型检查通过；构建产物的样式没有变化。

## 7. 附录

### 7.1 模块与颜色口径

括号外是使用该口径的组件文件数。组件数不足 6 个的模块没有列出。

| 模块 | 组件数 | 设计令牌 | shadcn 语义 | trae | 调色板 | CSS Modules |
| --- | --- | --- | --- | --- | --- | --- |
| `packages/canvas-plugin` | 207 | 53 | 18 | 0 | 5 | 8 |
| `src/components`（根目录） | 66 | 25 | 10 | 0 | 9 | 1 |
| `src/components/ui` | 63 | 40 | 38 | 0 | 11 | 0 |
| `src/ee/features/models` | 60 | 44 | 0 | 0 | 0 | 0 |
| `src/pages/dataset/dataset-setting` | 35 | 7 | 3 | 0 | 0 | 0 |
| `src/ee/features/data` | 32 | 25 | 1 | 0 | 0 | 0 |
| `src/components/jsonjoy-builder` | 17 | 0 | 14 | 0 | 4 | 0 |
| `src/pages/user-setting/data-source` | 15 | 13 | 3 | 0 | 3 | 0 |
| `src/pages/user-setting/setting-model` | 15 | 11 | 2 | 0 | 0 | 0 |
| `src/pages/next-chats/chat` | 14 | 6 | 1 | 1 | 0 | 0 |
| `src/layouts` | 13 | 10 | 0 | 1 | 0 | 0 |
| `src/components/next-message-item` | 10 | 5 | 6 | 2 | 3 | 1 |
| `src/ee/features/aihub` | 10 | 9 | 6 | 0 | 1 | 0 |
| `src/pages/dataflow-result/components` | 10 | 5 | 3 | 0 | 1 | 3 |
| `src/ee/features/kg` | 7 | 0 | 6 | 0 | 0 | 0 |

### 7.2 Prettier 漂移按模块

| 模块 | 未格式化 / 文件数 | 占比 |
| --- | --- | --- |
| `src/ee/features/tasks` | 8 / 9 | 89% |
| `src/components/trae-work` | 15 / 17 | 88% |
| `src/pages/portal/my-workspace` | 5 / 6 | 83% |
| `src/plugins` | 8 / 10 | 80% |
| `src/ee/features/applications` | 6 / 8 | 75% |
| `src/ee/features/aihub` | 14 / 19 | 74% |
| `src/components/next-message-item` | 12 / 17 | 71% |
| `src/services` | 21 / 41 | 51% |
| `src/hooks` | 23 / 50 | 46% |
| `src/ee/features/models` | 44 / 101 | 44% |
| `src/pages/next-chats/chat` | 15 / 34 | 44% |
| `src/components`（根目录） | 9 / 67 | 13% |
| `src/components/ui` | 4 / 64 | 6% |
| `src/constants`、`src/stories` | 0 | 0% |

### 7.3 无效类名全表

判定方法：把源码里出现的类名逐个交给项目自带的 Tailwind v4 编译，不生成规则的记为无效。共检查 2013 个类名，不生成规则的有 256 种，其中绝大多数是普通单词、SVG 路径片段和第三方库的类名。人工分拣后属于无效类名的共 42 种，分三组列在下面。

迁移回归，6 种、79 处、49 个文件（迁移前有效，见 T1、T2）：

| 类名 | 文件数 |
| --- | --- |
| `border-0.5` | 36 |
| `border-b-0.5` | 15 |
| `border-t-0.5` | 5 |
| `divide-x-0.5` | 3 |
| `border-l-0.5` | 2 |
| `border-r-0.5` | 1 |

从未生效的令牌类，17 种、84 处、59 个文件（见 T4）：`bg-bg-secondary` 及其变体、`text-text-tertiary`、`border-border-normal`、`bg-background-paper`、`border-border-card`、`bg-bg-muted`、`text-text-base`、`bg-bg-primary`、`border-border-subtle`、`border-border-secondary`、`bg-bg-elevated`、`hover:border-border-hover`、`text-color-white`、`bg-state--success`。

从未生效的工具类，19 种、24 处（见 T5）：`whitespace-wrap` 5 处，`mask-path` 2 处，`animate-slide*AndFade` 4 处，其余各 1 处：`animate`、`hypens-auto`、`padding-0`、`transition-color`、`text-truncate`、`perspective-1000`、`transform-style-3d`、`origin-top-center`、`xs:grid-cols-2`、`prose-sm`、`animate-glow`、`animate-highlight`、`animate-fade-in-up`。

扫描结果里另有几项是噪声，不属于无效类名，已在表中剔除：SVG 路径数据的片段（`m-537.6` 等）、Cookie 字符串的片段（`max-age=`）、被空格切开因此匹配失败的任意值类名（`h-[calc(100vh …)]`）、第三方库和全局样式里定义的类名（`markdown-body`、`ace_gutter` 等）。`animate` 和 4 种 `animate-slide*AndFade` 的形状特殊，没进入自动扫描的候选集，是单独用编译器确认的。`bg-background`（T3）能生成规则，只是值非法，所以也不在这张表里。

### 7.4 建议的推进顺序

1. 先修已经失效的样式：T1、T2（做法已验证，不需要决策），再做 T4 里影响面最大的 `bg-bg-secondary`。
2. 单独提交 F1 的整体格式化，然后启用 G1、G2，并把 G5 的类名校验做成常驻守卫。这样新问题从此进不来。
3. 令牌定义层一次改完：T6 的根层改造（按 T6 的做法，共六步），连同 T7 的品牌色主按钮、T8 的错误色、T12 的圆角令牌值。口径 2026-12-11 都已定；动手前先拿到锁定目录 5 个文件的同意（5.1）。T11 改的是类名写法，不依赖根层，可以放到后面。这一步改完，两套类名指向同一组值，T3 和 T9 顺手解决，后面的清理只是删用法。U1（提示条）还需要你定。
4. 用户直接可见的其余项：U3（原生确认框）跟着 U2 做，用 `AlertDialog` 包一个命令式确认框；I1（门户英文）先定词条位置（I4）再动；然后是 T13、T14。
5. 代码内部一致性的条目（C、N、I3、I5、D2 到 D5）写进约定文档管住新代码，存量在改到相关文件时顺手清。

### 7.5 对比度

计算口径：WCAG 对比度，文字颜色对 `--bg-base`。正文要求不低于 4.5，低于 4.5 的值后标 △，低于 3 的标 ✗。浅、深分别指明暗两种模式。计算脚本读取 `tailwind.css`、`src/less/variable.less` 和 `src/skins/` 的实际取值。

| 文字 / 底色 | 默认 浅 | 默认 深 | graphite 浅 | graphite 深 | ocean 浅 | ocean 深 | tgc 浅 | tgc 深 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `text-primary` 作底、`bg-base` 作字（主按钮） | 18.07 | 16.73 | 15.80 | 16.76 | 15.58 | 16.95 | 13.68 | 14.74 |
| `text-secondary` / `bg-base` | 4.45△ | 8.77 | 4.93 | 7.50 | 4.40△ | 7.78 | 5.16 | 8.55 |
| `accent-primary` / `bg-base` | 2.28✗ | 7.92 | 3.49△ | 8.66 | 4.94 | 7.65 | 5.38 | 9.56 |
| `accent-primary-text` / `bg-base` | 5.43 | 12.03 | 5.56 | 12.90 | 6.41 | 10.79 | 7.14 | 11.05 |
| `state-error`（#D8494B）/ `bg-base` | 4.22△ | 4.28△ | 3.87△ | 4.41△ | 4.04△ | 4.61 | 4.01△ | 4.07△ |
| `destructive` / `bg-base` | 4.00△ | 1.83✗ | 4.40△ | 2.79✗ | 3.61△ | 3.23△ | 4.61 | 5.13 |
| #DC2626（浅）、#F87171（深）/ `bg-base` | 4.83 | 6.53 | 4.43△ | 6.72 | 4.62 | 7.03 | 4.59 | 6.21 |
| `state-success` / `bg-base` | 3.30△ | 5.48 | 3.03△ | 5.64 | 3.15△ | 5.90 | 3.13△ | 5.21 |
| `state-warning` / `bg-base` | 1.90✗ | 9.51 | 1.74✗ | 9.79 | 1.82✗ | 10.24 | 1.80✗ | 9.04 |
| 白字 / `accent-primary` 底 | 2.28✗ | 2.28✗ | 3.80△ | 2.15✗ | 5.17 | 2.54✗ | 5.67 | 1.80✗ |

白字压在 #DC2626 上是 4.83，压在 #EF4444 上是 3.76，这两个值不随皮肤变化。品牌色作主按钮底时，白字和深色字各自的对比度见 T7 的表。

各皮肤的实际取值：

| 皮肤 | 模式 | `bg-base` | `text-primary`（主操作色） | shadcn `--primary` | `accent-primary`（品牌强调色） | `destructive` |
| --- | --- | --- | --- | --- | --- | --- |
| 默认 | 浅 | #FFFFFF | #161618 | #0F172A | #11C566 | #FF0000 |
| 默认 | 深 | #161618 | #F6F6F7 | #F8FAFC | #11C566 | #811D1D |
| graphite | 浅 | #F6F5F3 | #1C1B19 | #322D2A | #C86A08 | #DC2828 |
| graphite | 深 | #131311 | #F4F3F0 | #F6F5F4 | #F59E0B | #AE2929 |
| ocean | 浅 | #F7FAFF | #162033 | #152F5B | #2563EB | #EF4343 |
| ocean | 深 | #080D16 | #E9F0F9 | #F1F4F9 | #60A5FA | #BA2C2C |
| tgc | 浅 | #FAF9F6 | #1A2E22 | #00773D | #00773D | #BC4F3D |
| tgc | 深 | #0C1F15 | #E6F0EA | #3CDB8A | #3CDB8A | #C77768 |

### 7.6 颜色令牌使用量

出现次数按颜色类统计，范围是 `src` 加画布插件的非测试文件。三个口径合计：设计令牌 3491 处，shadcn 语义色 774 处，trae 颜色类约 60 处。

| 排名 | 类名后缀 | 口径 | 次数 |
| --- | --- | --- | --- |
| 1 | `text-secondary` | 设计令牌 | 1130 |
| 2 | `text-primary` | 设计令牌 | 456 |
| 3 | `border-button` | 设计令牌 | 386 |
| 4 | `state-error` | 设计令牌 | 331 |
| 5 | `bg-card` | 设计令牌 | 249 |
| 6 | `muted-foreground` | shadcn | 179 |
| 7 | `accent-primary` | 设计令牌 | 121 |
| 8 | `state-warning` | 设计令牌 | 118 |
| 9 | `state-success` | 设计令牌 | 99 |
| 10 | `bg-secondary` | 设计令牌，令牌不存在（T4） | 89 |
| 11 | `destructive` | shadcn | 81 |
| 12 | `bg-input` | 设计令牌 | 80 |
| 13 | `bg-base` | 设计令牌 | 79 |
| 14 | `foreground` | shadcn | 78 |
| 15 | `border` | shadcn | 73 |
| 16 | `primary` | shadcn | 72 |
| 17 | `muted` | shadcn | 65 |
| 18 | `accent-primary-text` | 设计令牌 | 63 |
| 19 | `text-disabled` | 设计令牌 | 61 |
| 20 | `border-default` | 设计令牌 | 52 |

`tailwind.css` 的 `@theme` 里定义了 122 个颜色令牌：77 个有类名在用，9 个类名没人用但底层变量仍被引用，36 个完全无人引用。

完全无人引用的 36 个：`button-blue-text`、`colors-outline-sentiment-primary`、`colors-text-core-standard`、`colors-text-neutral-weak`、`colors-text-functional-danger`、`colors-text-inverse-strong`、`colors-text-persist-light`、`colors-text-inverse-weak`、`colors-background-neutral-card`、`colors-background-neutral-component`、`colors-background-neutral-input`、`colors-background-neutral-list`、`colors-text-neutral-disabled`、`colors-text-subtitle`、`colors-outline-neutral-button`、`colors-outline-sentiment-accent`、`background-badge`、`background-note`、`text-input-tip`、`state-warning-5`、`team-group`、`team-department`、`bg-group`、`bg-department`、`background-core-weak-foreground`、`colors-background-inverse-standard`、`colors-background-inverse-standard-foreground`、`colors-background-inverse-strong`、`colors-background-inverse-strong-foreground`、`colors-background-neutral-standard-foreground`、`colors-background-neutral-strong`、`colors-background-neutral-strong-foreground`、`colors-background-neutral-weak`、`colors-background-neutral-weak-foreground`、`trae-green-border`、`trae-nav`。

类名没人用但底层变量仍被引用的 9 个：`colors-text-title`、`team-member`、`sidebar-primary`、`sidebar-primary-foreground`、`trae-green-dim`、`trae-green-glow`、`trae-green-tint`、`trae-ink-2`、`trae-surface`。删之前要逐个看底层变量的引用处。

### 7.7 当前每个皮肤要手写的 27 个变量

取自 `scripts/check-skins.mjs` 的 `L1_REQUIRED`（23 个）和 `BRAND_MIRROR`（4 个）。浅色、深色各写一遍，所以一个皮肤是 54 个。

| 组 | 变量 | 取值格式 | 是 shadcn 标准名 |
| --- | --- | --- | --- |
| 背景 | `--bg-base`、`--bg-component`、`--bg-card`、`--bg-canvas`、`--bg-list`、`--background-inverse-standard`、`--background-inverse-strong` | 完整色值；`bg-canvas`、`bg-list` 是 rgb 三元组 | 否 |
| 文本 | `--text-primary`、`--text-secondary`、`--text-disabled`、`--colors-text-neutral-strong` | rgb 三元组；后两个是完整色值 | 否 |
| 描边 | `--border-default`、`--border-accent`、`--border-button` | 完整色值 | 否 |
| 强调 | `--accent-primary`、`--accent-primary-text` | rgb 三元组 | 否 |
| 品牌镜像 | `--trae-green`、`--trae-green-bright`、`--trae-green-glow`、`--trae-green-soft` | 完整色值 | 否 |
| shadcn 兼容层 | `--primary`、`--muted`、`--accent`、`--popover`、`--destructive`、`--sidebar-background`、`--sidebar-foreground` | hsl 三元组 | 6 个同名；`--sidebar-background` 在官方主题里叫 `--sidebar` |

另有 5 个 shadcn 标准名在皮肤里是死键，守卫脚本禁止覆盖：`--background`、`--foreground`、`--card`、`--secondary`、`--border`。

shadcn 官方的主题约定是 31 个颜色变量加一个 `--radius`，浅色、深色各一份，v4 用 oklch 存完整色值。31 个里有 5 个是图表色 `--chart-1` 到 `--chart-5`。来源：shadcn 官方文档的 Theming 页，2026-12-11 核对过。

