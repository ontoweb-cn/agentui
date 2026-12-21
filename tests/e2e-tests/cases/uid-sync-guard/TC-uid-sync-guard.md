# TC-uid-sync-guard（identity 域双源/双身份防护批，2026-12-21）

> 后端批：测试资产=identity 包单测（internal/identity/sync_guard_test.go，SQLite 夹具）。
> UI/E2E 手册不适用=R6 注记：设计底档=agentui docs/uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md。
> 隔离：全部用例自建临时 SQLite 库（t.TempDir），用例结束自动清理（R3/R5 满足）。

## TC-UDS-1 ensureTenant fail-closed 四分支（F-UDS-03/C3）

| # | 操作 | 预期 |
|---|---|---|
| 1 | 空 identity_tenant + 无期望 id → ensureTenant | 报错"拒绝随机建租户"，表零行 |
| 2 | 空表 + 期望 id（254da14c…）→ ensureTenant | 按期望 id 建行，singleton_mode=uid |
| 3 | 既有行 aaaa… + 期望 bbbb… → ensureTenant | 报错"不一致"（部署自检） |
| 4 | 既有行 + 无期望 → ensureTenant | 照旧返回既有 id（向后兼容） |

验证函数：TestEnsureTenantFailClosedWithoutExpected / CreatesWithExpectedID /
MismatchFails / ExistingNoExpectedOK。

## TC-UDS-2 外来行检测+跨源记账（F-UDS-01/02/C1+C2）

| # | 操作 | 预期 |
|---|---|---|
| 1 | 播种 uid 行+人工行（同 email）+本轮 members 命中 → detectForeignRows | 人工行记 foreign_source_row ×1 + cross_source_identity ×1（matched_by=email）；本源行零记账 |
| 2 | 重跑同态 | 记账不堆叠（recordConflictOnce 幂等） |
| 3 | 干净投影（全本源）→ detectForeignRows | 零冲突行 |

验证函数：TestDetectForeignRowsRecordsAndCrossMatches / CleanProjection。

## TC-UDS-3 记账失败不拖死同步（语义钉）

| # | 操作 | 预期 |
|---|---|---|
| 1 | DROP identity_conflict 制造 lookup 失败 → detectForeignRows | 函数不报错（recordConflictOnce 只记日志）——"记账失败不 fail 同步"语义钉 |

验证函数：TestDetectForeignRowsSkipsOnConflictLookupFailure。

## TC-UDS-4 helm 渲染（F-UDS-03/04 部署面）

| # | 操作 | 预期 |
|---|---|---|
| 1 | helm template -f values-aiwust.yaml | KB_IDENTITY_EXPECTED_TENANT_ID=254da14c… 渲染（env.yaml）；dsl-service-env secret 含 DSL_UID_EXPECTED_ISS/AUD，deployment secretKeyRef 引用 |
| 2 | provision 脚本 bash -n + 增量/重建双路径读码 | NEED 数组含 DSL_UID_ASSERTION_PUBLIC_KEY；增量 case 从 rag-go-secrets 复制；重建分支 python 清单+env 传递同步 |

## 回归记录（2026-12-21）

- go test ./internal/identity/ -count=1 → ok（全量，含既有套件）
- go build ./... / go vet ./... / gofmt → 零输出全绿
- helm template → exit 0，新键渲染实证；helm lint 报错=预存怪癖（rag-go.yaml 多文档
  分隔符，stash 验证与本批无关）
