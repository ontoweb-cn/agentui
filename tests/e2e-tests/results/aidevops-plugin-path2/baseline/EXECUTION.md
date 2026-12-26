# 执行记录（baseline）

- 时间：2026-12-25
- 命令：`node --input-type=module` 前的未实现状态测试（文件已加入但在修复前运行）：`cd bff && npx vitest run src/routes/aidevops-path2.test.ts`
- 结果：**Tests 1 passed / 7 failed**
- 说明：1 项（service 缺省/其他插件保持旧行为）为基线通过；其余 7 项证明 Path-2 缺口（无断言注入、无 401 fail-closed、无 fallback 告警、无 aud 覆盖、/aidevops 路由无用户断言与 401 重试）。
- 原始输出：`baseline/vitest.txt`；修复后输出曾复制为 `baseline/vitest-after-fix.txt`（以 `final/` 为准）。
