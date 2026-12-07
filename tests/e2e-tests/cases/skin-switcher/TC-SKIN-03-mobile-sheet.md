# TC-SKIN-03 移动端 bottom sheet

- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev 运行中；窄屏判定由 `useIsMobile()`（`matchMedia('(max-width: 767px)')`）提供
- 隔离声明：无业务数据
- 原生弹窗约定：无
- 取证手段：本机 Chrome + CDP `Emulation.setDeviceMetricsOverride`（390×844、DPR 2、mobile），真实媒体查询生效后渲染；`Page.startScreencast` 抓离场帧

## TC-SKIN-03-01 窄屏打开为底部抽屉

| 项 | 内容 |
| --- | --- |
| 目的 | 窄屏不再用贴边浮层，改为全宽底部抽屉 |
| 前置条件 | 视口宽度 390px（<768px），面板未打开 |
| 测试数据 | — |
| 优先级 | P0 |
| 关联手册 | §3.7 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击外观入口 | 面板从屏幕底部滑出，横跨整宽并贴底 | skinmenu_mobile_sheet.jpg |
| 2 | 观察抽屉头部 | 顶部抓手条 + "外观"标题，右上角关闭按钮，抽屉外为遮罩 | skinmenu_mobile_sheet.jpg |
| 3 | 观察内容 | 明暗三档分段 + 两列皮肤网格 + 底部状态栏，与桌面一致 | skinmenu_mobile_sheet.jpg |
| 4 | 观察底部留白 | 预留安全区内边距 `max(1.5rem, env(safe-area-inset-bottom))` | skinmenu_mobile_sheet_metrics.json |

> 实拍几何：`skinmenu_mobile_sheet_metrics.json` 记录 `viewport 390×844`、`isMobileMatched=true`、抽屉 `top=482 / bottom=844 / 距底 0`、`paddingBottom=24px`、`modeSegments=[Light, Dark, System]`、`hasGrabber=true`。
> 机器证据：`skin-menu.test.tsx`「移动端用底部 Sheet」断言模态（`body.pointer-events=none`）且含 `radiogroup` 与标题 `Appearance`。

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
| 1 | 将指针移到 Ocean 卡片 | 整页切换为 Ocean 配色；状态栏显示"Previewing Ocean" | skinmenu_mobile_hover_preview.jpg |
| 2 | 点击 Ocean 卡片 | 抽屉保持打开，Ocean 变为选中态 | 见执行记录 |
| 3 | 内容超过 85vh 时上下滑动 | 抽屉内滚动（`max-h-[85vh] overflow-y-auto`），遮罩不跟随滚动 | 见 03-01 几何数据 |
| 4 | 按 Esc 或点关闭按钮 | 抽屉关闭 | skinmenu_close_timeline.json |

## TC-SKIN-03-03 宽屏对照：回到 Popover

| 项 | 内容 |
| --- | --- |
| 目的 | 宽屏不误用抽屉载体 |
| 前置条件 | 视口 960px 与 800px；`?path=/story/components-skinpicker-skinmenu--icon-trigger` |
| 测试数据 | — |
| 优先级 | P0 |
| 关联手册 | §1、§3.1 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击入口 | 出现定宽 320px 的浮层（非全宽抽屉），无遮罩 | skinmenu_panel_opened.jpg |
| 2 | 视口缩到 800px（仍 >768px）后点击入口 | 仍是浮层载体，不切换为抽屉 | skinmenu_narrow_screen_panel.jpg |

> 机器证据：`skin-menu.test.tsx`「桌面用 Popover」断言非模态且含 `radiogroup`；载体切换由 `useIsMobile` 的断点决定。

## TC-SKIN-03-04 关闭退场期间不残留"预览中"

| 项 | 内容 |
| --- | --- |
| 目的 | 抽屉离场动画（300ms）期间，状态条必须已回到提示文案，不能继续自称预览中 |
| 前置条件 | 承接 03-02 第 1 步（状态条为"Previewing Ocean"） |
| 测试数据 | Ocean |
| 优先级 | P0 |
| 关联手册 | §3.4、§4（预览过程中关闭面板） |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 状态条显示"Previewing Ocean"时按 Esc | 面板开始下滑离场，状态条立即回到"悬停卡片可预览" | skinmenu_close_timeline.json |
| 2 | 观察离场 0–150ms 的逐帧画面 | 面板仍在屏幕内下滑，但状态条已无"预览中"字样、卡片无预览描边 | close-frames/frame_00_000ms.jpg … frame_08_150ms.jpg |
| 3 | 观察配色 | 立即回到已提交皮肤（Default），无 Ocean 残留 | skinmenu_close_timeline.json |

> 逐帧证据：`Page.startScreencast` 共抓 28 帧，其中 0/17/33/50/67/83/100/117/150ms 九帧落盘；rAF 采样 24 点，`firstClearedAtMs=5`（<150ms），此后 20 个采样点 `data-state=closed` 但状态条文案已为提示语；`skin` 属性在 14ms 时已由 `ocean` 回到 `null`（Default）。
> 静帧对照：`skinmenu_mobile_close_120ms.jpg`（关闭后约 120ms，面板已下滑过半，无预览残留）。
