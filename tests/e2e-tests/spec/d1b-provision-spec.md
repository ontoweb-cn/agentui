# D1b 租户 key 发放工具 — Spec(批准门)

- 日期:2026-12-20 | 状态:**已批准**(用户指令"将上述分析保存到文档,调用九步交付技能实施"=预授权;范围裁定见 §1)
- 大纲/用例:tests/e2e-tests/outline/d1b-provision{,-research}.md、cases/d1b-provision/
- 文档:docs/d1b-tenant-key-provisioning.md(分析+手册一体)

## 1. 范围裁定(关键)

**本批交付=分析文档 + 发放脚本 + self-test 桩测试 + 生产 dry-run 只读实证。**
**真实发放(建号/铸 key/写 kb 三表)不在本批**——那是改生产数据的外发操作:脚本以 dry-run 为默认,`--apply` 需 `D1B_APPLY=YES` 双确认;真实执行=用户给出租户清单并发话后单独进行。R1 口径声明:本模块是运维工具,无 UI,用例=脚本自测+生产只读 dry-run(工具类模块口径)。

## 2. 基线执行结果(9步-5,含修复轮)

- 初轮 self-test 9/12→发现缺陷 F-1(RAG 凭据模块加载期固化,桩 env 注入无效)→修复(惰性 ragCreds())→11/12→用例口径修订 S4-2(dry-run 允许 RAG 登录 POST,数据写端点必须零 POST;用例文件已附回归修订行)→**12/12 全绿**(results/d1b-provision/S-selftest.txt)。
- F-2 代码自查修复:fetchJson 未暴露 headers(登录链需要)。

## 3. 交付物与验收

| 交付 | 路径 | 验收 |
|---|---|---|
| 分析文档 | docs/d1b-tenant-key-provisioning.md | D1b 机制/五步 runbook/v0.8.4 交互点(第 3 步改道直连 rag-go)/用法/FAQ |
| 发放脚本 | scripts/d1b-provision-tenant-keys.mjs | --self-test 12/12;dry-run 默认;--apply 双确认;幂等(号/key/行三级跳过);永不删除;失败不中断 |
| 生产 dry-run | results/d1b-provision/P1-dryrun.txt | pod 内零写产出 plan(e2e 前缀探针租户) |

## 4. 落地与报告路径

提交 simon 推远端;报告 tests/e2e-tests/reports/REPORT-d1b-provision-2026-12-20.md;记忆更新(gateway 记忆 D1b 工具就绪状态)。
