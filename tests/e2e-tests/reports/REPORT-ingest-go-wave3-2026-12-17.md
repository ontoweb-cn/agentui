# REPORT——摄取域 wave3(生产生命周期接线)九步交付(2026-12-17)

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| dao.Bootstrap | ✅ SetDB+MigrateConnectorT6Columns+EnsureT6Columns(D-IGW-05 落位) |
| SyncByTaskContext | ✅ Factory 路径(凭据解密走 taskContext.Connector.Config) |
| RunDueTask 生命周期闭环 | ✅ Claim→Context→Sync→OnDocument 落位→CompleteSyncTask/Fail/Transient |
| 集成测试 | ✅ sqlite 全链:闭环=done(3)+OnDocument 3 份;失败=瞬态重排落账;五套件全绿+全仓 CGO_ENABLED=0 构建绿 |
| rag-go 接线设计 | ✅ 三路径(A 依赖 dsl 库[推荐]/B sidecar/C 现状对照)成文待拍板 |
| dsl main | ✅ a855733 已推送远端复核 |

## 2. 决定性调研发现

生产连接器同步=**双执行器并存**:①CronJob→rag-go `POST /connectors/sync-due`(每 5min)→`deps.ConnectorSync`=rag-go 自有 rest_api 客户端的 Go 增量导入(C5 裁决,2026-12-09;缺对象写手=503);②combined pod python sync_data_source(39 连接器 Onyx 库)。上游 dao/sync_task.go(1486 行)生产任务生命周期原语齐备,本 wave 完成 runner 组装。

## 3. 用例执行

TC-IGW3-S1-01 ✅(生命周期闭环=done+OnDocument 3 份);S1-02 ✅(失败=瞬态重排 scheduled 语义实证);S1-03 ✅(migrations_test);S2-01 ✅(五套件+全仓构建)。

## 4. 受限注记

R6-W3-01 上游水位语义 vs python 行为对拍随 wave4;R6-W3-02 OnDocument 存储落位=wave4 集成方;R6-W3-03 生产双执行器勘验随 wave4。

## 5. wave4 待办

路径拍板(A/B/C,见 spec §3)→rag-go 或 sidecar 接线→MaxTotalBytes 显式设值→fixture 对拍复用→python sync_data_source 退役→parse 链(ingestion/component 189)另批→三缺口连接器适配。

## 6. 九步闭环声明

九步执行完毕;wave3 范围(生产生命周期库形态+接线设计)全部交付;rag-go 二进制接线与生产翻转=wave4(架构拍板+二次批准)。
