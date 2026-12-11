# TC-MO-04 · 重型页提示与聊天安全区

> 模块：`mobile-overlays` · 2026-12-11 · 关联：[大纲](../../outline/mobile-overlays.md) · 手册：[弹层与次级页面 v1.0](../../../../docs/mobile-overlays-manual.md) §3.5、§3.7
> 执行：`--only TC-MO-04` · R6：安全区 `env()` 在无头环境恒 0，视觉不截证（大纲 §6.2）

| # | 验证点 | 操作 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|---|
| 01 | 知识图谱提示 | 390px 打开知识库的图谱页 | 页面出现「建议在桌面端使用」提示条（`data-testid="desktop-hint"`）；画布仍在 | §3.7 第 1、2 步 | FAIL（无提示） |
| 02 | 桌面无提示 | 1440×900 打开同一页 | 不出现提示条 | §3.7 第 3 步 | PASS（守住了） |
| 03 | 聊天安全区 | 390px 会话页读输入框容器的 `padding-bottom` 与产物 CSS | 产物含 `env(safe-area-inset-bottom)`（聊天输入区规则内）；计算值 ≥ 20px | §3.5 | FAIL（无安全区规则） |

证据：`results.md`；截图 `TC-MO-04-*.png`。
