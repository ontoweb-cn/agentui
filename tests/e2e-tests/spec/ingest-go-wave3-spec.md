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

## 6. 质量与安全评审(2026-12-17,对 a855733+e824ede)

**安全:无 P0/P1 可利用项**:
- 生命周期原子性:ClaimTask=上游事务内行锁+状态机校验(scheduled→running)+同连接器互斥(running 同源计数)——runner 侧仅按 Claimed 结果推进,无 TOCTOU;认领互斥用例补齐(NotClaimableWhenRunning PASS)。
- 凭据面:Factory 路径解密仅在连接器包内(taskContext.Connector.Config→Decrypt),错误消息仅入库不外呼;Bootstrap 无凭据接触。
- 错误入库边界:HandleTransientFailure/FailTask 落 error_msg 的 syncErr.Error() 可能含远端 URL 片段——与上游 C5 同型(服务端审计面,不透传调用方);runner 为库形态无 HTTP 面,无外泄通道。

**质量**:
- drain 抽取后 SyncOnce/SyncByTaskContext/RunDueTask 三路径共享同一排空语义;OnDocument 逐文档失败=计数不中断(C5 逐 pair 口径),整轮失败=瞬态/终态落账分层正确。
- 集成测试=sqlite 全链真实生命周期(认领互斥/完成/瞬态重排三例全绿);vet/gofmt 净。

**发现项**:
- **D-IGW-12(P2,wave4 对齐项)**:drain 对单文档 Fetch 失败=整轮 abort→瞬态重试;上游/C5/python 语义=计 failed_docs+fetch_retry_set 续跑。保守但与生产语义不一致——wave4 接线时 drain 改逐文档计数+retry set 回填(CompleteSyncTask 已有该参数)。
- P3 pollEnd=认领时刻(保守 at-least-once:下轮窗口重叠重读,无丢失;非精确 at-least-once 水位)——语义注记。
- P3 errorClass 硬编码 "sync"(上游分类粒度:transient/permanent 等——wave4 细化)。
- P3 Bootstrap 内部 context.Background()(bootstrap 期迁移不响应取消——启动期一次性,可接受)。
- ✅ 已修:生命周期测试 SetDB 泄漏清理+认领互斥用例(e824ede)。

## 7. 修复轮(2026-12-17,按 §6 评审意见——dsl a3c6e63 已推远端复核)

| 评审项 | 修复 | 证据 |
|---|---|---|
| D-IGW-12(P2) | drain 改 drainOutcome(docs/failedFetches/err):单文档 fetch 失败=计数续跑+failedFetches 收集;RunDueTask 回填 fetch_retry_set(JSON keys)+failedDocs 含 fetch 失败——对齐上游/C5/python 语义 | retry set 单测:3 文档 1 失败(k2)→done(3)+fetch_retry_set=["k2"]+onDoc 2 次 |
| P3 pollEnd 水位 | 语义注记(runner.go 认领时刻=保守 at-least-once)——代码注释已有,不另改 | — |
| P3 errorClass 硬编码 | 登记 wave4 细化(上游分类:transient/permanent);本批不改 | — |
| P3 Bootstrap context | 登记(启动期一次性);本批不改 | — |
| ✅ 已修(前笔) | 生命周期测试 SetDB 泄漏清理+认领互斥用例(e824ede) | — |

回归:五套件全绿(syncer 1.1s/connector 3.3s/dao 0.9s/entity 0.85s/models 6.1s)+全仓 CGO_ENABLED=0 构建绿。**发现副产品**:Registry.Open(taskContext) 只查 Factory 表不查 ConfigFactory(分派不对称,上游设计如此)——wave4 接线注册时按 Factory 形态。

## 8. 质量与安全评审(2026-12-17,对 D-IGW-12 扩展批 rag a3c6e63..da1f44c 系)

**安全:无 P0/P1 可利用项**:
- 跨语言哈希一致性实证:python xxhash.xxh128("old")=`1bcbfc…bf40` == Go zeebo/xxh3 Hash128("old") ——content_hash 跳解析/比对对 python 建的行完全兼容(双跑期安全的关键前提)。
- SQL 全参数化(DocumentRowsForSource/UpdateDocumentPatch 三列);无拼接标识符。
- 更新路径作用域锚定:行快照按 kb_id+source_type 查询,同名命中只在同源命名空间内——无跨源覆写面。
- 原地覆写=同 bucket 同 key(行 Location),无孤儿对象;Put 失败→行不动(一致性保住)。
- 供应链零增量;vet/gofmt 净;office_oxide CGO 头=预存环境项(CGO_ENABLED=0 绕开)。

**质量**:
- 生命周期状态机(claim→run→settle)事务语义沿用上游 dao(行锁+CAS+唯一 running 约束);sqlite 全链测试三例绿;认领互斥/瞬态重排/终态 fail 三态齐。
- 方言感知迁移(PG IF NOT EXISTS text/mysql longtext/sqlite AddColumn)=生产 42704 实证修复,幂等复跑绿。
- parserIDFor:python get_parser 正则表移植(qa/visual/aural/presentation/email);Contains vs $ 锚定微差=.bak 类误判 qa(仅影响 parser 选择,不涉安全)。

**发现项**:
- P3 pollEnd=认领时刻(保守 at-least-once,重叠重读无丢失;上游精确水位=下条 scheduled 行 poll_range_start 传递——wave4 接线时对齐)。
- P3 parserIDFor 未锚定行尾(见上);P3 errorClass "sync" 硬编码(wave4 细化);P3 Bootstrap context.Background()(启动期一次性)。
