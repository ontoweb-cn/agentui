# TC-SKIN-02 hover 实时预览

- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev 运行中；`SkinMenu` 使用真实 `ThemeProvider` 与真实皮肤 CSS
- 隔离声明：预览**不应**写入 localStorage、**不应**发出 `themechange`——这是本组的核心断言
- 原生弹窗约定：无
- R6 现状口径：桌面视口 960×760（DPR 2）实拍；移动端悬停预览见 TC-SKIN-03-02；预览色差在深色底色下较小，配色以整页色相变化 + 卡片描边共同判定

## TC-SKIN-02-01 悬停预览生效

| 项 | 内容 |
| --- | --- |
| 目的 | 鼠标悬停可预览未选中皮肤的配色 |
| 前置条件 | `?path=/story/components-skinpicker-skinmenu--icon-trigger`，面板已打开，当前皮肤 Default |
| 测试数据 | Ocean |
| 优先级 | P0 |
| 关联手册 | §3.4 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 将鼠标移到 Ocean 卡片上（不点击） | 整页配色变为 Ocean 深色基调；Ocean 卡片出现虚线描边并显示"预览中"标记 | skinmenu_hover_ocean_live.jpg |
| 2 | 观察选中标记 | Ocean 仍**未**出现对勾，Default 仍为选中态 | skinmenu_hover_ocean_live.jpg |
| 3 | 观察面板底部状态栏 | 由"悬停卡片可预览"变为"预览中 Ocean" | skinmenu_preview_statusbar.jpg |

## TC-SKIN-02-02 移开还原

| 项 | 内容 |
| --- | --- |
| 目的 | 预览是临时态，移开即回到已选皮肤 |
| 前置条件 | 承接 02-01 |
| 测试数据 | — |
| 优先级 | P0 |
| 关联手册 | §3.4 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 鼠标移出 Ocean 卡片 | 整页配色回到 Default；Ocean 描边消失 | skinmenu_hover_restored.jpg |
| 2 | 对比 02-01 与 02-02 两张截图 | 底色色相存在可见差异（Ocean 偏蓝、Default 中性） | 两张截图对照 |

## TC-SKIN-02-03 受限皮肤不预览

| 项 | 内容 |
| --- | --- |
| 目的 | 受限皮肤悬停不触发预览（避免展示未适配配色） |
| 前置条件 | `?path=/story/components-skinpicker-skingrid--restricted` |
| 测试数据 | Midnight（`modes: [dark]`），当前明暗为浅色（story 参数） |
| 优先级 | P1 |
| 关联手册 | §3.5 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 悬停 Midnight 卡片 | 无整页配色变化；卡片不出现预览描边 | skingrid_restricted_state.jpg |
| 2 | 观察卡片 | 右上角有"深色专属"角标，卡片仍可点击 | skingrid_restricted_state.jpg |

> 机器证据：`skin-grid.test.tsx`「受限皮肤不触发预览,移出仍回传 null」断言 `onPreview` 在 mouseenter 时未被调用。

## TC-SKIN-02-04 关闭面板清预览 + 不惊动插件

| 项 | 内容 |
| --- | --- |
| 目的 | 预览残留与误通知是两个典型回归点 |
| 前置条件 | 面板已打开且已悬停某卡片 |
| 测试数据 | Graphite |
| 优先级 | P0 |
| 关联手册 | §3.4、§5 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 悬停 Graphite 后按 Esc 关闭面板 | 整页配色立即回到已选皮肤，不残留 Graphite | 见执行记录 |
| 2 | 观察运行时装应用配色（Storybook 内无插件，以事件断言代替） | 预览期间不发出 `themechange`，仅真正切换时发出 | 单测证据 |

> 机器证据：`skin-menu.test.tsx`「关闭面板时清掉悬停预览」；`theme-provider.test.tsx`「预览不发 themechange 事件,只在真正切换时通知插件」。
