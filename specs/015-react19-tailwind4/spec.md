# Spec 015 — React 18→19 + Tailwind v3→v4 升级(feat/react19-tailwind4)

> 状态:已实施,待评审合并。
> 分支:`feat/react19-tailwind4`(基于 main a3ae01d)。
> 目标版本:React 19.3.1 + Tailwind CSS 4.3.5(均为实施时 latest)。

## 1. 背景与决策

- 代码库本身非常现代(Vite 7 / TS 5.9 / createRoot + StrictMode / hooks-only /
  Radix-shadcn 体系),React 19 的破坏面主要不在业务代码,而在测试库、
  @types 与插件版本契约。
- Tailwind v4 采用**完整 @theme CSS-first 迁移**(评审时确认):删除
  `tailwind.config.js`,全部主题令牌迁入 `tailwind.css` 的 `@theme inline`;
  类名与 CSS 变量层保持不变,皮肤系统零改动。
- 插件 peer.react 门禁**放宽兼容 ^18**(双 root 插件自带 React,大版本错位
  结构上安全),存量已部署插件不受影响。

## 2. 风险评估结论(实施前评估,均已在实施中验证)

| 风险 | 评估 | 实际结果 |
|---|---|---|
| @testing-library/react 15 不支持 React 19 | 🔴 必须升 16.x | RTL 16.3.3,135 套件/1225 测试全过 |
| 插件系统版本契约 | 🔴 satisfiesPeerReact 硬校验 | 放宽 ^18 + 契约测试更新;快照未变 |
| @types/react 19 类型破坏 | 🟡 17 处 useRef<T>()、FC children | 实际 21 处 useRef + 5 处 RefObject 签名 + 7 处 JSX.Element + 1 处 avatar cloneElement,tsc 全绿 |
| Tailwind 档位改名(rounded 等) | 🟡 裸 rounded 语义漂移 | 裸 `rounded`→`rounded-md`(v3 下同值 6px,零视觉变化) |
| 守卫脚本耦合 v3 config | 🟡 需重写 | check-skins / check-color-tokens 零功能改动;drift 脚本重写为对比变量名集合 |
| tailwindcss-animate / tailwind-scrollbar | 🟡 v4 不兼容 | animate → tw-animate-css;scrollbar 两类手工 @utility 移植 |
| 皮肤系统 | 🟢 纯 CSS 变量覆盖 | 零改动,浏览器实测 4 皮肤 × 明暗全部正常 |

React 19 侧确认安全的事实:0 处 findDOMNode / PropTypes / defaultProps /
string refs / legacy context / ReactDOM.render;唯一类组件(canvas-plugin
error boundary)兼容;入口已是 createRoot。

## 3. 实施内容

### 3.1 React 19(commit 1)

- 依赖:`react`/`react-dom` ^19.3.1、`@types/react(-dom)` ^19、
  `@testing-library/react` ^16.3.0(+显式声明 `@testing-library/user-event`)、
  `ahooks` ^3.11.0、`eslint-plugin-react-hooks` ^5.2.0、
  `react-copy-to-clipboard` ^5.1.1(peer 放宽后消除 ERESOLVE);
  移除 `@welldone-software/why-did-you-render`(此前已禁用,monkey-patch
  机制对 Router 7 不安全)与 `rc-tween-one`(死依赖,0 引用)。
- 类型适配:21 处 `useRef<T>()` → `useRef<T | undefined>(undefined)`;
  4 处 helper 参数 `RefObject<X>` → `RefObject<X | null>`
  (useScrollToBottom / SelectedTextReply.chatRootRef / provider-modal formRef×2);
  7 处 `JSX.Element` 增 `import type { JSX } from 'react'`;
  avatar.tsx cloneElement 断言收敛(19 类型 isValidElement 只收窄到
  ReactElement<unknown>)。
- 插件契约:`satisfiesPeerReact` 放行 `^18`(host≥19,双 root 安全),
  `runtime.test.ts` 断言同步;canvas-plugin peer `>=18.2.0 <20` 并重建;
  plugin-template 升 React 19。
