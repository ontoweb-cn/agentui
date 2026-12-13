# TC-SE-06 · 键盘与窄屏

> 模块：`skin-effect` · 2026-12-09 · 关联：[测试大纲](../../outline/skin-effect.md) · 手册：[皮肤切换 v2](../../../../docs/skin-switcher-manual.md) §3.6、§3.7
> 执行：`node tests/e2e-tests/fixtures/skin-effect/run.mjs --dist <构建产物> --label <标签> --only TC-SE-06`
> 隔离声明：只读写浏览器 `localStorage` 的外观键，不产生业务数据 · 原生弹窗：无
> 结果：`results.md` · 截图：`.tmp/skin-effect-shots/<标签>/TC-SE-06-*.png`

---

全部用真实按键 / 鼠标事件（DevTools `Input.dispatchKeyEvent` / `dispatchMouseEvent`）。

| # | 验证点 | 操作 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|---|
| 01 | Tab 到入口后回车展开 | 深色 + Default，面板刚关闭（焦点在入口）；按 Shift+Tab 退开，再按 Tab 走回入口，按回车 | 面板展开，出现皮肤卡片 | §3.6 第 1 步 | PASS |
| 02 | 方向键只移动焦点 | 按 Tab 进入网格；Home 到首卡，再按 →、↓；读焦点卡片的名称与 `<html>` 的皮肤 | 焦点依次 Default → Ocean → TGC；已选皮肤与存储不变 | §3.6 预期结果 | PASS |
| 03 | 回车选中 | 焦点在 TGC 卡片上按回车 | `data-skin=tgc`，存储为 `tgc` | §3.6 预期结果 | PASS |
| 04 | 窄屏底部抽屉 | 视口 390 × 800；点击入口；等入场动画结束后点击 Ocean 卡片；按 Esc | 出现底部抽屉；3 秒内切到 Ocean；Esc 关闭 | §3.7 | PASS |

取证说明：首轮基线里 04 出现过一次误判——抽屉还在入场滑动时就取了卡片坐标，点击落空；属执行器问题，已改为等动画结束并以「3 秒内切到 Ocean」判定，与本功能无关。

证据文件：`results.md` 各行说明列（焦点卡片、`data-skin`、存储值）；截图 `TC-SE-06-0X-mobile-sheet.png`。
