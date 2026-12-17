# 摄取域 wave3(生产生命周期)——运维口径手册(2026-12-17)

## 1. 集成方 bootstrap(一次)
```go
db, _ := gorm.Open(postgres.Open(dsn), ...)   // 生产 PG
if err := dao.Bootstrap(db); err != nil { ... } // SetDB+T6 三列幂等补列+防御检查
runner := syncer.DefaultRunner()
```

## 2. 任务执行(每轮 cron tick)
```go
result, err := runner.RunDueTask(ctx, taskID, syncer.RunTaskOptions{
    SyncOnceOptions: syncer.SyncOnceOptions{FetchBodies: true, MaxTotalBytes: <显式字节上限>},
    OnDocument:      存储上传/解析入队回调, // 逐文档失败计数不中断
    MaxRetries:      3,
})
```
语义:非 claimed=无任务(正常);err 非nil 且 errors.Is(err, syncer.ErrTotalBytesExceeded)=超限(缩窗重试);其余错误→已按分类重试预算落账(预算内重排 scheduled/耗尽 fail)。

## 3. 值班
- 任务态查询=dao.NewSyncTaskDAO(nil).GetTaskStatus(5 scheduled/1 running/3 done/4 fail/2 cancel)。
- 三列迁移落列清单=connector.config_revision/connector2kb.import_mode/sync_logs.fetch_retry_set(幂等,可重复跑)。
- 翻转边界:python sync_data_source 退役前置=D-IGW-05 迁移在生产执行+wave4 接线上线+双跑对拍。
