# TC-UI / TC-RT：品牌元素真实 UI + 卡片三态 + 回归

组头：截图目录 `results/tgc-brand-portal/`｜前置：vite dev :9391（缺省）与第二 tgc 实例｜R3/R5：无业务数据写入｜原生弹窗：无。

## TC-UI-01 登录页·缺省品牌（真实 UI）

| # | 操作（UI） | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 浏览器打开 `http://localhost:9391/login-next` | 登录页渲染；产品名=Intellect；大标题=INTELLECT AGENT HARNESS；logo=根 logo-96.png | `TC-UI-01-login-default.png` |

## TC-UI-02 登录页·品牌化实例（真实 UI）

前置夹具：品牌包 assets 临时拷入 `public/brand/tgc/`（用例末删除）；第二 dev 实例以品牌 env 启动（端口自动递增，用日志确认）。

| # | 操作（UI） | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 打开 `http://localhost:<tgc端口>/login-next` | 产品名=AI中台；大标题=三峡职大AI中台（中文 locale）；logo=brand/tgc/logo.png（校徽） | `TC-UI-02-login-tgc.png` |
| 2 | 浏览器标签 title | 「AI中台 · 湖北三峡职业技术大学」（brandAppName · brandUniversity） | 同截图地址栏/取证 |
| 3 | 清理 | 杀第二实例；`rm -rf public/brand/tgc` | — |

## TC-UI-03 门户入口卡片三态（组件级渲染验证）

> 受限代偿（R6-1）：门户内页需登录态，以 RTL 组件级渲染锁定卡三态 DOM 断言。
> 用例即交付代码：`src/ee/features/tgc-aihub/pages/__tests__/launcher.test.tsx`。

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | 品牌构建模拟（withEnv VITE_BRAND=tgc）渲染开发中心 launcher | 三张卡：我的应用/对话应用（门户内）、数据集/团队（跳转）→ chip 文案与 data-kind 正确 | jest 断言输出 |
| 2 | 同上渲染应用中心（intellect-auth=false） | idpApps 渲染为锁定卡：`data-locked="1"`、`aria-disabled`、chip「未开通」；点击触发 toast 文案且**不导航** | 同上 |
| 3 | features 加载中（resolved=false） | feature 声明入口不渲染（防闪烁） | 同上 |
| 4 | 缺省品牌（VITE_BRAND 未设） | 原 outline Button 形态；feature-off 入口不渲染（fail-closed 原行为） | 同上 |

## TC-UI-04 门户壳层（受限）

R6-1：需登录态。代偿：aihub-topbar 结构/条件渲染代码审查 + nav.ts 单测（feature-registry 992/993 用例）+ 构建产物 CSS 钩子检查（`.hub-san`、`.tgc-tab-active` 在 theme chunk）。

## TC-RT 回归（步骤⑧）

| # | 操作 | 预期 |
|---|---|---|
| 1 | `npm run type-check` | 4 段全绿（含色令牌棘轮 baseline 298） |
| 2 | `npx jest --coverage=false` | 93+ 套件全绿 |
| 3 | eslint 变更文件 | 0 违规 |
| 4 | TC-BP-01/02 复跑 | 形态判据全过 |

> 回归修订 2026-12-10：TC-UI-02 步骤 2 的 docTitle 期望值修正——登录页属主 SPA 入口，
> 「AI中台 · 校名」组合标题仅由 aihub 入口 portal-app 设置；登录页标签标题=html 注入的
> VITE_BRAND_APP_NAME（「AI中台」），实测符合。aihub 入口 docTitle 组合逻辑由
> portal-app 单元级保障（brand.ts jest 用例）+ 生产形态重定向行为验证代偿。

> 执行结果 2026-12-10：TC-UI-01/02 实测通过（截图见 results/）；TC-UI-03 组件级 5/5 通过；
> TC-UI-04 受限（R6-1 无登录态）——代偿证据：feature-registry jest 用例、构建 theme chunk
> 含 .hub-san/.tgc-tab-active 钩子、生产形态未登录深链正确重定向登录页（9397 静态服务实测）。
