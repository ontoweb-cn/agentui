# TC-SKIN-04 Storybook 五态视觉验收 + 键盘语义

- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev 运行中；故事定义见 `src/stories/skin-picker.stories.tsx`
- 隔离声明：故事只渲染纯展示组件，无状态写入（`onChange`/`onPreview` 为 `fn()` 桩）
- 原生弹窗约定：无
- R6 现状口径：视觉判定以截图为准（960×760、DPR 2）；i18n 语言随浏览器，受限角标在中/英文分别为"深色专属"/"Dark only"

## TC-SKIN-04-01 默认态

| 项 | 内容 |
| --- | --- |
| 目的 | 默认选中态、无角标 |
| 前置条件 | `?path=/story/components-skinpicker-skingrid--default` |
| 测试数据 | Default 选中 |
| 优先级 | P0 |
| 关联手册 | §3.3 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察网格 | 两列 3 张卡片，Default 有描边 + 对勾 | skingrid_default_state.jpg |
| 2 | 观察其余卡片 | 无边角标，无对勾 | skingrid_default_state.jpg |

## TC-SKIN-04-02 选中态

| 项 | 内容 |
| --- | --- |
| 目的 | 非默认皮肤选中时标记唯一 |
| 前置条件 | `--selected` |
| 测试数据 | Ocean 选中 |
| 优先级 | P0 |
| 关联手册 | §3.3 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察网格 | Ocean 有描边 + 对勾 | skingrid_selected_state.jpg |
| 2 | 观察 Default | 无对勾 | skingrid_selected_state.jpg |

## TC-SKIN-04-03 受限态

| 项 | 内容 |
| --- | --- |
| 目的 | 深色专属皮肤在浅色模式下正确标注 |
| 前置条件 | `--restricted`，当前明暗浅色 |
| 测试数据 | Midnight（`modes: [dark]`） |
| 优先级 | P0 |
| 关联手册 | §3.5 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察 Midnight 卡片 | 右上角显示"深色专属"角标 | skingrid_restricted_state.jpg |
| 2 | 观察卡片可点性 | 未灰显，仍可点击 | skingrid_restricted_state.jpg |

## TC-SKIN-04-04 长名称态

| 项 | 内容 |
| --- | --- |
| 目的 | 超长皮肤名不撑破两列网格 |
| 前置条件 | `--long-name` |
| 测试数据 | "Ocean Deep Blue Gradient (Beta)"、"Graphite Charcoal High Contrast Edition" |
| 优先级 | P1 |
| 关联手册 | §3.3 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察长名卡片 | 名称单行截断（省略），卡片等宽等距 | skingrid_long_name_state.jpg |
| 2 | 观察整体布局 | 仍为两列，无横向溢出 | skingrid_long_name_state.jpg |

## TC-SKIN-04-05 深色缩略图态

| 项 | 内容 |
| --- | --- |
| 目的 | 深色模式下缩略图取 `palette.dark`，四层层次与对比度可辨 |
| 前置条件 | `?path=/story/components-skinpicker-skingrid--dark-mode`（`currentMode: dark`） |
| 测试数据 | Ocean 选中 |
| 优先级 | P0 |
| 关联手册 | §3.3 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察三张缩略图 | 底色/内容块取各皮肤深色色板（非浅色色板），Ocean 呈深蓝 | skingrid_dark_state.jpg |
| 2 | 观察选中标记 | Ocean 描边 + 对勾，其余卡片无对勾 | skingrid_dark_state.jpg |
| 3 | 对照浅色 story（04-01） | 同一卡片的缩略图明暗不同，说明按 `currentMode` 取色板 | 两张截图对照 |

> 机器证据：`skin-grid.test.tsx`「声明了 palette 时四色取自该皮肤色板」断言 `resolveThumbPalette(skin, ThemeEnum.Dark).base` 取深色色板。

## TC-SKIN-04-06 键盘语义

| 项 | 内容 |
| --- | --- |
| 目的 | 网格键盘可达且方向键不改变选择 |
| 前置条件 | 同 04-01 |
| 测试数据 | — |
| 优先级 | P1 |
| 关联手册 | §3.6 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | Tab 进入网格后按 →/↓ | 焦点右移一格 / 下移一行，选中态不变 | 单测证据 |
| 2 | 按 Home / End | 焦点跳到首/尾卡片 | 单测证据 |
| 3 | 在边界按 ←/↑ | 焦点不越界 | 单测证据 |

> 机器证据：`skin-grid.test.tsx` 4 条键盘用例（roving tabindex、方向键两列步长、Home/End、边界不越界）。