- **HOST_API_VERSION / SHARED_API_VERSION 未 bump**:契约快照
  (host-externals.test.ts)与导出面在升级前后逐字节一致——React 19 未改变
  window.AgentUI 与 __AGENTUI_SHARED__ 的模块清单/导出名,按「只加不改删」
  纪律无需升版。
- 可选升级明确不做(缩小 diff):zustand 4.5.7、react-i18next 14.1.3
  (运行时可用,官方 peer 宣告滞后不阻断)。

### 3.2 Tailwind v4(commit 2)

- 依赖:`tailwindcss` ^4.3.5、`@tailwindcss/vite`(app)、
  `@tailwindcss/postcss`(storybook)、`tw-animate-css`、`tailwind-merge` ^3;
  移除 `autoprefixer`(v4 内建)、`tailwindcss-animate`、
  `@tailwindcss/line-clamp`、`@tailwindcss/container-queries`(均已核心化/替代)、
  `tailwind-scrollbar`(见下)。**保留** `less-loader`(Storybook .less 规则
  实际依赖,初版误删已恢复)、`postcss`(postcss-loader peer)。
- `tailwind.css` 重写:`@import 'tailwindcss' source(none)` + 6 条 `@source`
  复刻 v3 content globs(src/stories 仍不扫描)+ `@custom-variant dark` +
  **全部令牌迁入 `@theme inline`**。inline 是架构关键:令牌值直接内联进
  工具类、不落盘为 CSS 变量,①避免与 global.less 的 `--font-sans` 等运行时
  变量同名冲突,②皮肤(data-skin)对 `--bg-base` 等设计变量的覆盖照常生效。
- 令牌键名与 v3 config 一一对应(工具类名零改动);两处驼峰键 kebab 化:
  `buttonBlueText`→`button-blue-text`(0 使用)、`backgroundCoreWeak`→
  `background-core-weak`(header.tsx 单点同步)。v3 config 的
  `'3xs': '0.125'`(缺单位死键)修正为 `--radius-3xs: 0.125rem`。
- `@utility` 补 v4 无命名空间的段:bg-metallic-gradient、bg-trae-card-hover、
  duration-trae-*(×4);`@keyframes` 5 组置于根层;scrollbar/scrollbar-thin
  按 v3 编译产物手工移植(tailwind-scrollbar 3.x require v4 已移除的
  `tailwindcss/lib/util/toColorValue`,不可用)。
- 构建接线:vite.config.ts 加 `tailwindcss()` 插件(顺带修正指向不存在的
  postcss.config.js 的过期引用);删除 `tailwind.config.js`、
  `postcss.config.cjs`;`.storybook/main.ts` 两处 postcss 换
  `@tailwindcss/postcss`。
- 类名 codemod(值保持语义):`bg-white bg-opacity-20`→`bg-white/20`(×4);
  labeled-group-node 的 `bg-opacity-50` 为 v3 下即无效的 no-op(宿主 bg-card
  是普通 var() 色值,不消费 --tw-bg-opacity),直接删除;`flex-shrink-0`→
  `shrink-0`(×23)、`flex-grow`→`grow`(×4)、`shadow-sm`→`shadow-xs`(×11)、
  裸 `shadow`→`shadow-sm`(×3)、`backdrop-blur-sm`→`-xs`(×6)/`-md`→`-sm`(×2)、
  `bg-gradient-to-*`→`bg-linear-to-*`(×5)、`outline-none`→`outline-hidden`
  (×96,v4 官方兼容改名,保留 forced-colors 下的不可见 outline 语义)、
  裸 `rounded`→`rounded-md`(×119 行)、`bg-backgroundCoreWeak` kebab 化(×1)、
  修复 1 处逗号分隔的 grid-cols 任意值。
