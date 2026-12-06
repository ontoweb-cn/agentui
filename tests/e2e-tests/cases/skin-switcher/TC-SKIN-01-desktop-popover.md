# TC-SKIN-01 桌面 Popover 基础功能

- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev 运行中（`npm run storybook` → `http://localhost:6006`）
- 隔离声明：不写业务数据；仅 localStorage 键 `storybook-skin-menu` / `storybook-skin-menu-skin`（Storybook 内使用独立 storageKey）
- 原生弹窗约定：无 alert/confirm，R2 不适用
- R6 现状口径：应用内（登录后）入口不可达，本组在 Storybook 真实渲染的 `SkinMenu` 上执行

## TC-SKIN-01-01 打开面板

| 项 | 内容 |
| --- | --- |
| 目的 | 入口可用，面板结构符合手册 §3.1 |
| 前置条件 | 打开 `?path=/story/components-skinpicker-skinmenu--icon-trigger` |
| 测试数据 | 内置 3 套皮肤 |
| 优先级 | P0 |
| 关联手册 | §2、§3.1 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 观察顶栏位置的外观图标按钮 | 可见太阳/月亮图标，右下角有小色点 | skinmenu_icon_trigger_initial.jpg |
| 2 | 点击该按钮 | 浮层展开：标题"外观"、"明暗模式"三档分段（浅色/深色/跟随系统）、"皮肤"两列网格 | skinmenu_panel_opened.jpg |
| 3 | 观察网格 | 3 张卡片（Default/Ocean/Graphite），当前皮肤卡片有描边与对勾 | skinmenu_panel_opened.jpg |

## TC-SKIN-01-02 切换明暗模式（含跟随系统）

| 项 | 内容 |
| --- | --- |
| 目的 | 三档明暗偏好即时生效、被记忆，跟随系统时随系统实时变化 |
| 前置条件 | 面板已打开 |
| 测试数据 | — |
| 优先级 | P0 |
| 关联手册 | §3.2 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击"浅色" | 整页转为浅色配色；分段控件"浅色"高亮 | 见执行记录 |
| 2 | 点击"深色" | 整页转回深色；"深色"高亮 | skinmenu_panel_opened.jpg |
| 3 | 点击"跟随系统" | 整页对齐当前系统明暗；高亮停在"跟随系统"而非实际明暗档 | skinmenu_system_light.jpg / skinmenu_system_dark.jpg |
| 4 | 保持"跟随系统"，把系统明暗切到另一侧（不点任何按钮） | 整页配色实时跟随；选中档位仍为"跟随系统" | skinmenu_system_follow.json |
| 5 | 再点"浅色"，系统仍为深色 | 页面保持浅色，不跟随系统 | skinmenu_system_explicit_light.jpg |
| 6 | 关闭面板后刷新页面 | 明暗偏好保持为最后选择（含 `system`） | 见执行记录 |

> 实拍证据：`skinmenu_system_follow.json` 记录三态快照——`system + 系统浅色 → class=light`、`system + 系统深色 → class=dark`（偏好仍为 `system`、高亮仍为 System）、`显式 light + 系统深色 → class=light`，脚本判定 `pass: true`。
> 机器证据：`theme-provider.test.tsx`「跟随系统」4 条（系统解析与实时跟随、storage 记偏好、显式档位不受系统影响、`themechange` 传实际明暗）。

## TC-SKIN-01-03 切换皮肤并持久化

| 项 | 内容 |
| --- | --- |
| 目的 | 皮肤切换生效、选中标记唯一、入口色点同步、刷新保持 |
| 前置条件 | 面板已打开 |
| 测试数据 | Ocean |
| 优先级 | P0 |
| 关联手册 | §3.3 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 点击 Ocean 卡片 | Ocean 出现描边 + 对勾；Default 的对勾消失 | 见执行记录 |
| 2 | 观察入口按钮 | 右下角小色点变为 Ocean 在该模式下的主色 | 见执行记录 |
| 3 | 刷新页面并再次打开面板 | Ocean 仍为选中态 | 见执行记录 |

## TC-SKIN-01-04 本地脏数据回落

| 项 | 内容 |
| --- | --- |
| 目的 | 记忆中存了不存在的皮肤/非法明暗时不白屏、自动回落 |
| 前置条件 | 面板已打开 |
| 测试数据 | `localStorage['<key>-skin'] = 'not-a-skin'`、`localStorage['<key>'] = 'purple'` |
| 优先级 | P1 |
| 关联手册 | §4 |

| # | 操作（UI） | 预期结果 | 截图 |
| --- | --- | --- | --- |
| 1 | 手动写入非法皮肤键后刷新（浏览器存储面板操作） | 页面正常渲染，选中 Default，无报错弹层 | 见执行记录 |
| 2 | 手动写入非法明暗键后刷新 | 回落默认深色，页面正常 | 见执行记录 |

> 备注：本组 01-02/01-03/01-04 的持久化与回落口径由 `theme-provider.test.tsx` 4 条单测（默认不落 `data-skin`、分别写键、非法 id 忽略、按前缀读取）给出机器可验证证据。
