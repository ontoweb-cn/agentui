# 皮肤切换组件 UI 改造方案

- 模块：skin-switcher（外观入口）
- 仓库：`/Users/simon/workspace/agentui`
- 版本基线：当前未提交实现（Popover + `SkinGrid` 两列卡片 + 移动端 Sheet + hover 预览）
- 约束前提：不动皮肤机制（manifest / CSS 变量 / `ThemeProvider` 语义），只改表达层；改动后必须仍通过 `check-color-tokens`(baseline 298)、`check-skins`、`tsc`、`eslint`

## 1. 现状诊断（逐条对应代码）

| # | 现象 | 代码依据 | 影响 |
| --- | --- | --- | --- |
| U-1 | 预览条信息量低：只有两条纯色块 | `skin-card.tsx` 用 `skin.preview[0]`/`[1]` 各占一半、高 `h-7` | 浅色下 Default `#ffffff`、Ocean `#f7faff`、Graphite `#f6f5f3` 几乎同色，三张卡区别只剩右侧一条；表达不出"卡片/边框/强调"层级 |
| U-2 | 选中态与预览态是两套视觉语言 | 选中 = `border-border-accent` + `bg-bg-card`(5% 叠加) + 对勾；预览 = `ring-1 ring-accent-primary` | `border-accent` 是纯黑/纯白（`#000`/`#fff`），与皮肤品牌色无关；hover 已选中项时出现实线边框 + 外环双描边 |
| U-3 | 面板偏窄导致名称截断 | `skin-menu.tsx` `PopoverContent className="w-[300px]"`，两列卡片净宽约 132px | 长名称几乎全截断；`size-3.5` 对勾进一步挤压文字 |
| U-4 | 三套皮肤排成 2×2 少一格 | `SkinGrid` `grid-cols-2` + 3 套内置皮肤 | 右下留白，视觉上像"少了一张卡" |
| U-5 | hover 预览缺"这是预览"的明确提示 | 只有卡片细环 + 整页换色 | 用户难以区分"预览"与"已选中"；关闭面板时还原更像是"闪一下" |
| U-6 | 两处入口视觉语言不统一 | icon 变体 = 明暗图标 + `size-2` 色点；compact 变体 = 皮肤名 + 箭头 | 顶栏入口认不出"这是外观/皮肤"；色点 8px 太小，深浅底上都容易糊 |
| U-7 | 移动端抽屉是"缩小版浮层" | `SheetContent side="bottom"` + `px-4 pb-6 pt-4` | 无拖拽把手暗示、无 iOS 安全区内边距、标题与 `absolute top-4` 关闭按钮基线不齐 |

## 2. 改造目标

1. **可读**：预览条从"两条色块"升级为"迷你界面缩略图"，一眼看出该皮肤下底/卡片/按钮的观感。
2. **可辨**：选中、预览、受限三种状态各自有专属且互不叠加的视觉标记。
3. **可认**：入口按钮在两种变体下都明确表达"当前皮肤 + 当前明暗"。
4. **不倒退**：键盘语义（radiogroup + roving tabindex + 方向键只移焦点）、hover 预览不落 storage、受限皮肤可点不可预览，全部保留。

## 3. 组件结构改造（文件级）

| 文件 | 改造 | 说明 |
| --- | --- | --- |
| `src/skins/manifest.json` | 每套皮肤新增可选 `palette: { base, surface, accent, text }` | 缩略图需要 4 层色；缺省回退 `preview`，老皮肤不必改 |
| `src/skins/index.ts` | `SkinDefinition` 增加 `palette?: SkinPalette` | 类型扩展，向后兼容 |
| `src/components/skin-picker/skin-card.tsx` | 重写预览区为 `SkinThumb`（4 层：底色/导航条/内容块/强调条 + 文字线）；选中对勾改右上角圆形徽标；新增"预览中"标签 | 纯表达层，交互回调签名不变 |
| `src/components/skin-picker/skin-grid.tsx` | 无功能改动；外层容器允许按皮肤数量切换列数 | `skins.length <= 3` 时仍两列 |
| `src/layouts/components/skin-menu.tsx` | 面板 300→320；标题行右侧放明暗胶囊；底部新增"实时预览：X"状态条；移动端 Sheet 加抓手与安全区 | 复用现有 `previewSkin`，不新增状态机 |
| `tailwind.css`（可选） | 新增 `--bg-selected`（选中底）两段 | 若不想加 token，用 `bg-accent-primary/8` 等价实现 |

## 4. 视觉规范

### 4.1 三种状态的专属标记

