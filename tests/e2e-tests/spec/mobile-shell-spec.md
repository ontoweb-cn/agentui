# 导航与页面框架 · 实施与修复方案（Spec）

> 模块：`mobile-shell` · 2026-12-10 · 批准门产物
> 上游：调研 [outline/mobile-shell-research.md](../outline/mobile-shell-research.md) · 大纲 [outline/mobile-shell.md](../outline/mobile-shell.md) · 手册 [docs/mobile-shell-manual.md](../../../docs/mobile-shell-manual.md)
> 授权状态：用户已就 4 项决策给出「按推荐意见来」并下达「调用九步交付技能开始逐项实施」，视为**预先授权**；本 spec 作为留痕，不阻塞后续步骤（九步法批准门规则）。

---

## 1. 基线执行结果（步骤 5）

构建 `main` @ `cf3e901`。合计 **PASS 6 / FAIL 36**，逐项见大纲 §4。

## 2. 缺陷清单

| # | 缺陷 | 严重度 | 依据 |
|---|---|---|---|
| F-01 | 手机上顶栏导航被挤压：390px 只显示「首页」，360px 下「首页」也被裁；没有别的入口 | **P0**（用户反馈的原问题） | TC-MS-02-01/07 |
| F-02 | 顶栏导航在 1024～1280px 不完整（1024px 3/7、1280px 6/7）；英文界面 1024px 只有 2/7 且当前项被裁 | **P0** | TC-MS-01-01/02/06 |
| F-03 | 所有二级侧栏在手机上是 64px 的无文字图标栏且不能展开；门户 16 个图标竖向溢出 | **P0** | TC-MS-03、TC-MS-04 |
| F-04 | 聊天页在手机上聊天卡片只有 84px；会话列表常驻；设置与工作区面板各 440px 挤占聊天区 | **P0** | TC-MS-05 |
| F-05 | 用户设置页在手机上是 10～11 个无文字图标 | P1 | TC-MS-04-04 |
| F-06 | 知识库详情页 256px 侧栏恒显示 | P1 | TC-MS-06-01 |
| F-07 | 搜索输入框：宽屏占 220px（加剧 F-02），窄屏没有入口 | P1 | TC-MS-01-04 |
| F-08 | 顶栏按钮点击区只有 32px | P1 | TC-MS-02-08 |
| F-09 | 字标从 640px 起就显示，挤占导航 | P2 | TC-MS-01-02（基线 1280px 字标可见但导航不全） |
| F-10 | viewport 没有 `viewport-fit=cover`，顶栏没有安全区内边距 | P2 | TC-MS-08-01 |

## 3. 修复方案

