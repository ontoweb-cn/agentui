# 摄取域 wave3(生产生命周期接线)——Spec(2026-12-17)

> 前置=wave1(连接器域同步)+wave2(runner 活体+PARITY-OK);用户指令"继续调用九步交付技能实施Wave3"。

## 1. 范围(调研后修正)

**决定性发现**:生产连接器同步已是双执行器并存——①rag-go C5 seam(CronJob→sync-due→`deps.ConnectorSync`=Go 增量导入,rest_api 客户端+SSRF/重试/分页/32MB 帽;缺对象写手=503,与 D-IGW-05 桶缺口同源);②python sync_data_source(39 连接器 Onyx 库,combined pod while-True)。上游 dao/sync_task.go(1486 行)自带完整生产任务生命周期原语(ListScheduledTasks/ClaimTask/GetTaskContext/HandleTransientFailure/CompleteSyncTask)。
**wave3 交付=dsl 生产生命周期库形态**(Bootstrap+SyncByTaskContext+RunDueTask 闭环)+rag-go 接线设计评审材料;**rag-go 二进制接线与生产翻转=wave4**(跨仓依赖/架构方案待拍板,见 §5)。

## 2. 执行结果(dsl main=a855733,远端复核✅)

- `dao.Bootstrap(db)`=SetDB+MigrateConnectorT6Columns+EnsureT6Columns(D-IGW-05 落位;集成方 bootstrap 一次;生产 PG 首跑幂等补列)。
- runner.drain 抽取共享排空+onDoc 逐文档落位钩子(逐文档失败计数不中断,与 C5 逐 pair 口径一致);SyncOnce/SyncByTaskContext 复用。
- `SyncByTaskContext`=Factory 路径(registry.Open(taskContext),凭据经 common.DecryptConnectorCredentials 从连接器行解密)。
- `RunDueTask` 生命周期闭环:ClaimTask(原子认领,同连接器互斥)→GetTaskContext(四行捆绑)→Sync→OnDocument 落位(存储上传/解析入队=集成方承载)→CompleteSyncTask(水位/fetch_retry_set/计数落账)或 HandleTransientFailure(分类重试预算,默认 3)→FailTask。
- 集成测试(sqlite 全链):claim→Factory 实例化→排空→OnDocument 3 份→CompleteSyncTask=done(3);失败路径=瞬态重排(scheduled)/终态 fail 双合法;全仓 CGO_ENABLED=0 构建绿;五套件全绿。

## 3. rag-go 接线设计(评审材料,wave4 执行)

C5 seam 现状:remainingConnectorSync=rag-go 自有 rest_api 客户端(非 dsl 库)。三条路径:
- **A(推荐)rag-go 依赖 dsl 库**:go.mod 增 gitee.com/wustbd/intellect-dsl,C5 的 ConnectorSync 扩展=按 connector.Source 分派到 dsl registry(39 连接器全量 Go 化),Bootstrap 挂 rag-server 启动;跨仓依赖需评审(版本对齐纪律)。
- B sidecar 二进制:cron 改调独立 sync-runner(webdavfixture 同源形态),免跨仓依赖;但与 rag-go 双写 sync_logs 需锁语义对齐(上游 ClaimTask 已是原子)。
- C 维持现状:C5 rest_api-only+python 覆盖其余——python 退场受阻(与本战略冲突,仅作对照)。

## 4. 受限注记(R6)

- R6-W3-01:上游 CompleteSyncTask 水位语义与 python SyncLogsService 行为对拍未做(库形态测试以 sqlite 断言生命周期落账;生产语义对拍随 wave4 接线)。
- R6-W3-02:OnDocument 落位回调在 wave2 测试中=计数;真实存储上传路径由 wave4 集成方实现。
- R6-W3-03:生产双执行器勘验(双跑期谁真正产出/有无重复导入)未完成——连接器行级对拍随 wave4。

## 5. wave4 待办(登记)

路径 A/B 拍板→rag-go(或 sidecar)接线→D-IGW-11 MaxTotalBytes 显式设值→fixture 对拍环境复用→python sync_data_source 退役→parse 链(ingestion/component 189)另批。