- 传递依赖修复:cmdk 的嵌套 react-dialog 在重装时从 1.1.15 漂移到 1.3.4,
  与 overrides 的 dismissable-layer 1.1.4 冲突(1.3.4 需要其新导出),
  以嵌套 override `"cmdk": { "@radix-ui/react-dialog": "1.1.15" }` 钉回
  HEAD 原状。

### 3.3 守卫脚本(commit 2)

- `check-skins.mjs` / `check-color-tokens.mjs`:**零功能改动**(两者直接
  解析 tailwind.css 的 :root/.dark 或扫描源码,不读 config);仅更新注释中
  的 config 提法。skins 4 套通过、color-token ratchet 298 基线不变。
- `check-plugin-tailwind-drift.mjs`:升级过程中曾重写为对比两侧令牌引用的
  CSS 变量名集合(v3/v4 形态通用,以 HEAD 旧 config 自测零漂移),并借此
  发现 cognitive-wargame 插件仓的 config 拷贝存在**存量漂移**(旧脚本同样
  exit 1,非本升级引入)。**后续处置(评审确认):插件令牌拷贝同步的职责
  已移交项目主仓,该哨兵连同 `check:plugin-tailwind` 脚本入口从本仓移除**
  (commit 4),存量漂移由主仓侧跟进,不再阻塞本仓 CI。

## 4. 验证记录