| 状态 | 边框 | 底色 | 附加标记 |
| --- | --- | --- | --- |
| 已选中 | `border-accent-primary` + `ring-1 ring-accent-primary` | `bg-accent-primary/10` | 名称行右侧圆形对勾徽标（`size-4`，品牌底 + 反色勾）；放名称行而非卡片右上角，避开受限角标占位 |
| 悬停预览 | `1px dashed border-accent-primary` | 保持默认 | 左下角"预览中"胶囊（12px）+ 面板底部状态条同步皮肤名 |
| 受限 | 默认边框 | 默认 | 右上角"深色专属"胶囊；`title` 说明；hover 不预览、不加虚线 |

> 预览已选中项时：**只保留选中标记**，不叠加虚线（当前实现会出现双描边，U-2）。

### 4.2 缩略图（`SkinThumb`）规格

- 尺寸：`h-11`（44px），圆角 `rounded-sm`，内边距 6px，比例 16:7
- 结构（自上而下）：
  1. 底：`palette.base`
  2. 顶栏条：`palette.surface`，高 5px，圆角 2px
  3. 内容块：`palette.surface`，占满剩余高度，左上叠一条 `palette.text` 40% 不透明度的 3px 文字线
  4. 强调块：`palette.accent`，宽 18px 的小胶囊或按钮块
- 全部通过内联 `style` 注入色值（manifest 数据），`.tsx` 内不出现色值字面量 → 不触发色值守卫

### 4.3 面板与入口

- 面板：宽 `320px`，内边距 16px，区块间距 16px；明暗胶囊与"外观"标题同行右对齐（省一行，U-7 同源）
- 卡片：网格 2 列，间距 8px；名称 12px + `truncate`，对勾徽标不占文字行
- 入口 icon 变体：明暗图标 + 右下角色点改为 **10px 圆环**（内填 `preview[1]`、外圈 `border-bg-base`），并加 `title` 显示"外观：<皮肤名>"
- 入口 compact 变体：前置同样的色点，形成统一锚点（U-6）
- 移动端 Sheet：顶部 4×36px 抓手条（`bg-border-button`）、`padding-bottom: max(24px, env(safe-area-inset-bottom))`、标题行与关闭按钮同为 20px 行高

## 5. 分阶段落地

### P0（纯视觉，可单独验收）

1. `manifest.json` 补 `palette`（3 套皮肤各 4 色）+ `index.ts` 类型
2. `SkinThumb` 替换现有预览条；卡片高度统一 44+名称行
3. 选中态改为品牌环 + 圆形徽标；去掉 `border-border-accent` 依赖
4. 面板 300→320

**验收**：Storybook 四态截图刷新（默认/选中/受限/长名称）、`check-color-tokens` 基线不变、`check-skins` 通过

### P1（状态表达）

5. "预览中"胶囊 + 面板底部"实时预览：X"状态条（复用 `previewSkin`，关闭/移出即清）
6. 预览已选中项时不叠加虚线（消除 U-2 双描边）
7. 受限卡片 hover 不出现预览态，`title` 给出口径

**验收**：新增 Storybook 故事 `HoverPreview`（真实 Provider + 真皮肤 CSS）；单测补"预览已选中项不出现预览标记"

### P2（入口与移动端）

8. 入口色点升级为圆环 + `title`；compact 变体补色点
9. 移动端 Sheet 抓手 + 安全区 + 标题对齐
10. 明暗分段增加"跟随系统"第三档（已完成：`themePreference` + `prefers-color-scheme` 监听，见 §10）

**验收**：五态 + 移动端实拍（390×844）；窄屏已于 2026-12-07 补齐逐帧与几何取证

## 6. 验收清单（改造完成后必须全绿）

| 项 | 命令/方式 |
| --- | --- |
| 类型 | `npx tsc --noEmit` |
| 规范 | `npx eslint <changed> --ext .ts,.tsx` |
| 色值守卫 | `node scripts/check-color-tokens.mjs`（基线 298 不得上涨） |
| 皮肤守卫 | `node scripts/check-skins.mjs` |
| 单测 | `npx jest src/layouts src/components/skin-picker src/components/__tests__/theme-provider.test.tsx --silent` |
| 视觉 | Storybook 四态 + HoverPreview + 移动端（viewport addon 或 R6 注记） |
| 构建 | `npm run build` + 产物反查新类名 |

## 7. 风险与取舍

| 风险 | 处置 |
| --- | --- |
| `manifest.json` 结构变更影响其他消费方 | `palette` 设为可选，缺省回退 `preview`；只有 `SkinCard` 读取 |
| 新增 CSS 变量破坏 `check-skins` | 新变量必须在 `:root` 与 `.dark` 两段同时出现，且 light 段被 `.dark` 正确覆盖 |
| 缩略图内联色值触碰色值守卫 | 色值只存在于 `manifest.json`（JSON，不在守卫范围），`.tsx` 只做 `style={{ backgroundColor: palette.base }}` |
| 状态标记增多导致面板变吵 | 面板同一时刻最多出现两种状态（选中 + 预览中），且用"实线 vs 虚线 + 位置"而非新增颜色区分 |
| 移动端无自动化实拍 | 沿用既有 R6：单测断言载体与结构，视觉由 viewport addon 或人工确认 |

