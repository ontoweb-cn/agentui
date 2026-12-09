# TC-SE-05 · 换肤过渡

> 模块：`skin-effect` · 2026-12-09 · 关联：[测试大纲](../../outline/skin-effect.md) · 手册：[皮肤切换 v2](../../../../docs/skin-switcher-manual.md) §1「换肤过渡」、§3.2、§3.3
> 执行：`node tests/e2e-tests/fixtures/skin-effect/run.mjs --dist <构建产物> --label <标签> --only TC-SE-05`
> 隔离声明：只读写浏览器 `localStorage` 的外观键，不产生业务数据 · 原生弹窗：无
> 结果：`results.md` · 截图：`.tmp/skin-effect-shots/<标签>/TC-SE-05-*.png`

---

| # | 验证点 | 操作 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|---|
| 01 | 切换时有过渡 | 深色 + TGC，面板打开；真实点击 Ocean 卡片。点击后立即读 `<html>` 的类与 body 的 `transition-duration`，700ms 后再读一次 | 切换瞬间 `<html>` 带 `theme-transition` 类、颜色过渡时长 ≥ 0.2s；700ms 后类已移除 | §1、§3.3 | FAIL（无类，`all 0s`） |
| 02 | 减少动效时不做过渡 | 用 DevTools 模拟系统「减少动效」偏好；真实点击切到 TGC、再点 Graphite | 过渡时长为 0；皮肤照常切换到 Graphite | §1「系统开启“减少动效”时即时切换」 | PASS（基线本来就没有过渡） |

取证说明：过渡类与时长是只读诊断；触发切换的是真实点击。过渡窗口约 240ms，类在 300ms 左右移除，所以「点击后立即读」能落在窗口内。

回归关注：过渡期间悬停预览仍是「移出即还原」（TC-SE-03）；首屏加载不触发过渡（TC-SE-04-02/03 的第一帧即终态）。

证据文件：`results.md` 两行说明列（过渡类有无、`transition-property` 与时长、最终皮肤）。
