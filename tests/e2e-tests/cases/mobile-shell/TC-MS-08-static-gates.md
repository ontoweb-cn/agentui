# TC-MS-08 · 静态门禁与产物反查

> 模块：`mobile-shell` · 2026-12-10 · 关联：[测试大纲](../../outline/mobile-shell.md) · 手册：[导航与页面框架 v1.2](../../../../docs/mobile-shell-manual.md) §1「刘海屏适配」
> 执行：`node tests/e2e-tests/fixtures/mobile-shell/run.mjs --dist <构建产物> --label <标签> --only TC-MS-08`（加 `--with-gates` 运行 jest）
> 隔离声明：只读构建产物与 git 差异 · 原生弹窗：无
> 结果：`results.md`

---

| # | 验证点 | 操作 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|---|
| 01 | viewport 含安全区声明 | 读构建产物的 `index.html` | viewport meta 含 `viewport-fit=cover` | §1 刘海屏适配 | FAIL |
| 02 | 产物反查 | 在产物 JS 里搜新串 | 能搜到 `app-menu-button` 与 `-mobile-tabs`（新代码确实进了产物） | §3.2、§3.3 | FAIL |
| 03 | 锁定目录无改动 | `git diff --stat cf3e901 -- src/components/ui` | 输出为空 | — | PASS |
| 04 | 壳层相关 jest 套件 | `CI=1 npx jest src/layouts src/pages/next-chats/chat src/pages/dataset` | 全部通过 | — | 改动前无对照 |

说明：类型检查、lint、全量 jest 不在执行器里，回归口令见大纲 §5。
