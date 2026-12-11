# TC-MP-03 · 桌面回归（五个子页 × 三档屏宽）

> 模块：`mobile-pages` · 2026-12-11 · 关联：[测试大纲](../../outline/mobile-pages.md) · 手册：[逐项适配 v1.1](../../../../docs/mobile-pages-manual.md) §4
> 执行：`node tests/e2e-tests/fixtures/mobile-pages/run.mjs --dist <改动后产物> --baseline-dist <改动前产物> --label <标签> --only TC-MP-03`
> 隔离声明：不产生业务数据；截图前注入一段禁用动画与过渡的样式，其余只读
> 结果：`results.md` · 截图：`.tmp/mobile-pages-shots/<标签>/TC-MP-03-<子页>-<屏宽>-{before,after}.png`
> 前置：改动前产物构建自 `simon` @ `7324541`；两份产物由同一份桩数据、同一个桩进程代码应答

---

| 页面 | 路由 | 1440×900 | 1024×900 | 768×1000 |
|---|---|---|---|---|
| 文件列表 | `/dataset/files/e2e-shell-kb-1` | TC-MP-03-files-1440 | TC-MP-03-files-1024 | TC-MP-03-files-768 |
| 检索测试 | `/dataset/retrieval/e2e-shell-kb-1` | TC-MP-03-retrieval-1440 | TC-MP-03-retrieval-1024 | TC-MP-03-retrieval-768 |
| 日志 | `/dataset/logs/e2e-shell-kb-1` | TC-MP-03-logs-1440 | TC-MP-03-logs-1024 | TC-MP-03-logs-768 |
| 配置 | `/dataset/configuration/e2e-shell-kb-1` | TC-MP-03-configuration-1440 | TC-MP-03-configuration-1024 | TC-MP-03-configuration-768 |
| 历史版本 | `/dataset/versions/e2e-shell-kb-1` | TC-MP-03-versions-1440 | TC-MP-03-versions-1024 | TC-MP-03-versions-768 |

每项的判定（鼠标环境、像素比 1、同一份桩数据）：

| 判定 | 阈值 | 说明 |
|---|---|---|
| 整图逐像素 | 变化不超过 0.02%（Lab 色差 ≥ 2.3 记为变化） | 这一批不动顶栏，所以顶栏也参与比对（阶段一的 TC-MP-07 把顶栏排除在外） |
| 顶栏几何 | 位置与高度逐项相等（容差 1px） | 改动给顶栏加了一个尺寸观察器，不能带来视觉变化 |
| 侧栏几何指纹 | 侧栏内头部、底部、导航、链接、按钮的位置尺寸逐项相等 | 取自共用件 `compareAsides` |

三档屏宽各取一种形态：1440 是内联导航 + 256px 左侧栏；1024 是内联导航的断点右侧；768 是菜单抽屉 + 左侧栏的断点右侧（手机形态的断点左侧由 TC-MP-01 覆盖）。

证据文件：`results.md` 说明列（差异占比、差异聚集块坐标）；截图前后各一张。
