# tgc 皮肤 · 测试大纲

> 模块：`tgc-skin` · 版本：v1.0 · 2026-12-08
> 关联：调研 [tgc-skin-research.md](./tgc-skin-research.md) · 手册 [docs/tgc-skin-manual.md](../../../docs/tgc-skin-manual.md)
> 截图目录：`tests/e2e-tests/results/tgc-skin/`
> 隔离声明：本模块不产生业务数据；用例只读写浏览器 `localStorage` 与构建产物，**不触碰共享/演示数据**（R3/R5）。
> 弹窗约定：本模块无文件上传，不涉及原生对话框（R2 不适用）。
> 环境口径（R6）：**本机没有任何浏览器/Playwright/Puppeteer**，无法产出真实 UI 截图。凡依赖「肉眼看页面」的用例，改为「构建产物反查 + jsdom DOM 断言 + WCAG 对比度计算」三类技术印证，并在报告中列入受限注记。

---

## 1. 手册 ↔ 代码双向检视（步骤 3 产物）

| # | 手册原口径 | 代码事实 | 处置 |
|---|---|---|---|
| D-1 | 「主题切换时颜色平滑过渡，不出现硬切闪烁」 | 全站换肤是**瞬时**生效；仅 `.scrollbar-auto` 的滚动条有 `transition: background-color .2s`（`tailwind.css:373`） | 手册已修订为「立即生效」，并记为设计包「时间连续」差距（P1，不在 P0 范围） |
| D-2 | 「皮肤菜单首行显示当前皮肤名与明暗」 | 面板顶部只有明暗三档；皮肤名出现在入口按钮的 `title`/`aria-label`，以及选中卡片标记 | 手册已修订为「悬停入口按钮或看选中卡片」 |
| D-3 | 未提受限皮肤 | `skin-card.tsx` 对 `modes` 受限的皮肤不触发悬停预览（避免误导性中间态） | 手册补充该边界 |
| D-4 | 未提移动端形态 | 视口 <768px 用底部 Sheet，桌面用 Popover（`skin-menu.tsx` 注释） | 手册补充 |

**反向检视（代码行为 → 手册条目）**：`previewSkin` 不落 storage、不发 `themechange`；`setTheme` 受皮肤 `modes` 约束；默认皮肤不写 `data-skin`；`localStorage` 存值优先于 `defaultSkin` —— 四条均已在手册 §3/§4/§5 有条目。

---

## 2. 用例矩阵（五轴）

| 组 | 主题 | 轴 | 用例 |
|---|---|---|---|
| 01 | 静态门禁与皮肤结构 | 正常 / 错误 | TC-TGC-01-01…05 |
| 02 | 构建与产物 | 正常 / 边界 | TC-TGC-02-01…04 |
| 03 | 运行时 DOM 与持久化 | 正常 / 边界 / 错误 | TC-TGC-03-01…07 |
| 04 | 配色可读性 | 正常 / 边界 | TC-TGC-04-01…03 |
| 05 | 既有功能回归 | 回归 | TC-TGC-05-01…02 |

覆盖说明：
- **正常**：新增皮肤被识别、默认启用、切换生效。
- **边界**：无存储 / 有存储 / 深色 / 受限模式 / 非品牌实例。
- **错误**：非法皮肤 id、门禁脚本不通过。
- **跨模块联动**：品牌开关（`VITE_BRAND`）× 皮肤默认值；插件 `themechange` 事件不受影响。
- **直达入口**：皮肤菜单（顶栏 / 管理员导航栏）与 `localStorage` 直改（仅用于构造前置状态）。

## 3. 预期基线（改动前）

| 用例组 | 改动前预期 |
|---|---|
| 01 | FAIL（无 `tgc` 皮肤，`check-skins` 仍 3 套） |
| 02 | FAIL（产物无 `--bg-base:#faf9f6` 等 tgc 值） |
| 03 | FAIL（默认皮肤始终 `default`，`data-skin` 为空） |
| 04 | 无法评估（皮肤不存在） |
| 05 | PASS（既有皮肤与单测不受影响） |

## 4. 回归口令

```bash
node scripts/check-skins.mjs && node scripts/check-color-tokens.mjs && npx tsc --noEmit
npx jest src/components/__tests__/theme-provider.test.tsx src/layouts/components/__tests__/skin-menu.test.tsx src/utils/__tests__/brand.test.ts
VITE_BRAND=tgc npx vite build --mode production
grep -o -- '--bg-base:#faf9f6' dist/assets/*.css | head -1
```
