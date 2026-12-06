# REPORT — 皮肤切换模块（skin-switcher）2026-12-06

- 仓库：`/Users/simon/workspace/agentui`
- 范围：Storybook 四态故事 / hover 实时预览 / 移动端 bottom sheet
- 方法：九步交付法（调研 → 手册 → 双向检视 → 用例 → 执行 → 修复 → 构建审查 → 回归 → 归档）

## 1. 结论摘要

| 缺陷/差异 | 修复 | 验收证据 |
| --- | --- | --- |
| D-01 手册称「空皮肤清单面板仍可用」，实际会抛错 | 修订手册为「异常配置，不做界面兜底」（不加防御代码） | `docs/skin-switcher-manual.md` §4 |
| D-02 手册缺「抽屉选中后不自动关闭」 | 补手册 §3.7 | 同上 |
| D-03 面板卸载时 `mouseleave` 不触发导致预览配色残留 | 关闭面板与 Provider 卸载双点 `previewSkin(null)` | `skin-menu.test.tsx`「关闭面板时清掉悬停预览」 |

功能结论：三项增量全部落地并通过机器验证，无未修复的功能缺陷；移动端窄屏分支因工具无法调窄视口而无实拍（N-02）。

## 2. 用例执行结果

| 组 | 例数 | PASS | FAIL | 受限 | 说明 |
| --- | --- | --- | --- | --- | --- |
| TC-SKIN-01 桌面 Popover | 4 | 4 | 0 | 0 | 打开/明暗/皮肤/脏数据；持久化与回落由 provider 5 条单测佐证 |
| TC-SKIN-02 hover 预览 | 4 | 4 | 0 | 0 | 实拍 2 张（预览态/还原态）+ 2 条单测（受限不预览、不发事件） |
| TC-SKIN-03 移动端 sheet | 3 | 1 | 0 | 2 | 03-03 宽屏对照实拍；03-01/03-02 受视口限制，改单测断言 `bottom-0` 载体 |
| TC-SKIN-04 四态 + 键盘 | 5 | 5 | 0 | 0 | 四态各 1 张实拍；键盘 4 条单测 |
| 合计 | 16 | 15 | 0 | 2 | — |

### 视觉证据（`tests/e2e-tests/results/skin-switcher/`）

| 文件 | 内容 |
| --- | --- |
| `skingrid_default_state.jpg` | 默认态：3 卡两列、Default 选中、无角标 |
| `skingrid_selected_state.jpg` | 选中态：Ocean 描边 + 对勾，Default 无对勾 |
| `skingrid_restricted_state.jpg` | 受限态：Midnight 角标（Dark only），卡片未灰显 |
| `skingrid_long_name_state.jpg` | 长名称态：两列不溢出，名称截断 |
| `skinmenu_icon_trigger_initial.jpg` | 顶栏图标入口（太阳/月亮 + 主色圆点） |
| `skinmenu_panel_opened.jpg` | 桌面 Popover 展开（明暗分段 + 两列网格） |
| `skinmenu_hover_ocean_live.jpg` | 悬停 Ocean：整页转为 Ocean 深色基调 + 卡片描边 |
| `skinmenu_hover_restored.jpg` | 移出后还原为 Default（两张对比可见色相差异） |
| `skinmenu_hover_ocean.jpg` | 悬停过程留档 |
| `skinmenu_narrow_screen_panel.jpg` | 960px 下的 Popover（窄屏分支受限留档，不作通过证据） |

### 机器验证

| 校验 | 结果 |
| --- | --- |
| `npx jest src/layouts src/components/skin-picker src/components/__tests__/theme-provider.test.tsx --silent` | 7 suites / 37 passed |
| `npx tsc --noEmit` | 通过（0 error） |
| `npx eslint <changed files> --ext .ts,.tsx` | 通过（0 error/warning） |
| `node scripts/check-color-tokens.mjs` | 通过，基线 298 未变 |
| `node scripts/check-skins.mjs` | 通过（3 套皮肤 / 2 套自定义 CSS） |
| `npm run build` | 成功（1m14s），仅有既存 chunk >1000kB 体积告警 |
| 产物反查 | `dist/chunk/js/skin-menu-C_X566jP.js` 含 `data-previewing`、`rounded-t-xl`；`dist/chunk/js/locale-zh-*.js` 含「深色专属」→ 新代码确已进入构建产物 |

