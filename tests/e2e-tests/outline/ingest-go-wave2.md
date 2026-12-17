# 摄取域 wave2(连接器 runner)——测试大纲(2026-12-17)

> 报告=reports/REPORT-ingest-go-wave2-2026-12-17.md。隔离=e2et6;无 UI 面(R1 以 API/库级验证口径,诊断只读)。

## 组 S1:runner 骨架+Go 活体

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW2-S1-01 | 进程内 WebDAV fixture(httptest+x/net/webdav)→DefaultRunner.SyncOnce→文档集合断言(名称+数量+扩展) | P0 |
| TC-IGW2-S1-02 | registry 全量实例化:builtin 注册表逐 type ConfigFactory 构造成功(除需外部凭据者按 R6 登记跳过口径) | P1 |
| TC-IGW2-S1-03 | 批次耗尽语义:NextBatch 迭代至空;Close 无泄漏(runtime 统计或接口约定断言) | P1 |

## 组 S2:双面对拍

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW2-S2-01 | fixture server 起服→Go SyncOnce JSON→python WebDAVConnector JSON→文件名集合+数量 diff=一致 | P0 |

## 组 S3:wave1 遗留补跑

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW2-S3-01 | TC-IGW-S3-02(webdav fixture 活体)补跑=本大纲 S1-01 | P0 |
| TC-IGW2-S3-02 | TC-IGW-S3-03(python 对拍)补跑=本大纲 S2-01 | P0 |

## 组 S4:回归与边界

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW2-S4-01 | dsl 全仓构建+syncer/dao/entity 测试回归 | P0 |
| TC-IGW2-S4-02 | 生产零影响断言(无部署清单变更) | P0 |
