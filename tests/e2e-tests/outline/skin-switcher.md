# 皮肤切换 测试大纲（步骤 3 检视 + 步骤 4 用例矩阵）

- 模块：skin-switcher
- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev（`npm run storybook` → 6006）或应用 dev（`npm run dev` → 9391，需登录，本轮不可达）
- 隔离声明：本模块无业务数据写入，不涉及 R3/R5 数据隔离；仅 localStorage 键 `vite-ui-theme` / `vite-ui-theme-skin` 属本地状态
- 原生弹窗：无（不使用 alert/confirm/file 选择器），R2 不适用
- R6 现状口径：应用内（登录后）真机路径不可达，UI 验收以 Storybook 真实渲染 + Jest 断言为准；窄屏载体已用本机 Chrome + CDP 设备模拟（390×844、DPR 2）实拍，不再受限

## 1. 手册 ↔ 代码双向检视（步骤 3）

| # | 手册口径 | 代码依据 | 结论 |
| --- | --- | --- | --- |
| 1 | 入口小色点 = 当前皮肤在该模式下的主色 | `skin-menu.tsx` `previewColor = theme === dark ? preview[1] : preview[0]` | 一致 |
| 2 | 明暗分段受皮肤 `modes` 约束，不允许的档位禁用 | `SkinPanel` `disabled = !allowedModes.includes(mode)`；`allowedModes` 缺省为三档 | 一致 |
| 3 | 皮肤两列网格 + 对勾选中 | `skin-grid.tsx` `grid-cols-2`；`skin-card.tsx` `selected && <LucideCheck/>` | 一致 |
| 4 | 方向键只移焦点不选中 | `handleKeyDown` → `moveFocus`，仅 `focus()` | 一致 |
| 5 | 悬停实时预览、移开还原 | `skin-card` `onMouseEnter/onMouseLeave` → `SkinGrid.onPreview` → `ThemeProvider.previewSkin` | 一致 |
| 6 | 预览不写记忆、不通知插件 | `previewSkin` 仅 `applySkinToRoot`，无 `localStorage`/`emitHostEvent` | 一致（单测断言） |
| 7 | 受限皮肤悬停不预览 | `skin-card` `handlePreviewStart` 判 `restricted` 后跳过 | 一致 |
| 8 | 关闭面板即清预览 | `skin-menu` `handleOpenChange(false) → previewSkin(null)`；`SkinPanel` 关闭时 `setPeekId(null)` | 一致（含逐帧取证） |
| 9 | 窄屏 <768px 改底部抽屉 | `useIsMobile()` = `matchMedia(max-width: 767px)`；`SkinSheet`（`side="bottom"`、`max-h-[85vh]`、可滚动） | 一致（实拍 390×844） |
| 10 | 记忆：刷新保持 | `ThemeProvider` 读写 `localStorage` 两个键 | 一致 |
| 11 | 脏数据回落默认 | `useState` 初始化 + `getSkin()` 校验，非法值回落 `DEFAULT_SKIN_ID` / 默认深色 | 一致 |
| 12 | 取消选中/空清单 | 无「取消皮肤」入口；空清单时 `skins[0]` 为 `undefined` 会抛错 | **差异 D-01**（见下） |
| 13 | 明暗三档：浅色 / 深色 / 跟随系统 | `ThemeProvider` `themePreference` + `resolveSystemTheme()` + `matchMedia('(prefers-color-scheme: dark)')` 监听；`theme` 为解析后的实际值 | 一致（`skinmenu_system_follow.json` 实拍三态） |
| 14 | 跟随系统时高亮停在"跟随系统" | `SkinPanel` `active = themePreference === mode`（不是 `theme === mode`） | 一致 |
| 15 | 受限皮肤禁用到不合适档位（含跟随系统） | `allowedModes = current.modes ?? MODE_OPTIONS`；`setTheme` 二次校验 | 一致 |
| 16 | `themechange` 携带实际明暗 | `emitHostEvent('themechange', { theme, skin })`，`theme` 为派生值 | 一致 |
| 17 | 16 个语言包都有外观词条 | `src/locales/*.ts` 每份含 `skin.{title,mode,skins,light,dark,system,lightOnly,darkOnly,previewing,previewHint}` | 一致（构建产物反查） |
| 18 | 预览期间系统换色不打断预览 | `ThemeProvider` 预览时把系统明暗写入 `pendingSystemTheme`，退出预览/提交时一次性对齐 | 一致（2 条单测） |
| 19 | Chromatic 快照互不串色 | `.storybook/preview.ts` `ThemeSandbox` 卸载时清 `data-skin`、`light/dark` 类与 4 个 storage 键 | 一致（`storybook build` 产物含隔离逻辑） |