## 8. 待确认决策（影响 P1/P2 范围）

1. 缩略图数据：走 manifest `palette` 显式 4 色（可控，推荐），还是仅用现有 `preview` 两色派生（零数据改动，但观感提升有限）。
2. 是否引入"跟随系统"第三档明暗（需改 `ThemeProvider`，超出 UI 层）。
3. P0 是否可先独立发布，P1/P2 随后跟进。

## 9. P0 执行状态（2026-12-06，已独立交付）

| 项 | 状态 | 证据 |
| --- | --- | --- |
| manifest `palette`（3 套 × 明暗 2 段 × 4 色） | 完成 | `src/skins/manifest.json` |
| `SkinPalette` 类型 + 可选 `palette`（缺省回退 `preview`） | 完成 | `src/skins/index.ts` |
| `SkinThumb` 四层缩略图（`h-11`） | 完成 | `skin-card.tsx`；截图 `skingrid_default_state.jpg` |
| 选中态：品牌环 + 品牌淡底 + 圆形对勾 | 完成 | 截图 `skingrid_selected_state.jpg` |
| 预览态：虚线品牌描边（选中项不叠加） | 完成 | 截图 `skinmenu_hover_ocean_live.jpg`、`skinmenu_hover_selected.jpg` |
| 面板 300 → 320px | 完成 | 截图 `skinmenu_panel_opened.jpg`；单测断言 `w-[320px]` |
| 四态截图刷新 | 完成 | `tests/e2e-tests/results/skin-switcher/` |
| `tsc` / `eslint` / 双守卫 / jest | 通过 | 37 用例；色值基线 298 未上涨 |
| `npm run build` | 通过 | 见构建日志与产物反查 |

执行注记：

1. **环境事件**：执行中途 `node_modules` 被清空（`npm ls` 为空、`.bin` 缺失），已 `npm ci` 恢复 2191 个包后重跑全部校验。此前 `npx tsc` / `npx eslint` 会误用全局包（分别报 "not the tsc command" 与找不到 flat config），本轮统一改用 `./node_modules/.bin/*` 显式调用。
2. **色板回退**：`palette` 为可选字段，缺失时缩略图退化为单色块，老皮肤零改动即可用。
3. **Storybook 夹具**：默认/选中两态直接使用真实 `SKINS`（真实色板）；受限/长名称用 `var(--token)` 夹具，且只取"完整色值"类 token（`--text-primary`、`bg-canvas` 是 RGB 三元组，不能直接当颜色用）。
4. **对勾位置**：由"卡片右上角"调整到"名称行右侧"，避免与受限角标占位冲突（已同步本文件 §4.1 与用户手册）。

## 10. P1 / P2 执行状态（2026-12-06）

| 项 | 阶段 | 状态 | 证据 |
| --- | --- | --- | --- |
| 面板底部状态条：未悬停显示"悬停卡片可预览"，悬停显示"预览中 + 皮肤名" | P1 | 完成 | `skinmenu_panel_hint.jpg`、`skinmenu_preview_statusbar.jpg` |
| 卡片右上角"预览中"标记（与受限角标互斥占位） | P1 | 完成 | 同上；单测「悬停卡片时面板显示预览态」 |
| 预览已选中项不叠加虚线 | P1 | 完成 | `previewing && !selected` 条件（P0 已含） |
| 受限卡片补 `title` 说明 | P1 | 完成 | `skin-card.tsx` 按钮 `title` |
| 入口色点升级为 10px 圆点 + `title`（外观：皮肤名） | P2 | 完成 | 顶栏 story；`skinmenu_compact_trigger.jpg` |
| compact 变体补同款色点 | P2 | 完成 | 实拍确认：圆点 rgb(17,197,102) + Default + 箭头 |
| 移动端抓手条 + 安全区内边距 + 标题避让关闭按钮 | P2 | 完成 | `skin-menu.tsx`；390×844 实拍 `skinmenu_mobile_sheet.jpg` + `skinmenu_mobile_sheet_metrics.json` |
| 明暗"跟随系统"第三档 | P2 | 完成 | `theme-provider.tsx`（`themePreference` + `prefers-color-scheme` 监听）；实拍 `skinmenu_system_{light,dark}.jpg`、`skinmenu_system_follow.json`；用例 TC-SKIN-05 |

验证（2026-12-07 复跑）：`jest`（layouts + skin-picker + theme-provider + locales）10 suites / 171 passed；`tsc --noEmit` 0 error；`eslint` 0 error；`check-skins` / `check-color-tokens` 通过；`npm run build` 通过（1m44s）；`npm run preview` 产物可启动。


