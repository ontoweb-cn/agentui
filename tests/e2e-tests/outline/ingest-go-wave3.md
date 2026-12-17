# 摄取域 wave3(生产生命周期)——测试大纲(2026-12-17)

> 报告=reports/REPORT-ingest-go-wave3-2026-12-17.md。sqlite 全链集成(R3=e2et6 前缀行,用例内自建自清=内存库天然隔离)。

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW3-S1-01 | 生命周期闭环:claim→Factory 实例化(凭据解密)→排空→OnDocument 落位→CompleteSyncTask=done;文档集合 3 | P0 |
| TC-IGW3-S1-02 | 失败路径:Validate 失败→瞬态重排(scheduled)/终态 fail 双合法落账 | P0 |
| TC-IGW3-S1-03 | Bootstrap:迁移幂等+Ensure 过(迁移测试 migrations_test 覆盖) | P0 |
| TC-IGW3-S2-01 | 全仓 CGO_ENABLED=0 构建+五套件回归 | P0 |