| 缺陷 | 落点 | 做法 |
|---|---|---|
| F-01 | `src/layouts/components/header.tsx`<br>`src/layouts/components/app-menu-drawer.tsx`（新增） | 1024px 以下顶栏只留「菜单」按钮、logo、头像；菜单按钮打开左侧抽屉（现成 `Sheet`，`side="left"`），抽屉内依次是一级菜单、语言、外观、服务状态、用户设置入口；选中、点遮罩、Esc 关闭，路由变化自动关闭，关闭后焦点回到菜单按钮 |
| F-02 | `header.tsx`<br>`src/layouts/components/global-navbar.tsx` | 一级导航在 `lg` 及以上内联；搜索入口改图标（见 F-07）、字标推迟到 `xl`；导航溢出时可横向滑动，两端渐隐，当前项自动滚入视野 |
| F-01/F-02 数据同源 | `src/layouts/components/use-nav-menu.ts`（新增） | 把 `useNavMenu()` 与「当前项最长前缀」计算从 `global-navbar.tsx` 抽出，桌面导航与抽屉共用；两个渲染分支各写一份的当前项计算合并为一处 |
| F-03 | `src/layouts/components/mobile-nav.tsx`（新增）<br>`src/layouts/components/hub-layout.tsx` | HubLayout 在 768px 以下按规则切换：菜单不超过 6 项且无分组 → 顶部页签条（图标 + 文字，可横滑，当前项自动滚入）；有分组或更多 → 标题栏 + 「菜单」按钮 + 抽屉（带分组标题与计数徽标）。7 个使用方不改调用 |
| F-05 | `src/pages/user-setting/index.tsx`<br>`src/pages/user-setting/sidebar/index.tsx` | 复用同一套组件：手机上标题栏（头像 + 「设置」+ 菜单按钮）与抽屉，抽屉底部保留帮助与退出登录 |
| F-04 | `src/pages/next-chats/chat/index.tsx`<br>`sessions.tsx`<br>`app-settings/chat-settings.tsx`<br>`workspace/workspace-panel.tsx` | 会话栏展开状态提到页面层：手机上默认关闭，卡片标题栏左侧加「会话」按钮，打开为覆盖式抽屉（带遮罩）；选中会话即关闭。设置与工作区面板在手机上改为全屏覆盖层，互斥逻辑与原有 test id 不变 |
| F-06 | `src/pages/dataset/index.tsx`<br>`src/pages/dataset/sidebar/index.tsx` | 手机上侧栏换成「头像 + 名称」行与页签条（复用），768px 及以上原样 |
| F-07 | `src/layouts/components/global-search.tsx`<br>`header.tsx` | 所有屏宽下入口都是图标按钮，点击展开 / 收起输入框；Ctrl+K 展开并聚焦；`global-search` test id 保留 |
| F-08 | `header.tsx` | 手机顶栏按钮（菜单按钮、头像）点击区做成 44×44，视觉尺寸不变 |
| F-09 | `header.tsx` | 字标 `sm:inline` → `xl:inline` |
| F-10 | `index.html`<br>`header.tsx` | viewport 加 `viewport-fit=cover`；顶栏顶部内边距取 `max(0.75rem, env(safe-area-inset-top))` |
| 测试 | `src/layouts/root-layout.test.tsx`<br>`src/layouts/components/global-search.test.tsx`<br>`src/layouts/components/global-navbar.test.tsx`<br>新增 `__tests__/hub-layout.test.tsx`、`__tests__/mobile-nav.test.tsx`、`components/hooks/__tests__/use-media-query.test.ts`、`next-chats/chat/sessions.test.tsx` | 既有两套随结构调整断言；新增用例锁「窄屏出菜单按钮与页签 / 抽屉、宽屏不变」，以及回归中抓到的三处问题（导航项不带实心底色、会话抽屉焦点不落在带提示的按钮上、有邀请才有铃铛） |
| 文案 | `src/locales/zh.ts`、`en.ts` | 新增 `header.menu`（菜单 / Menu）、`header.language`（语言 / Language）；其余复用既有词条（`chat.conversations`、`setting.help`、`setting.logout` 等） |

### 取舍说明

1. **顶栏断点取 1024px 而不是 768px**：实测内联导航（624px）+ 右侧操作区（去掉搜索框后约 176px）+ logo 在 1024px 放得下；再窄就必须换形态。768～1023px 的二级侧栏保持左侧栏不变，内容区仍有 465px 以上。
2. **搜索框在所有宽度都收成图标**（用户决策）：这是 1280px 以上唯一的外观变化；输入框仍是界面外壳，将来接入搜索逻辑时在此处展开。
3. **二级导航用混合规则**（用户决策）：首页、任务这类 2～5 项的菜单用抽屉反而多一步；门户、开发这类长菜单或分组菜单用页签条放不下。阈值 6 项是按现有 7 个使用方的菜单规模取的，不是行业标准。
4. **聊天页会话栏状态提到页面层**：否则手机上没法把「会话」按钮放进卡片标题栏。桌面默认展开、可收起的行为不变。
5. **知识库详情页只做壳**：页面内容的 `min-w-[880px]`、`w-[768px]` 等固定宽度属阶段二，本轮只保证侧栏不再占位。
6. **不碰 `src/components/ui/`**（锁定目录）：抽屉用现成 `Sheet` 加 `className` 覆盖宽度。
7. **安全区只做顶栏顶部**：底部输入框（聊天编辑器）的安全区留到阶段二「聊天内容」批次一起处理。
8. **不提交、不推送、不发版**：改动留在 `feat/mobile-shell` 工作区，以本地产物作为运行库验证。

