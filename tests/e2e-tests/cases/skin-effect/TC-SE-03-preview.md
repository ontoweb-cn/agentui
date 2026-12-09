# TC-SE-03 · 悬停预览

> 模块：`skin-effect` · 2026-12-09 · 关联：[测试大纲](../../outline/skin-effect.md) · 手册：[皮肤切换 v2](../../../../docs/skin-switcher-manual.md) §3.4
> 执行：`node tests/e2e-tests/fixtures/skin-effect/run.mjs --dist <构建产物> --label <标签> --only TC-SE-03`
> 隔离声明：只读写浏览器 `localStorage` 的外观键，不产生业务数据 · 原生弹窗：无
> 结果：`results.md` · 截图：`.tmp/skin-effect-shots/<标签>/TC-SE-03-*.png`

---

前置：深色 + TGC（已提交），面板打开。悬停用真实鼠标移动事件，停在卡片中心。

| # | 验证点 | 操作 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|---|
| 01 | 悬停 Ocean | 鼠标移到 Ocean 卡片，停 350ms | `<html>` 的 `data-skin` 变为 `ocean`；状态栏显示「预览中 + Ocean」；本地存储仍是 `tgc` | §3.4 | PASS |
| 02 | 依次悬停 Graphite、Default | 鼠标依次移到两张卡片 | 预览跟随；预览 Default 时不带 `data-skin` 属性 | §3.4 | PASS |
| 03 | 移出卡片 | 鼠标移出视口 | 回到已提交的 TGC；状态栏回到操作提示 | §3.4 | PASS |
| 04 | 快速划过 | 连续移到 Ocean、TGC 卡片 | 停在最后悬停的皮肤上，不残留中间态 | §3.4 | PASS |
| 05 | 关闭面板 | Esc | 仍是已提交的 TGC，存储不变 | §4「预览过程中关闭面板」 | PASS |

回归关注：换肤加了过渡之后，悬停预览仍是「移出即还原」；过渡只影响颜色变化的过程，不影响终态。

证据文件：`results.md` 各行说明列（`data-skin`、状态栏文案、存储值）。
