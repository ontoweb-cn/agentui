# 皮肤切换 测试大纲（步骤 3 检视 + 步骤 4 用例矩阵）

- 模块：skin-switcher
- 截图目录：`tests/e2e-tests/results/skin-switcher/`
- 前置依赖：Storybook dev（`npm run storybook` → 6006）或应用 dev（`npm run dev` → 9391，需登录，本轮不可达）
- 隔离声明：本模块无业务数据写入，不涉及 R3/R5 数据隔离；仅 localStorage 键 `vite-ui-theme` / `vite-ui-theme-skin` 属本地状态
- 原生弹窗：无（不使用 alert/confirm/file 选择器），R2 不适用
- R6 现状口径：应用内（登录后）真机路径不可达，UI 验收以 Storybook 真实渲染 + Jest 断言为准；移动端视口无法自动化调窄，窄屏分支以单测（mock `matchMedia`）为准

## 1. 手册 ↔ 代码双向检视（步骤 3）

| # | 手册口径 | 代码依据 | 结论 |
| --- | --- | --- | --- |
| 1 | 入口小色点 = 当前皮肤在该模式下的主色 | `skin-menu.tsx` `previewColor = theme === dark ? preview[1] : preview[0]` | 一致 |
| 2 | 明暗分段受皮肤 `modes` 约束，另一侧禁用 | `SkinPanel` `disabled = !allowedModes.includes(mode)` | 一致 |
| 3 | 皮肤两列网格 + 对勾选中 | `skin-grid.tsx` `grid-cols-2`；`skin-card.tsx` `selected && <LucideCheck/>` | 一致 |
| 4 | 方向键只移焦点不选中 | `handleKeyDown` → `moveFocus`，仅 `focus()` | 一致 |
| 5 | 悬停实时预览、移开还原 | `skin-card` `onMouseEnter/onMouseLeave` → `SkinGrid.onPreview` → `ThemeProvider.previewSkin` | 一致 |
| 6 | 预览不写记忆、不通知插件 | `previewSkin` 仅 `applySkinToRoot`，无 `localStorage`/`emitHostEvent` | 一致（单测断言） |
| 7 | 受限皮肤悬停不预览 | `skin-card` `handlePreviewStart` 判 `restricted` 后跳过 | 一致 |
| 8 | 关闭面板即清预览 | `skin-menu` `handleOpenChange(false) → previewSkin(null)` | 一致 |
| 9 | 窄屏 <768px 改底部抽屉 | `useIsMobile()` = `matchMedia(max-width: 767px)`；`SkinSheet`（`side="bottom"`、`max-h-[85vh]`、可滚动） | 一致 |
| 10 | 记忆：刷新保持 | `ThemeProvider` 读写 `localStorage` 两个键 | 一致 |
| 11 | 脏数据回落默认 | `useState` 初始化 + `getSkin()` 校验，非法值回落 `DEFAULT_SKIN_ID` / 默认深色 | 一致 |
| 12 | 取消选中/空清单 | 无「取消皮肤」入口；空清单时 `skins[0]` 为 `undefined` 会抛错 | **差异 D-01**（见下） |

### 差异清单

| 编号 | 差异 | 级别 | 处置 |
| --- | --- | --- | --- |
| D-01 | 手册 §4 写「皮肤清单为空时面板仍可打开」；实际 `skin-menu.tsx` 的 `current` 取 `skins[0]` 后立即读 `current.preview[...]` / `current.name`，清单为空会抛 TypeError | 低（manifest 为编译期常量，正常不可能为空） | 修订手册口径为「清单为空属异常数据，界面不保证可用」，不做防御性兜底（避免为不可能场景加代码） |
| D-02 | 手册未写明「窄屏抽屉在选中皮肤后不自动关闭」 | 信息缺失 | 手册 §3.7 补一句 |

> 依 D-01/D-02 已同步修订 `docs/skin-switcher-manual.md`。

## 2. 用例矩阵（步骤 4）

| 组 | 主题 | 轴 | 例数 |
| --- | --- | --- | --- |
| TC-SKIN-01 | 桌面 Popover 基础功能 | 正常 | 4 |
| TC-SKIN-02 | hover 实时预览 | 正常 + 边界（受限/关闭时清理） | 4 |
| TC-SKIN-03 | 移动端 bottom sheet | 正常 + 载体切换 | 3 |
| TC-SKIN-04 | Storybook 四态视觉验收 + 键盘 | 正常 + 边界（长名称/受限） | 5 |

覆盖轴：正常（打开/选中/切换）、边界（长名称、受限、空清单注记）、错误（storage 脏值、非法 id、预览残留）、跨模块（`themechange` 事件契约）、直达入口（两处入口：顶栏 / 侧栏 compact）。

用例文件：
- `cases/skin-switcher/TC-SKIN-01-desktop-popover.md`
- `cases/skin-switcher/TC-SKIN-02-hover-preview.md`
- `cases/skin-switcher/TC-SKIN-03-mobile-sheet.md`
- `cases/skin-switcher/TC-SKIN-04-storybook-states.md`

## 3. 夹具

本模块无文件夹具需求（R2 不适用）。视觉夹具为 Storybook 内置皮肤清单：
- `baseSkins` / `restrictedSkins`（含 `modes: [dark]`）/ `longNameSkins`，定义于 `src/stories/skin-picker.stories.tsx`
