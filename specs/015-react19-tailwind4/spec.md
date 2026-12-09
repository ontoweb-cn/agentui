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
- `check-plugin-tailwind-drift.mjs` 重写:宿主侧从「解析 v3 config 键」
  改为「提取 tailwind.css 令牌生成块(@theme/@keyframes/@utility)引用的
  变量名」;插件侧补齐 rgb(var())/hsl(var()) 嵌套形态盲区;双方注释剥离。
  对比口径改为**变量名集合**——同一份拷贝在 v3/v4 形态下引用的变量名天然
  一致,两侧格式可不对称。自测:以 HEAD 的旧 config 伪装插件侧 → 零漂移。
- 已知存量漂移(非本升级引入,旧脚本同样 exit 1):cognitive-wargame 插件仓
  的 config 拷贝落后于宿主(缺 --colors-* 语义别名 9 项、--trae-error 系列、
  字体别名仍用 --trae-font-* 旧名等)。需在插件仓重新拷贝同步,超出本分支
  范围。

## 4. 验证记录

| 项 | 结果 |
|---|---|
| `npm run type-check`(3 守卫 + tsc) | ✅ exit 0 |
| `npx jest`(135 套件 / 1225 测试 / 2 快照) | ✅ 全过,快照零变化 |
| `npm run lint`(eslint + oxlint) | ✅ 0 错误(9 条存量 oxlint 警告) |
| `npm run build`(vite production) | ✅ 39s |
| CSS 值对比 v3 基线 | ✅ rounded-md/sm/2xs/trae-md、shadow-xs(=旧 shadow-sm 0 1px 2px 5%)、border-0.5(0.5px 原生)、text-trae-*(含行高)、animate-in(tw-animate-css)、scrollbar-thin 逐项一致 |
| `npm run build:canvas-plugin` | ✅ |
| 浏览器冒烟(dev) | ✅ 首页/侧栏/头部完整渲染;外观菜单 4 皮肤 × 明暗切换实测(Ocean 深海蓝 #080d16、TGC 暖白 #faf9f6 + 墨绿,变量取值正确) |
| Storybook 冒烟 | ✅ 9.1.17 启动,96 stories 索引正常,story 渲染带样式 |
| engines | node 22.23.5 本地通过;⚠️ Dockerfile 的 node:20-alpine 需 ≥20.19(镜像 patch 版本待部署侧确认,已另行提示) |

## 5. 已知行为差异与后续事项

1. **v4 preflight 差异**:button 默认 cursor 由 pointer 改为 default、
   placeholder 颜色变化等——冒烟未见问题,视觉回归(Chromatic)建议合并前
   跑一轮全量基线。
2. **space-x/y 底层选择器变化**(~520 处):标准 JSX 列表行为等价;极端场景
   (列表项间插入裸文本节点)与 v3 有差异,视觉回归覆盖。
3. **存量 shadow-xs(15)/outline-hidden(3) 激活**:v3 下是死类名(v4 时代
   shadcn 组件拷贝),v4 下按设计生效,冒烟正常。
4. **cognitive-wargame 插件仓**需重新拷贝 tailwind 令牌(见 3.3 存量漂移);
   后续该仓迁移 v4 时,drift 脚本已支持其 CSS 形态(检测到 @theme 自动切换)。
5. 后续可选:zustand 5 / react-i18next 15 官方 peer 对齐、ESLint 8 → 9
   flat config、`@theme inline` 中 `--radius` 档位与 v4 默认值进一步归一。
