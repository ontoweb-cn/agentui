# Spec：identity 域双源/双身份防护批（uid-sync-guard，2026-12-21）

> 九步交付。依据=docs/uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md §7 建议
> 中可代码化四项。批准门=用户指令"针对上述分析调用九步交付技能完善项目代码"即批。
> 批准后连续执行至收口。

## 0. 缺陷清单（编号化）

| ID | 级别 | 缺陷 | 证据 |
|---|---|---|---|
| F-UDS-01 | P2 | 同步器对非本源行（人工 SQL 行 source='local'）零检测零记账——双身份行静默共存 | 分析文档 §6.2（1303027/simon 双行实锤；identity_conflict=0） |
| F-UDS-02 | P2 | 跨源同身份（同 email/同 display 跨 source）不记账——identity_conflict 只记 email 双账号 | sync.go detectEmailConflicts 仅同源比对 |
| F-UDS-03 | P1 | 上游模式 identity_tenant 无行时随机 NewID() 建租户（fail-open）——成员关系可能挂错租户（A1 R-04） | sync.go:249-260 ensureTenant→createTeamTenant NewID |
| F-UDS-04 | P2 | dsl 断言验签通道代码就绪但三键未下发（DSL_UID_* 零配置） | 产线 dsl-service env 实查仅 DSL_AUTH_TOKEN |

## 1. 修复方案（含取舍）

- **C1（F-UDS-01）**：Syncer 增 `detectForeignRows`——每轮扫 `identity_user WHERE source <> s.source`，
  逐行 WARN + `foreign_source_row` conflict 记账（复用 recordConflictOnce 幂等）。挂点=
  syncAll 尾部 detectEmailConflicts 旁。取舍：只记不删（人工行可能是 #20 类有意修复，
  删除权留人工）。
- **C2（F-UDS-02）**：detectForeignRows 内对每条外来行与本轮 members 按 email/display
  匹配 → 命中记 `cross_source_identity`（detail 带 upstream_external/matched_by）。取舍：
  增量轮只对增量批次匹配（全量轮覆盖全员），记录为已知限制。
- **C3（F-UDS-03）**：ensureTenant fail-closed 化——新 env `KB_IDENTITY_EXPECTED_TENANT_ID`
  （cfg.IdentityExpectedTenantID）：无行+有期望=按期望 id 建；无行+无期望=**报错拒随机**；
  有行+期望不一致=报错；有行+无期望=照旧（向后兼容+logf 提示）。helm：values
  `identity.expectedTenantID`（非空才渲染）+values-aiwust 置 254da14ce71edb78cee67d5ee394649c。
- **C4（F-UDS-04）**：values-aiwust dslService.env 增 `DSL_UID_EXPECTED_ISS`（signer URL）
  +`DSL_UID_EXPECTED_AUD: "dsl"`；公钥 `DSL_UID_ASSERTION_PUBLIC_KEY` 经 provision 脚本
  从 intellect-rag-rag-go-secrets/RAG_UID_ASSERTION_PUBLIC_KEY 复制进 dsl-service-secrets
  （dsl env 全走 secretKeyRef 渲染，模板零改动）。部署顺序=先 provision 后 helm upgrade
  （键缺失 pod 起不来，同 F-DSS 家族纪律）。行为影响=零（无人向 dsl 发断言，legacy
  headers 缺省 true；通道武装为演进预留）。

## 2. 验证计划

- 单测（identity 包内 sqlite 夹具，同 store_authversion_test.go 形态）：
  ensureTenant 四分支（拒随机/按期望建/不一致报错/无期望照旧）+ detectForeignRows
  （外来行记账+跨源匹配+幂等+干净投影零记账）。
- 构建：go build ./... + go vet + gofmt（kb-app gate 口径）。
- helm：template 渲染通 + 新键出现在 dsl-service env/KB_IDENTITY_EXPECTED_TENANT_ID。
- 产线数据面：provision 脚本实跑（增量补 dsl 三键）留待发版窗（本批不触产线 secrets
  ——避免与 v0.8.7/下一班列车窗口冲突，登记部署顺序）。

## 3. 报告与归档路径

- REPORT=agentui tests/e2e-tests/reports/REPORT-uid-sync-guard-2026-12-21.md
- cases=tests/e2e-tests/cases/uid-sync-guard/TC-*.md；本 spec 即大纲（后端批，UI 手册
  不适用=R6 注记：分析文档 docs/uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md
  承担设计底档角色）。
