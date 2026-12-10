# 导航与页面框架（mobile-shell）· 调研笔记

> 模块：`mobile-shell`（落实移动端适配方案阶段一「整体壳层」）
> 日期：2026-12-10 · 步骤 1 产物
> 上游：本轮分析结论（见项目记忆 `agentui-mobile-adaptation-analysis`）；用户已定 4 项决策——一级导航用抽屉、二级导航短菜单用页签/长菜单用抽屉、桌面端搜索框收成图标（抽屉断点保持 1024px）、重型页面只做「建议在桌面端使用」提示
> 基线：`main` @ `cf3e901`；实现在独立 worktree 的 `feat/mobile-shell` 分支上进行

---

## 1. 范围与目标

本轮只做**壳层**：顶栏、二级导航、三个核心页面壳（聊天页 / 知识库详情页 / 用户设置页）、全局基础（安全区）。目标：任何屏宽下一级与二级菜单都带文字可见、两次点击内可达；1280px 及以上除搜索框由输入框变为图标外无差异。

页面内部内容（表格、表单、悬停操作、弹层宽度）、管理后台、登录页、重型页面提示，属阶段二，不在本轮。

## 2. 机制定位（前端组件树）

| 关注点 | 位置 | 事实 |
|---|---|---|
| 应用壳 | `src/layouts/root-layout.tsx` | `grid-rows-[auto_1fr]`：`Header` + `<main class="size-full overflow-hidden">`；聊天页自己再包一层 `RootLayoutContainer`（`src/pages/next-chats/chat/index.tsx:321`） |
| 顶栏 | `src/layouts/components/header.tsx` | 三列网格 `auto minmax(0,1fr) auto`，`md:` 起 `1fr auto 1fr gap-8`（L75-78）；左 logo（字标 `sm:inline`），中 `GlobalNavbar`，右搜索框（`hidden md:block w-[220px]`，L102）+ 服务状态 + 语言 + 外观 + 头像 |
| 一级菜单数据 | `src/layouts/components/global-navbar.tsx` | `useNavMenu()`（L44-94）：首页 + 各 feature manifest 的 `collectNav()`，按 feature / 服务 / 能力过滤；当前项取最长前缀（L103-117，两个分支各写一份） |
| 导航条 | 同上 L127-128、L193-194 | `nav.w-full.min-w-0.overflow-x-auto` + `ul.w-max`：放不下时横向滚动，无渐隐、无自动滚动 |
| 搜索框 | `src/layouts/components/global-search.tsx` | 界面外壳，`onChange` 只透传（L25 注释）；`hidden md:block`，窄屏没有入口 |
| 二级导航壳 | `src/layouts/components/hub-layout.tsx` | `grid-cols-[4rem_minmax(0,1fr)]`，`md:` 起 303px 可折叠侧栏；折叠按钮 `hidden md:inline-flex`（L106、L127），标签 `hidden md:inline`（L193、L221），分组标题 `hidden md:block`（L165） |
| HubLayout 使用方 | 首页 `src/pages/home/index.tsx`、任务 `src/ee/pages/tasks/index.tsx`、知识 `src/pages/knowledge/index.tsx`、门户 `src/pages/portal/index.tsx`、开发 `src/ee/features/data/layout.tsx`、系统 `src/ee/features/system/system-layout.tsx`、资源 `src/ee/features/aihub/pages/hub/index.tsx` | 菜单 2～16 项；开发专区分组，其余扁平 |
| 用户设置壳 | `src/pages/user-setting/index.tsx` + `sidebar/index.tsx` | 与 HubLayout 同款网格与断点写法，自带头部（头像/邮箱）与底部（退出登录） |
| 聊天页壳 | `src/pages/next-chats/chat/index.tsx`、`sessions.tsx`、`app-settings/chat-settings.tsx:201`、`workspace/workspace-panel.tsx:117` | 三栏：会话栏 `w-[296px]`（状态在 `Sessions` 内，默认展开，L52）、聊天卡片 `flex-1 min-w-0`、右槽位设置或工作区 `w-[440px]`（互斥，`index.tsx:63-73`） |
| 知识库详情壳 | `src/pages/dataset/index.tsx` + `sidebar/index.tsx` | `grid-cols-[auto_1fr]` + `aside.w-64`（L79），5～6 个扁平子页入口，无断点处理 |
| 窄屏判断 | `src/components/hooks/use-mobile.tsx` | `useIsMobile()`：`max-width: 767px`，首帧同步求值；目前只有皮肤菜单使用 |
| 可参考的既有做法 | `src/ee/features/models/center/components/model-center-sidebar.tsx:132` | `ModelCenterMobileSectionNav`：`md:hidden` 的横向页签条 |
| 根尺寸 | `src/global.less:27-36`、`index.html:9` | `html/body/#root` 已用 `100dvh`；viewport meta 没有 `viewport-fit=cover` |

## 3. 基线事实（改动前，真实浏览器实测）

构建 `cf3e901`，桩数据开启全部 feature（一级菜单 7 项共 624px）。