### 差异清单

| 编号 | 差异 | 级别 | 处置 |
| --- | --- | --- | --- |
| D-01 | 手册 §4 写「皮肤清单为空时面板仍可打开」；实际 `skin-menu.tsx` 的 `current` 取 `skins[0]` 后立即读 `current.preview[...]` / `current.name`，清单为空会抛 TypeError | 低（manifest 为编译期常量，正常不可能为空） | 修订手册口径为「清单为空属异常数据，界面不保证可用」，不做防御性兜底（避免为不可能场景加代码） |
| D-02 | 手册未写明「窄屏抽屉在选中皮肤后不自动关闭」 | 信息缺失 | 手册 §3.7 补一句 |
| D-03 | 手册只写「明暗两档」，代码/UI 已扩为三档（新增跟随系统）；`theme` 语义由"偏好"变为"解析值" | 中（口径不一致会误导验收） | 手册 §1/§3.2/§3.5/§4/§5 全部按三档重写；新增 TC-SKIN-05 组与 3 张实拍 |
| D-04 | 关闭抽屉的 300ms 离场动画期间，状态条可能仍显示"预览中"（`peekId` 只在卸载时清） | 中（视觉残留） | `SkinPanel` 监听 `open`，关闭即 `setPeekId(null)`；TC-SKIN-03-04 逐帧取证（`firstClearedAtMs=5`） |
| D-05 | 16 个语言包仅 zh/en 有 `skin.*`，其余语言回退英文 | 低（体验不一致） | 14 个语言包补齐 10 个词条（含 `system`），构建产物反查通过 |
| D-06 | Storybook 只有浅色缩略图故事，深色色板缺视觉回归入口 | 低 | 新增 `DarkMode` story（`currentMode: dark`）与 `skingrid_dark_state.jpg` |

> 依 D-01～D-06 已同步修订 `docs/skin-switcher-manual.md`、用例与报告；截图全部按新 UI（三档明暗）重拍。

## 2. 用例矩阵（步骤 4）

| 组 | 主题 | 轴 | 例数 |
| --- | --- | --- | --- |
| TC-SKIN-01 | 桌面 Popover 基础功能（含三档明暗） | 正常 | 4 |
| TC-SKIN-02 | hover 实时预览 | 正常 + 边界（受限/关闭时清理） | 4 |
| TC-SKIN-03 | 移动端 bottom sheet（实拍） | 正常 + 载体切换 + 离场逐帧 | 4 |
| TC-SKIN-04 | Storybook 五态视觉验收 + 键盘 | 正常 + 边界（长名称/受限/深色） | 6 |
| TC-SKIN-05 | 明暗"跟随系统"第三档 | 正常 + 边界（受限皮肤禁用、预览交叉） | 5 |

覆盖轴：正常（打开/选中/切换）、边界（长名称、受限、空清单注记）、错误（storage 脏值、非法 id、预览残留、离场残留）、跨模块（`themechange` 事件契约与解析值语义）、直达入口（两处入口：顶栏 / 侧栏 compact）、系统集成（`prefers-color-scheme`）、多语言（16 个语言包）。

用例文件：
- `cases/skin-switcher/TC-SKIN-01-desktop-popover.md`
- `cases/skin-switcher/TC-SKIN-02-hover-preview.md`
- `cases/skin-switcher/TC-SKIN-03-mobile-sheet.md`
- `cases/skin-switcher/TC-SKIN-04-storybook-states.md`
- `cases/skin-switcher/TC-SKIN-05-system-theme.md`

## 3. 夹具

本模块无文件夹具需求（R2 不适用）。视觉夹具为 Storybook 内置皮肤清单：
- `realSkins`（真实 manifest）、`restrictedSkins`（含 `modes: [dark]`）、`longNameSkins`，定义于 `src/stories/skin-picker.stories.tsx`
- 深色色板夹具由 `DarkMode` story 的 `currentMode: ThemeEnum.Dark` 提供