| 项 | 结果 |
|---|---|
| `npm run type-check`(4 守卫 + tsc) | ✅ exit 0 |
| `npx jest`(135 套件 / 1225 测试 / 2 快照) | ✅ 全过,快照零变化 |
| `npm run lint`(eslint + oxlint) | ✅ 0 错误(9 条存量 oxlint 警告) |
| `npm run build`(vite production) | ✅ 39s |
| CSS 值对比 v3 基线 | ✅ rounded-md/sm/2xs/trae-md、shadow-xs(=旧 shadow-sm 0 1px 2px 5%)、border-0.5(0.5px 原生)、text-trae-*(含行高)、animate-in(tw-animate-css)、scrollbar-thin 逐项一致 |
| `npm run build:canvas-plugin` | ✅ |
| 浏览器冒烟(dev) | ✅ 首页/侧栏/头部完整渲染;外观菜单 4 皮肤 × 明暗切换实测(Ocean 深海蓝 #080d16、TGC 暖白 #faf9f6 + 墨绿,变量取值正确) |
| Storybook 冒烟 | ✅ 9.1.17 启动,96 stories 索引正常,story 渲染带样式 |
| engines | node 22.23.5 本地通过;⚠️ Dockerfile 的 node:20-alpine 需 ≥20.19(镜像 patch 版本待部署侧确认,已另行提示) |

## 5. preflight 差异专项验证与后续事项(commit 5 后状态)

### 5.1 preflight 差异实测(commit 5)

| 差异点 | 实测结果 | 处置 |
|---|---|---|
| button cursor(v4 回退为 default) | 修复前全站 button `cursor: default` | ✅ tailwind.css base 层补 `button:not(:disabled), [role='button']:not(:disabled) { cursor: pointer }`,复测恢复 pointer |
| placeholder 色(v4 改为 currentColor 系) | 渲染色 rgb(178,181,183)=`--text-input-tip` 令牌,不依赖 preflight | ✅ 无需处理 |
| space-x/y 选择器变化(~520 处) | 合成探针:space-y-2/space-x-2 相邻间隙精确 8px(0.5rem),首元素无 margin、末元素无 margin | ✅ 与 v3 视觉等价 |

**Chromatic 真实回归未跑**:本机/仓库均无 `CHROMATIC_PROJECT_TOKEN`
(无 chromatic.config.json、无环境变量、Jenkinsfile 无引用)。合并前如需
全量视觉基线,由持有 token 的一方执行 `npm run chromatic` 即可;上述三项
已通过真实 DOM 计算样式与合成探针完成等效覆盖。

### 5.2 engines / Docker 镜像

- 内部镜像 `hub.wust.edu.cn/intellect/node:20-alpine` 需 registry 凭据,
  开发机无法拉取核验(未 docker login → pull access denied)。
- 公开参照:官方 `node:20-alpine` 当前解析为 **node v20.20.2**(≥20.19 ✅);
  内部镜像为该镜像的同步拷贝,只要不是长期未更新的旧同步即满足要求。
- 兜底:根 `engines: ^20.19.0 || >=22.12.0` + `.npmrc engine-strict=true`,
  若镜像 patch 过旧,`npm ci` 会**立即显式失败**而非静默错位,风险可控。
  建议持有凭据方在 CI 侧执行一次
  `docker run --rm hub.wust.edu.cn/intellect/node:20-alpine node -v` 留档。

### 5.3 后续事项

1. 存量 shadow-xs(15)/outline-hidden(3) 激活:v3 下是死类名(v4 时代
   shadcn 组件拷贝),v4 下按设计生效,冒烟正常。
2. cognitive-wargame 插件仓的令牌同步:职责已移交项目主仓(见 3.3)。
3. 后续可选:zustand 5 / react-i18next 15 官方 peer 对齐、ESLint 8 → 9
   flat config、`@theme inline` 中 `--radius` 档位与 v4 默认值进一步归一。

## 6. 评审跟进(2026-12-09,按质量/安全评审意见落实)

评审范围:相对 main 全量 diff(6+ commit)。结论:无阻塞项;以下为按意见
完善的代码与文档,及决策记录。

### 6.1 cmdk 嵌套钉版的解除条件(P2)

`overrides."cmdk"."@radix-ui/react-dialog"` 钉在 1.1.15:1.3.x 需要
`useDismissableLayerSurface`(dismissable-layer ≥1.1.5),与根级
`"@radix-ui/react-dismissable-layer": "1.1.4"` 钉版冲突(package.json 无法
写注释,本条为权威记录)。**解除条件**:未来升级根级 dismissable-layer 到
≥1.1.5(需回归全部 Radix 弹层系组件:dialog/select/popover/dropdown/
tooltip/hover-card)时,同步删除 cmdk 嵌套 override。

### 6.2 peer 门禁放宽边界决策(P3)

`satisfiesPeerReact` 用 `hostMajor >= 19` 而非 `=== 19` 为有意设计:双 root
插件自带 React,宿主后续升 20/21 时 ^18 存量插件继续放行,门禁不需随宿主
升级反复调整。`^17` 插件结构上同样安全,但按「保守放行、逐级豁免」暂不放行,
确有真实插件需求时再单独放开。决策注释见 runtime.tsx satisfiesPeerReact。

### 6.3 令牌完整性守卫固化(评审一次性核查 → 常驻门禁)

- 新增 `scripts/check-theme-tokens.mjs` 并接入 `npm run type-check`:
  ①悬空引用检查(@theme 内令牌引用的 var(--x) 必须在 tailwind.css
  :root/.dark、global.less、less/、skins/ 有定义——否则样式静默失效);
  ②令牌棘轮(theme-token-baseline.json,只增不减,删除需显式 --update);
  ③重复声明检查。自测覆盖:制造悬空引用 → fail;删除令牌 → fail;还原 → pass。
- **守卫首战即修复一个存量笔误**:`--color-colors-background-inverse-standard-foreground`
  在 v3 config 中引用了从未定义的 `--colors-background-inverse-standard-foreground`
  (同组 4 个兄弟条目均引用无前缀的 `--background-inverse-standard-foreground`);
  该令牌类在源码中零使用,已按同组意图修正引用并附注释。这是 v1:1 忠实翻译
  带过来的存量问题,非本升级引入的回归。

### 6.4 供应链存量事项(记录,不在本分支处理)

`.npmrc` registry 指向 npmmirror(第三方镜像)为既有配置;如需收紧供应链
信任,可评估官方 registry + 组织级代理,属独立任务。

### 6.5 其余评审结论(一次性,不设常态化守卫)

危险 API 零新增;动态类名无 rounded/shadow 拼接;`row-reverse × space-x`
组合不存在;codemod 误伤仅限注释掉的死代码;`rounded-3xs` 死键激活零使用。

## 7. 合并到 main 与 locale 损坏事故修复(2026-12-09)

### 7.1 合并

`feat/react19-tailwind4` 以 `--no-ff` 并入 main(合并点 `9e415d5`)。
合并期间 main 前进了一个 commit(file-share 切片 4,830f5d8),无冲突;
合并后补刀:main 侧新改动带入 2 处 `backdrop-blur-sm`,按分支同口径改
`-xs`(`4106ad3`)。

### 7.2 locale 损坏事故(合并验证时暴露的 main 存量问题)

**现象**:合并后 31 个测试失败。诊断(纯 main 830f5d8 worktree 对照)确认
**为 main 存量问题而非合并引入**:830f5d8 在实现 file-share 切片 4 时,
把 `src/locales/en.ts`(英文语言包)整包误替换为中文值——2051 个共享键值
en→zh 全量翻转、139 个新键以中文写入英文包、34 处键引号丢失(`us-east-1`、
`text&code` 等非法裸键)。英文用户将全量看到中文 UI,jest 侧 31 个依赖
英文文案的测试失败。该 commit 不含任何构建期拦截,静默入库。

**修复**(以 gitee.com/wustbd/ragflow 上游 en.ts 为权威英文值源,a3ae01d
旧版为兜底):
- 2051 个共享键:按上游/旧版逐键恢复英文值(多行反引号富文本、两行折行、
  转义反引号等多种形态分别处理,整块移植保留原始格式);
- 143 个上游同步新键:取上游英文值;agentui 特有键(skills/fileManager
  shareMembers*/kbConnection 等)按语义补译;
- 34 处丢失引号的键补回引号;`message.200~504` HTTP 状态码键按标准语义补译;
- `flow.sysPromptDefultValue` 系统提示词移植上游英文版(保留 agentui 键名
  含拼写笔误,避免破坏消费方);
- **不变量守卫**:新增 `scripts/check-locale-en.mjs`(en.ts 值不得含中文,
  zh.ts 才是中文包),接入 `npm run type-check`,防止同类事故再次静默入库。

### 7.3 修复后验证

| 项 | 结果 |
|---|---|
| `npm run type-check`(5 守卫 + tsc) | ✅ exit 0 |
| `npx jest`(135 套件 / 1228 测试) | ✅ **1228 全过**——含 main 侧 31 个存量失败一并修复 |
| `npm run build` | ✅ |
| en.ts 中文值扫描 | ✅ 0 |

### 7.4 交接说明(给 file-share 切片作者)

- en.ts 中 slice-4 新增的 `fileManager.shareMembers*` 4 键由本次修复按语义
  补译英文,若与原文有出入请以原意为准修订;
- 后续切片请勿整体覆盖 en.ts,英文值缺失时请在 en.ts 用英文新增键
  (守卫会拦截中文值入库)。

### 7.5 发版链路修复(2026-12-09)

v0.7.0 tag 推送后 webhook 未触发构建,排查定位与修复:

- 旧 gitee webhook 指向 `agentui-ci`(dev 分支 CI 任务):origin/dev 分支
  已删除、任务已禁用,且 Jenkins 权限调整后匿名 Build 被拒(403)——三重失效;
- 已将 gitee hook(id 2150742)回调地址改指 Multibranch 发版管线
  `agentui-release`,测试投递被 Jenkins 接受(自动触发链路恢复 ✅);
- Multibranch 重新索引:v0.7.0 与全部历史 tag 分支项正常,测试投递产生的
  `test_version` 杂散项已清理;
- v0.7.0 镜像本体经手动触发 `agentui-release/job/v0.7.0` 构建产出;
- 遗留:`agentui-ci` 保持禁用(dev CI,分支已删);下次发版起 tag 推送
  自动构建,无需人工触发。