| 屏宽 | 导航可见宽度 | 完整可见的一级菜单 |
|---|---|---|
| 320 | 48px | 0 |
| 360 | 88px | 0 |
| 390 | 118px | 1 |
| 767 | 315px | 3 |
| 768 | 40px | 0 |
| 1024 | 296px | 3 |
| 1280 | 552px | 6 |
| 1366 | 624px | 7 |

- 导航可见宽度 = 屏宽 − 272px（logo 40 + 右侧操作区 176 + 内边距 40 + 列间距 16）。触摸横滑能滚动，但下一项被切到看不见。
- 768px 起顶栏换列并显示 220px 搜索框与字标，所以比 767px 更窄。
- 所有侧栏在 768px 以下都是 64px 图标栏且不能展开；门户 16 个无文字图标竖向溢出。
- 聊天页 390px 下聊天卡片宽约 84px；两个右侧面板各 440px。
- Tailwind v4 把悬停样式包在 `@media (hover: hover)` 里（构建产物已确认）。

## 4. 运行环境（真实运行库）

| 层 | 事实 |
|---|---|
| 构建 | `NODE_OPTIONS=--max-old-space-size=4096 npx vite build --mode production --outDir .tmp/<目录>`；本机约 3.5～13.5 分钟（与其它重活并行时内存吃紧，必须单独跑） |
| 本地运行 | 零依赖 node 静态服务托管构建产物，同进程应答 `/api/bff/*` 桩接口；登录态 `/?auth=<任意串>` |
| 浏览器自动化 | Windows 侧 Chrome 158（`--headless=new`）+ DevTools 协议；触摸用 `Input.dispatchTouchEvent` 序列（`synthesizeScrollGesture` 在无头下不滚动） |
| 桩数据注意 | 门户页 `/uid/api/me` 的响应体必须是 `Me` 对象（`{person, org_code, permissions, scopes, pii, bound}`），不能是数组 |
| 生产链路 | tag → Jenkins → Harbor → ArgoCD（见项目记忆 `agentui-release-chain`）；本轮不改版本号、不提交、不触发发布，以「本地产物 + served 反查」作为运行库验证 |

## 5. 校验链路

| 脚本 / 命令 | 作用 | 本轮关系 |
|---|---|---|
| `node tests/e2e-tests/fixtures/mobile-shell/run.mjs` | 界面用例（9 组） | 主验收 |
| `npx tsc --noEmit` | 类型 | — |
| `npm run lint` | eslint + oxlint | 改动文件零错误 |
| `CI=1 npx jest --silent --forceExit` | 全量单测 | `root-layout`、`global-navbar`、chat 设置与工作区套件需保持通过 |
| `git diff --stat cf3e901 -- src/components/ui` | 锁定目录 | 必须为空 |

## 6. 约束与风险

1. `src/components/ui/` 锁定：抽屉用现成的 `Sheet`（`side="left"`）加 `className` 覆盖宽度，不改原语。
2. 1280px 及以上外观不变：顶栏只动搜索入口；侧栏只加 `hidden md:flex` 一类的断点类，桌面规则不动。
3. 聊天页 `Sessions` 的展开状态要提到页面层（窄屏下把「会话」按钮放进卡片标题栏）；既有测试依赖 `chat-detail-sessions-open/close` 两个 test id，保留。
4. 两个既有 jest（`root-layout.test.tsx`、`global-navbar.test.tsx`）锁定「顶栏 + 内联导航」结构：jsdom 没有 `matchMedia`，`useIsMobile()` 按桌面处理，内联导航仍会渲染；搜索入口的 `global-search` test id 保留。
5. 工作目录可能有并行会话：实现放在独立 worktree（`agentui-wt-mobile`，`node_modules` 软链到主目录），主目录不动。
6. 像素回归只在同一台机器、同一视口、同一桩数据下可比。

## 7. 设计决策（目标口径摘要，详见手册与 spec）

| 议题 | 取舍 |
|---|---|
| 顶栏断点 | `lg`（1024px）。实测内联导航 + 右侧操作区 + logo 在 1024px 放得下；再低就必须换形态 |
| 搜索入口 | 所有宽度收成图标按钮，点击展开/收起输入框；`⌘K` 仍可聚焦 |
| 字标 | `xl`（1280px）起显示，给导航让出空间 |
| 二级导航规则 | 菜单 ≤6 项且无分组 → 页签条；有分组或更多 → 标题栏 + 菜单抽屉。规则在 HubLayout 内部判定，7 个使用方不改调用 |
| 用户设置 | 复用同一套页签条/抽屉组件；抽屉底部保留帮助与退出登录 |
| 聊天页 | 窄屏会话栏 = 默认关闭的覆盖式抽屉，入口在卡片标题栏；设置/工作区面板窄屏全屏覆盖，互斥逻辑不动 |
| 知识库详情 | 窄屏：名称行 + 页签条（复用） |
| 安全区 | viewport 加 `viewport-fit=cover`；顶栏顶部按 `env(safe-area-inset-top)` 留白 |
