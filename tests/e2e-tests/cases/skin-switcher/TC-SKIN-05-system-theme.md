# TC-SKIN-05 明暗"跟随系统"第三档

- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev 运行中；系统明暗由 CDP `Emulation.setEmulatedMedia({features:[prefers-color-scheme]})` 控制
- 隔离声明：只写本地偏好（Storybook 内 `storybook-skin-menu`），不发业务请求
- 原生弹窗约定：无
- 关联手册：§3.2、§3.5、§4、§5

## TC-SKIN-05-01 选择跟随系统并对齐当前系统明暗

| 项 | 内容 |
| --- | --- |
| 目的 | 第三档存在且立即对齐系统明暗 |
| 前置条件 | 面板已打开；系统明暗为浅色 |
| 测试数据 | — |
| 优先级 | P0 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察分段控件 | 三档：浅色 / 深色 / 跟随系统 | skinmenu_panel_opened.jpg |
| 2 | 点击"跟随系统" | 页面转为浅色（与系统一致）；高亮停在"跟随系统" | skinmenu_system_light.jpg |
| 3 | 查看本地偏好 | 写入的是 `system`，不是解析后的 `light` | skinmenu_system_follow.json |

## TC-SKIN-05-02 系统明暗变化时实时跟随

| 项 | 内容 |
| --- | --- |
| 目的 | 不点任何按钮，系统切换明暗后整页跟随 |
| 前置条件 | 承接 05-01（偏好为 `system`） |
| 测试数据 | — |
| 优先级 | P0 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 把系统明暗切到深色 | 页面立即转深色；入口图标变为月亮 | skinmenu_system_dark.jpg |
| 2 | 观察分段控件 | 仍高亮"跟随系统"，不会跳到"深色" | skinmenu_system_dark.jpg |
| 3 | 把系统切回浅色 | 页面立即转浅色 | skinmenu_system_follow.json |

> 实拍快照：`systemLight.actual=light`、`systemDark.actual=dark` 且两者 `preference` 均为 `system`、`activeSegment=System`，脚本判定 `pass: true`。

## TC-SKIN-05-03 显式档位不被系统覆盖

| 项 | 内容 |
| --- | --- |
| 目的 | 选了浅色/深色后，系统变化不得改写用户选择 |
| 前置条件 | 系统为深色；面板已打开 |
| 测试数据 | 显式浅色 |
| 优先级 | P0 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击"浅色" | 页面转浅色 | skinmenu_system_explicit_light.jpg |
| 2 | 观察系统变化后状态 | 系统仍深色时页面保持浅色，偏好为 `light` | skinmenu_system_follow.json |

## TC-SKIN-05-04 受限皮肤下的第三档

| 项 | 内容 |
| --- | --- |
| 目的 | 只适配单一明暗的皮肤必须禁用"跟随系统"，避免配色与明暗错配 |
| 前置条件 | `?path=/story/components-skinpicker-skingrid--restricted`（可直接观察角标与可点性） |
| 测试数据 | Midnight（`modes: [dark]`），当前明暗浅色 |
| 优先级 | P1 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察受限卡片 | 右上角"深色专属"角标，卡片仍可点击 | skingrid_restricted_state.jpg |
| 2 | 代码/单测层面观察分段禁用条件 | `allowedModes = skin.modes`，不包含 `system` 时该分段禁用并给出说明 title | 见代码 `skin-menu.tsx` `allowedModes` |
| 3 | 未限制的皮肤 | 三档全部可用 | skinmenu_panel_opened.jpg |

> 说明：受限皮肤只出现在 Storybook 夹具（`restrictedSkins`），线上 manifest 暂无仅单模式的皮肤；因此第 2 步以代码条件 + 类型约束为准，不做实拍。

## TC-SKIN-05-05 预览期间系统换色（交叉策略）

| 项 | 内容 |
| --- | --- |
| 目的 | 悬停预览不被系统换明暗打断；退出预览后补上最新系统明暗 |
| 前置条件 | 偏好为"跟随系统"；面板已打开 |
| 测试数据 | 悬停皮肤 Graphite；系统由浅色切深色 |
| 优先级 | P1 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 悬停某皮肤卡片，保持不动 | 整页进入该皮肤预览 | skinmenu_hover_ocean_live.jpg（同机制） |
| 2 | 保持悬停，把系统明暗切到另一侧 | 预览配色与当前明暗**保持不变**，不闪回系统配色 | 见执行记录（rAF 采样） |
| 3 | 移开鼠标 | 退出预览，并一次性对齐到系统最新明暗 | 见执行记录 |
| 4 | 悬停中直接点击另一张卡片提交 | 立即结束预览，之后系统变化照常跟随 | 见执行记录 |

> 机器证据：`theme-provider.test.tsx`「预览期间系统换色不打断预览，结束后再对齐最新系统明暗」「预览中直接提交皮肤后，跟随系统不会被永久挂起」。
