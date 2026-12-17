# 摄取域 wave3(生产生命周期接线)——调研笔记(2026-12-17)

> 九步交付步骤 1。前置=wave1(112 文件连接器域同步)+wave2(runner 活体+PARITY-OK)。

## 1. 决定性发现:生产同步已是"双执行器并存"

- **rag-go C5 seam(2026-12-09 裁决,已在产)**:CronJob→rag-go `POST /api/v1/connectors/sync-due`(每 5min,实证 200)→`deps.ConnectorSync`(remaining_wiring.go:122)=**Go 增量导入**,实现=rag-go 自有 rest_api 连接器客户端(SSRF/重试/分页/32MB 帽),条件=对象存储写手在位(缺桶=503,即 D-IGW-05/B01 桶缺口同源)。
- **python 面(在役)**:combined pod `rag/svr/sync_data_source.py` while-True 循环经 SyncLogsService 列 due 任务→39 连接器 Onyx 库执行。
- 推论:双执行器并存是既定灰度形态;wave3 的问题不是"从零接线",而是**把 dsl 移植的 39 连接器 Go 库接入统一生命周期,收敛双执行器**。

## 2. 上游任务生命周期(dao/sync_task.go 已随 wave1 同步,1486 行)
ListScheduledTasks(游标)/ClaimTask(原子认领)/GetTaskContext(四行捆绑 SyncTaskContext)/MarkConnectorRunning/HandleTransientFailure(错误分类重试预算)/CompleteSyncTask(水位+fetch_retry_set+计数)/CompletePruneTask/RescheduleClaimed——**生产生命周期原语齐备,runner 只需组装**。

## 3. runner 增量(wave3 交付体)
1. `Bootstrap(db)`(dao):SetDB+MigrateConnectorT6Columns+EnsureT6Columns(D-IGW-05 落位)。
2. `SyncByTaskContext(ctx, taskContext, opts)`:registry.Open(taskContext)(Factory 路径,凭据解密走 common.DecryptConnectorCredentials)→复用 SyncOnce 排空。
3. `RunDueTask(ctx, taskID)`:ClaimTask→GetTaskContext→SyncByTaskContext→CompleteSyncTask/HandleTransientFailure(FailTask)——生命周期闭环。
4. sqlite 集成测试:真实 sync_logs/connector/connector2kb/knowledgebase DDL→插 e2et6 行→webdav fixture→claim→run→complete 断言。

## 4. 接线点与翻转(评审材料,不在本 wave 执行)
- rag-go 侧消费 dsl 库=rag go.mod 增 gitee.com/wustbd/intellect-dsl 依赖(跨仓新依赖,需评审)或 runner 以独立 sidecar/二进制形态由 cron 调(免跨仓耦合)——**两方案待拍板**(spec §5)。
- python sync_data_source 退役前置=双执行器勘验(谁在真正产出)+CronJob 指向翻转。
- 三缺口连接器适配决策随 wave4。

## 5. 风险
- R-W3-01 上游 CompleteSyncTask 语义(水位/retry 预算)与 python SyncLogsService 行为对拍未做——生命周期行为差异登记,不阻塞库形态交付。
- R-W3-02 entity.Knowledgebase 我方是否已移植(wave1 entity 319 文件应含)——实现时核。
