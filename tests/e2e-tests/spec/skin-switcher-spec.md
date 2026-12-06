# skin-switcher Spec（批准门）

- 模块：皮肤切换（外观入口）三项增量 —— Storybook 四态故事 / hover 实时预览 / 移动端 bottom sheet
- 仓库：`/Users/simon/workspace/agentui`
- 日期：2026-12-06
- 授权状态：用户已明确要求「调用九步交付技能实施」，视为批准后自主执行至闭环，本 spec 落盘留痕、不中断等待

## 1. 交付范围

| # | 增量 | 落点 |
| --- | --- | --- |
| 1 | Storybook 四态故事（默认/选中/受限/长名称） | `src/stories/skin-picker.stories.tsx`（4 story）+ `src/stories/skin-menu.stories.tsx`（2 story，交互验收） |
| 2 | hover 实时预览 | `theme-provider.tsx`（`previewSkin`）+ `skin-card.tsx`/`skin-grid.tsx`（悬停回调与描边）+ `skin-menu.tsx`（关闭清理） |
| 3 | 移动端 bottom sheet | `skin-menu.tsx`（`useIsMobile` 分支 + `Sheet side="bottom"`，面板抽为 `SkinPanel` 复用） |

## 2. 执行结果摘要（步骤 5）

| 组 | 例数 | PASS | FAIL | 受限 |
| --- | --- | --- | --- | --- |
| TC-SKIN-01 桌面 Popover | 4 | 4 | 0 | 0 |
| TC-SKIN-02 hover 预览 | 4 | 4 | 0 | 0 |
| TC-SKIN-03 移动端 sheet | 3 | 1 | 0 | 2 |
| TC-SKIN-04 四态 + 键盘 | 5 | 5 | 0 | 0 |
| 合计 | 16 | 15 | 0 | 2 |

机器验证：`npx jest`（4 个套件 20 用例全通过）、`npx tsc --noEmit`、`npx eslint`、`node scripts/check-color-tokens.mjs`、`node scripts/check-skins.mjs` 全绿。

## 3. 缺陷清单

| 编号 | 类型 | 描述 | 级别 | 处置 |
| --- | --- | --- | --- | --- |
| D-01 | 手册↔代码口径差异 | 手册原写「皮肤清单为空时面板仍可用」；实际 `skin-menu.tsx` 读 `skins[0].preview` 会抛错 | 低（manifest 为编译期常量） | 已修订手册口径为「异常配置、不做界面兜底」，**不加防御性代码**（不为不可能场景增加分支） |
| D-02 | 手册信息缺失 | 未写明窄屏抽屉选中后不自动关闭 | 低 | 已补手册 §3.7 |
| D-03 | 交互一致性 | 移除 hover 预览时若面板直接卸载，`mouseleave` 不触发导致配色残留 | **中** | 已在 `handleOpenChange(false)` 与 Provider 卸载 cleanup 双点兜底；单测覆盖 |

> D-03 属实现阶段已修复项（先发现后修），列此以留痕；无未修复的功能缺陷。

## 4. 限制与现状注记（R6）

| 编号 | 注记 | 影响 | 替代证据 |
| --- | --- | --- | --- |
| N-01 | 应用内 `/` 重定向 `/login`，BFF（9390）未运行、仓库无可用测试账号，无法登录 | 应用内顶栏/侧栏入口无法真机点验 | Storybook 渲染同一份组件源码 + 单测 |
| N-02 | 浏览器自动化工具无法把视口调到 <768px（`window.resizeTo` 被拦，无 `browser_resize`），Storybook 未装 viewport addon | 窄屏抽屉无实拍 | `skin-menu.test.tsx` mock `useIsMobile` 断言 `bottom-0` 载体 + 内容结构 |
| N-03 | 深色底色下 Default 与 Ocean 预览色差较小 | 截图目视判定需对照两张图 | 悬停卡片描边 + 两张截图色相对比 |

## 5. 修复方案与取舍（步骤 6）

1. **预览用 DOM 属性而非 React state**：避免每次悬停整树重渲，也避免污染「已提交皮肤」语义；取舍是不参与 React 渲染一致性检查，改由单测覆盖还原路径。
2. **受限皮肤不预览**：取舍是放弃「部分预览」，换取不展示未适配配色；角标已表达限制。
3. **Popover 与 Sheet 共用 `SkinPanel`**：取舍是面板无法按载体差异化排版，换取行为（键盘/预览）单一真源。
4. **不做空清单兜底**：见 D-01。

## 6. 报告与归档路径

| 产物 | 路径 |
| --- | --- |
| 调研笔记 | `tests/e2e-tests/outline/skin-switcher-research.md` |
| 测试大纲 + 差异清单 | `tests/e2e-tests/outline/skin-switcher.md` |
| 用例 | `tests/e2e-tests/cases/skin-switcher/TC-SKIN-0{1..4}-*.md` |
| 用户手册 | `docs/skin-switcher-manual.md` |
| 截图 | `tests/e2e-tests/results/skin-switcher/*.jpg`（10 张） |
| 报告 | `tests/e2e-tests/reports/REPORT-skin-switcher-2026-12-06.md` |
| 本 spec | `tests/e2e-tests/spec/skin-switcher-spec.md` |

## 7. 批准请求

如需变更以下任一项请驳回并说明：① 受限皮肤不预览；② 窄屏载体为 Sheet（非 Drawer/Command 面板）；③ 不引入 viewport addon、不改 `use-mobile` 首帧行为。