实施中补充的取舍（不是用户决策，供评审时确认）：

9. **系统页在手机上用抽屉**：它的 3 个专区在代码里同属一个分组，按决策②的规则（有分组就用抽屉）走抽屉。手册初稿曾把系统页写进页签页，已更正。中途试过「只有一个分组视同不分组」，结果开发页（同样单组，5 项）的 5 个页签在 390px 下放不下，已回退。
10. **桌面一级导航居中**：搜索框收成图标后右侧操作区窄了约 220px，原先被它挤偏约 48px 的导航回到正中。这是决策③的直接结果，属于预期变化，桌面回归里改用「导航居中」的几何约束来约束它。
11. **桌面侧栏的导航项由按钮改为链接**：共用一个导航项组件后，站内导航统一渲染为 `<a>`。外观与点击行为不变（位置尺寸逐项一致）；多了「中键 / 右键在新标签页打开」，少了「空格键触发」。如果希望桌面保持按钮，只需在共用组件里按使用处区分。
12. **窄屏不提供搜索入口**：搜索框目前只是界面外壳、没有接入搜索功能，768px 以下原本也不显示；抽屉里没有加。
13. **窄屏顶栏保留铃铛**：有未处理的团队邀请时，顶栏在头像左侧显示铃铛（44×44 点击区）。这一点初稿遗漏，评审时补上。

## 4. 验收口径

- 界面回归：`node tests/e2e-tests/fixtures/mobile-shell/run.mjs --dist <改动后产物> --baseline-dist <改动前产物> --label final` → 48 个验证点（45 个浏览器界面点 + 3 个静态门禁；加 `--with-gates` 时含 jest 共 49 个）+ 8 个桌面回归全部 PASS，合计 56。
- 门禁：`tsc --noEmit` 通过；改动文件 eslint / oxlint 零错误；全量 jest 通过；`git diff --stat cf3e901 -- src/components/ui` 为空。
- 构建：按 Dockerfile 的口径构建成功（`VITE_BUILD_SOURCEMAP=false VITE_MINIFY=esbuild`，约 41 秒）；产物能搜到 `app-menu-button`、`-mobile-tabs`，`index.html` 含 `viewport-fit=cover`。
- 桌面回归的判定在实施中收紧过一次，见 [TC-MS-07](../cases/mobile-shell/TC-MS-07-desktop-regression.md)：顶栏以下变化不超过 0.02%（截图前禁用动画），并比对顶栏与侧栏的几何。
- 三方一致：手册条目 ↔ 用例验证点 ↔ 实测结果逐条对得上。

## 5. 回退方案

整体回退：还原 `index.html`、`src/layouts/`、`src/pages/user-setting/{index.tsx,sidebar/index.tsx}`、`src/pages/next-chats/chat/{index.tsx,sessions.tsx,app-settings/chat-settings.tsx,workspace/workspace-panel.tsx}`、`src/pages/dataset/{index.tsx,sidebar/index.tsx}`、`src/locales/{zh,en}.ts` 与相关测试，并删除 `app-menu-drawer.tsx`、`mobile-nav.tsx`、`use-nav-menu.ts`。顶栏、二级导航、聊天页、知识库详情页四组改动互不依赖，可单独回退。

## 6. 遗留（不在本轮）

- 页面内部内容：表格、表单、悬停才出现的操作、弹层宽度等（阶段二；知识库详情页各子页已处理，见 [mobile-pages-spec](./mobile-pages-spec.md)）。
- 管理后台、登录页、安装向导。
- 聊天页「多模型」调试页（三栏并排、`h-[100vh]`）。
- 智能体模板页、记忆页、搜索页等页面内的固定侧栏；模型中心自己的窄屏导航。
- 底部安全区（聊天编辑器）；真机（iOS Safari、微信）验证。
