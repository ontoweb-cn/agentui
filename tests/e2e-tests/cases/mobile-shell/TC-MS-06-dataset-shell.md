# TC-MS-06 · 知识库详情页壳

> 模块：`mobile-shell` · 2026-12-10 · 关联：[测试大纲](../../outline/mobile-shell.md) · 手册：[导航与页面框架 v1.2](../../../../docs/mobile-shell-manual.md) §3.6
> 执行：`node tests/e2e-tests/fixtures/mobile-shell/run.mjs --dist <构建产物> --label <标签> --only TC-MS-06`
> 隔离声明：不产生业务数据；桩图谱为空，所以页签固定 5 个 · 原生弹窗：无
> 结果：`results.md` · 截图：`.tmp/mobile-shell-shots/<标签>/TC-MS-06-*.png`
> 前置：同 TC-MS-01；详情页 `/dataset/files/e2e-shell-kb-1`

---

| # | 验证点 | 操作 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|---|
| 01 | 手机上名称加页签条 | 390px 打开知识库详情 | 5 个页签都带文字；没有左侧栏；内容区排在页签条下方、贴页面左边缘（x 不超过 12px）。内容自身的宽度只如实记录：当前为 880px，超出视口，属于阶段二 | §3.6 第 2 步 | FAIL（侧栏 256px；内容区被撑到 880px） |
| 02 | 点页签跳转并高亮 | 点「检索测试」 | 跳到 `/dataset/retrieval/…`；高亮更新 | §3.6 第 3 步 | FAIL（无页签条） |
| 03 | 768px 保持原样 | 768px 打开详情 | 256px 左侧栏，至少 5 项带文字；没有页签条 | §3.6 第 4 步 | PASS |

证据文件：`results.md` 说明列；截图 `TC-MS-06-01-dataset-tabs.png`、`TC-MS-06-02-testing-tab.png`。

> 回归修订日期：2026-12-10 首轮用例把详情路由写成了 `/dataset/dataset/:id`（实际是 `/dataset/files/:id`、检索测试是 `/dataset/retrieval/:id`），页面落到 404；已更正路由。
>
> 回归修订（2026-12-10，第二轮之后）：01 的判定由「内容区宽度不小于 366px」改为「排在页签条下方、贴左」。原判定在内容区被撑到 880px 时也会通过（880 ≥ 366），与标题里的「内容区占满」不符。壳的修复只保证侧栏不再占位；页面内的固定宽度是遗留问题，见报告「遗留」一节。（2026-12-11 补注：已在阶段二第 1 项处理，判定见 [TC-MP-01](../mobile-pages/TC-MP-01-dataset-pages.md)；本条仍只判壳的位置。）