## 3. 交付物清单

| 类型 | 路径 |
| --- | --- |
| 代码（Provider 预览） | `src/components/theme-provider.tsx` |
| 代码（卡片/网格预览） | `src/components/skin-picker/skin-card.tsx`、`skin-grid.tsx` |
| 代码（双载体外观面板） | `src/layouts/components/skin-menu.tsx` |
| Storybook 四态 | `src/stories/skin-picker.stories.tsx`（Default/Selected/Restricted/LongName） |
| Storybook 交互 | `src/stories/skin-menu.stories.tsx`（IconTrigger/CompactTrigger） |
| 单测 | `src/components/__tests__/theme-provider.test.tsx`、`src/components/skin-picker/__tests__/skin-grid.test.tsx`、`src/layouts/components/__tests__/skin-menu.test.tsx` |
| 手册 | `docs/skin-switcher-manual.md` |
| 调研 | `tests/e2e-tests/outline/skin-switcher-research.md` |
| 大纲 + 差异清单 | `tests/e2e-tests/outline/skin-switcher.md` |
| 用例 | `tests/e2e-tests/cases/skin-switcher/TC-SKIN-0{1,2,3,4}-*.md` |
| Spec（批准门） | `tests/e2e-tests/spec/skin-switcher-spec.md` |
| 截图 | `tests/e2e-tests/results/skin-switcher/`（10 张） |
| 构建产物 | `dist/`（本地构建，未发布） |

## 4. 受限注记（R6）

| 编号 | 注记 | 影响 | 替代证据 |
| --- | --- | --- | --- |
| N-01 | 应用内 `/` 重定向 `/login`；本地 BFF（9390）未运行、仓库无可用测试账号 | 登录后的顶栏/侧栏真实入口无法点验 | 验收改用 Storybook（同一份组件源码 + 真实皮肤 CSS） |
| N-02 | 内置浏览器无法把窗口视口调到 <768px（`window.resizeTo` 被拦、无 `browser_resize` 工具），Storybook 未装 viewport addon | 底部抽屉无实拍 | `skin-menu.test.tsx` mock `useIsMobile` 断言 `role="dialog"` class 含 `bottom-0`、内含 `radiogroup` 与标题 |
| N-03 | 深色基调下 Default 与 Ocean 预览色差较小 | 目视判定需两图对照 | 悬停卡片描边 + 02-01/02-02 两图色相对比 |
| N-04 | 未做生产部署 | 本轮无线上环境变更 | 本地 `dist/` 构建 + 产物反查；发布链属独立流程，未授权 |
| N-05 | 未跑全仓 Jest（体量大），只跑受影响域（layouts + skin-picker + theme-provider） | 理论存在跨域回归风险 | 该域覆盖所有改动文件与两个接入点（顶栏 / 后台侧栏） |

## 5. 遗留建议（不阻塞）

1. 移动端抽屉底部未处理 iOS 安全区，建议后续加 `env(safe-area-inset-bottom)` 内边距。
2. `useIsMobile()` 首帧恒为 `false`，首屏可能闪一帧桌面浮层；如在意可在 hook 内用 `matchMedia` 同步初始化（属共享 hook，需单独评估影响面）。
3. 建议给 Storybook 装 `@storybook/addon-viewport`，用 390×844 预设把窄屏载体纳入常规视觉回归（可解 N-02）。
4. 若后续要做 Chromatic 快照，`skin-menu.stories.tsx` 会写 `documentElement[data-skin]`，需在 story 里显式复位或改用隔离 iframe。

## 6. 九步闭环声明

- 步骤 1–4 产物齐全（调研/手册/检视/用例）；
- 步骤 5 执行 16 例，15 PASS、2 受限、0 FAIL；
- 批准门 spec 已落盘，用户预先授权，未中断执行；
- 步骤 6 修复 D-01/D-02（文档）与 D-03（代码，实现阶段已修）；
- 步骤 7 构建成功、lint/tsc/双守卫全绿、产物反查通过；**未部署**（N-04）；
- 步骤 8 受影响域回归 37 用例全通过；
- 步骤 9 手册↔用例↔实测三方一致（差异已同步修订），截图归档 10 张，项目记忆已更新。
