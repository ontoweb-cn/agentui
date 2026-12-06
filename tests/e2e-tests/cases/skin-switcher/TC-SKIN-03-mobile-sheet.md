# TC-SKIN-03 移动端 bottom sheet

- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev 运行中；窄屏判定由 `useIsMobile()`（`matchMedia('(max-width: 767px)')`）提供
- 隔离声明：无业务数据
- 原生弹窗约定：无
- R6 现状口径：**浏览器自动化无法把窗口视口调到 <768px**（`window.resizeTo` 被拦、工具无 `browser_resize`），且 Storybook 未装 viewport addon；本组 03-01/03-02 以 jsdom 单测（mock `useIsMobile`）为证据，03-03（宽屏对照）以 Storybook 实拍为证据

## TC-SKIN-03-01 窄屏打开为底部抽屉

| 项 | 内容 |
| --- | --- |
| 目的 | 窄屏不再用贴边浮层，改为全宽底部抽屉 |
| 前置条件 | 视口宽度 <768px |
| 测试数据 | — |
| 优先级 | P0 |
| 关联手册 | §3.7 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击外观入口 | 面板从屏幕底部滑出，横跨整宽，贴底（`bottom-0`） | 受限：无实拍（见 R6） |
| 2 | 观察抽屉头部 | 顶部抓手条 + "外观"标题，右上角关闭按钮，抽屉外为遮罩 | 受限：无实拍（见 R6） |
| 3 | 观察内容 | 明暗分段 + 两列皮肤网格 + 底部状态栏，与桌面一致 | 受限：无实拍（见 R6） |
| 4 | 观察底部留白 | 预留安全区内边距（`env(safe-area-inset-bottom)`） | 受限：无实拍（见 R6） |

> 机器证据：`skin-menu.test.tsx`「移动端用底部 Sheet」断言 `role="dialog"` 元素 class 含 `bottom-0`、内含 `radiogroup` 与标题 `Appearance`。

## TC-SKIN-03-02 抽屉内操作与滚动

| 项 | 内容 |
| --- | --- |
| 目的 | 抽屉内可切换皮肤/明暗，选中后不自动关闭，超高可滚动 |
| 前置条件 | 承接 03-01 |
| 测试数据 | Ocean |
| 优先级 | P1 |
| 关联手册 | §3.7 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击 Ocean 卡片 | 抽屉保持打开，Ocean 变为选中态 | 受限：无实拍（见 R6） |
| 2 | 内容超过 85vh 时上下滑动 | 抽屉内滚动，遮罩不跟随滚动 | 受限：无实拍（见 R6） |
| 3 | 按 Esc 或点关闭按钮 | 抽屉关闭 | 受限：无实拍（见 R6） |

## TC-SKIN-03-03 宽屏对照：回到 Popover

| 项 | 内容 |
| --- | --- |
| 目的 | 宽屏不误用抽屉载体 |
| 前置条件 | 视口 960px；`?path=/story/components-skinpicker-skinmenu--icon-trigger` |
| 测试数据 | — |
| 优先级 | P0 |
| 关联手册 | §1、§3.1 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击入口 | 出现定宽 320px 的浮层（非全宽抽屉），无遮罩 | skinmenu_panel_opened.jpg |
| 2 | 观察定位 | 浮层靠近入口按钮，带边距 | skinmenu_panel_opened.jpg |

> 机器证据：`skin-menu.test.tsx`「桌面用 Popover」断言 dialog class 含 `w-[320px]` 且不含 `bottom-0`。
