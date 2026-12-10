# TC-MP-04 · 静态门禁与产物反查

> 模块：`mobile-pages` · 2026-12-11 · 关联：[测试大纲](../../outline/mobile-pages.md)
> 执行：`node tests/e2e-tests/fixtures/mobile-pages/run.mjs --dist <构建产物> --label <标签> --only TC-MP-04 [--with-gates]`
> 隔离声明：只读；jest 与 tsc 在仓库根目录执行

---

| # | 验证点 | 操作 | 预期 | 基线 |
|---|---|---|---|---|
| 01 | 锁定目录无改动 | `git diff --stat 7324541 -- src/components/ui` 与 `git status --porcelain -- src/components/ui` | 都为空（已提交的与工作区里未提交的一起看） | PASS |
| 02 | 产物反查 | 在构建产物的 `.css` 里找 `pointer:coarse`，在 `.js` 里找 `--app-topbar-bottom` | 都能找到：前者是行内操作触屏常显的规则，后者是顶栏下沿变量 | FAIL（产物里没有） |
| 03 | jest（`--with-gates`） | `CI=1 npx jest --silent --forceExit src/pages/dataset src/layouts` | 只认两行汇总：`Test Suites: N passed, N total` 与 `Tests: N passed, N total` | 基线未执行 |
| 04 | tsc（`--with-gates`） | `npx tsc --noEmit` | 退出码 0 | 基线未执行 |

证据文件：`results.md` 说明列。

> 说明：03 不拿整段输出匹配 `failed`——收尾的「worker 未优雅退出」告警里有这个字样，阶段一因此误判过一次。
