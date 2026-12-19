# v0.8.3 网关同步激活批 — Spec(批准门)

- 日期:2026-12-19 | 状态:**已批准**(用户会话预授权"按推荐意见实施",范围=用户列的五项清单)
- 大纲/用例:tests/e2e-tests/outline/v083-gateway-sync{,-research}.md、cases/v083-gateway-sync/
- 手册:docs/v083-gateway-sync-manual.md

## 1. 基线执行结果(9步-5)
- TC-V83-G2:存量同步器 vitest 8/8 绿(results/v083-gateway-sync/G2-baseline-vitest.txt)。
- TC-V83-R1:路由改名定向 jest 43/43 绿(R1-route-rename-jest.txt);bff plugins.test.ts 65/65 绿(前轮)。
- 缺陷证据:静态实锤 `runSyncCycle` 调 `buildSyncPlan(routes, true)`(aistack-sync.ts:227)与文件头注释"缺则 PUT 创建"矛盾;`gatewayGet` 注入未调用(:331)。

## 2. 缺陷清单与修复方案

| 编号 | 级别 | 缺陷 | 修复方案 | 取舍说明 |
|---|---|---|---|---|
| F-1 | P1 | 同步器永不 createProvider(全新部署 404 隐患);key 每轮覆盖运维手工 key;已存在模型每轮 PUT enabled=true 回滚手工停用 | 每轮先 GET `/v1/admin/providers` 判 aistack 是否存在→缺则创建并**仅在该轮**写 key;GET 该 provider 现有 models→**已存在的跳过**,只 upsert 新模型 | "存在即不动"近似设计要求 3 的 source=sync 语义,不新增网关 schema 字段;代价=aistack 改模型元数据(如上下文长度)不再传播——若需传播,管理员手工删行后同步轮会重建。key 不再每轮覆盖,换 key 走手工(与设计要求 4 一致) |
| F-2 | P2 | 双轨无显式说明(手册§3 承诺) | GatewayProviderPanel 顶部加 i18n 说明行(zh/en) | S3b 全量落地;S3a 只立项评估不动代码 |
| D-1 | 文档 | S3a 评估缺失 | docs/gateway-chat-dual-track-s3a-assessment.md | 立项评估,非实现 |

批准口径(用户清单映射):①发版 v0.8.3=批准;②dry-run 观察→拨 DRY_RUN=false=批准(流程见大纲 D1);③createProvider 修复=做;key 覆盖与 enabled 回写=按上表"改"(存在即不动);④S3b 文案=做,S3a=评估文档;⑤wave2=不动。

## 3. 随版范围
- 路由改名 12 文件(工作区,已自测绿);聚合 48dd8d2/同步器 bcb6a9e 已在 simon 随版;九步资产(本 spec/大纲/用例/手册/报告)随仓。

## 4. 部署与激活流程
见 outline/v083-gateway-sync-research.md §3(发版六步+ConfigMap 拨档两阶段);D1 用例为验收。

## 5. 报告与归档路径
- 报告:tests/e2e-tests/reports/REPORT-v083-gateway-sync-2026-12-19.md
- 证据:tests/e2e-tests/results/v083-gateway-sync/
- 记忆更新:agentui-gateway-mode-not-provisioned.md(激活终态)+新增或并入同步器批次要点
