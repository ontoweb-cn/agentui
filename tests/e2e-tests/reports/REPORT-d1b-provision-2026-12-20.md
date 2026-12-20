# REPORT — D1b 租户 key 发放工具(九步交付)

- 模块:`d1b-provision` | 执行:2026-12-20 | 分支:simon(b29bf0a)
- Spec:tests/e2e-tests/spec/d1b-provision-spec.md(预授权,范围=文档+脚本+dry-run;**真实发放不在本批**)

## 1. 结论摘要

| 交付项 | 处置 | 验收证据 |
|---|---|---|
| 分析文档 | docs/d1b-tenant-key-provisioning.md | D1b 机制/五步 runbook/v0.8.4 交互点/FAQ |
| 发放脚本 | scripts/d1b-provision-tenant-keys.mjs(零依赖 node ESM) | self-test 12/12 |
| F-1 凭据固化缺陷 | 修复(模块加载期 const → 惰性 ragCreds()) | self-test 9/12→12/12 |
| F-2 fetchJson 无 headers | 修复(登录链需要) | 同上 |
| S4-2 断言过严 | 用例口径修订(附回归修订行) | dry-run 允许登录 POST,数据写端点零 POST |
| RAG_API_TOKEN 直连 | 新增(生产 pod 无 RAG 凭据,对齐 BFF token fallback 概念) | self-test 保持 12/12 |
| 生产 dry-run | pod 内 e2e-d1b-probe 探针租户 | aistack 侧 plan 产出、零写、pod /tmp 已清 |

## 2. 用例执行结果

| 组 | 例数 | 结果 |
|---|---|---|
| TC-D1B-S1~S5(self-test 桩) | 12 | 全绿(S-selftest.txt) |
| TC-D1B-P1(生产 dry-run 只读) | 1 | 过(P1-dryrun.txt;R6-1 rag 侧跳过) |

## 3. 交付物清单

脚本+文档+九步资产(outline/cases/spec/results/REPORT),均在 simon b29bf0a。

## 4. 受限注记

- **R6-1 RAG 侧现状读未执行**:生产 pod 无 RAG_API_TOKEN/INTELLECT_RAG_ADMIN_EMAIL/PASSWORD(HARNESS_INTELLECT_RAG_ADMIN_TOKEN 亦缺,BFF 靠用户 JWT 透传)——dry-run 仅 aistack 侧 plan;rag 侧形状已由 self-test 桩全覆盖,真实发放前运维提供凭据其一即可。
- **R6-2 真实发放不在本批**:按 spec 范围裁定,等用户给租户清单并发话;脚本默认 dry-run+apply 双确认(D1B_APPLY=YES)。
- **R6-3 metered_usage 报表消费面**未核实(原 doc §8.7 遗留)。

## 5. 遗留建议

1. 租户清单盘点→真实发放(P1 全流程验证);2. fallback 白名单(RAG_GO_EMBEDDING_FALLBACK_TENANTS)随发放部署;3. key 轮转 runbook。

## 6. 九步闭环声明

九步 1-9 全部执行;手册↔用例↔实测三方一致(文档 §3/§5 ↔ TC-D1B-S1~S5 ↔ self-test 12/12+P1 dry-run);三条受限注记如实登记。
