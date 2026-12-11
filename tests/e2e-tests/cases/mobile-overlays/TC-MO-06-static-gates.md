# TC-MO-06 · 静态门禁与产物反查

> 模块：`mobile-overlays` · 2026-12-11

| # | 验证点 | 操作 | 预期 | 基线 |
|---|---|---|---|---|
| 01 | 锁定目录无改动 | `git diff --stat 86d6069 -- src/components/ui` 与 `git status --porcelain -- src/components/ui` | 都为空 | PASS |
| 02 | 产物反查（本批新串） | CSS 查 `pointer-coarse`（数量增加）与 `env(safe-area-inset-bottom)`；JS 查「建议在桌面端使用」 | 都能找到 | FAIL（基线自比全缺） |
| 03 | jest（`--with-gates`） | `CI=1 npx jest --silent --forceExit src/layouts src/pages src/components` | 两行汇总全过 | PASS（33 套 / 417 项） |
| 04 | tsc（`--with-gates`） | `npx tsc --noEmit` | 退出码 0 | PASS |

> 说明：03 只认 `Test Suites:` / `Tests:` 两行汇总（门禁输出收尾告警含 failed 字样，阶段一教训）。
