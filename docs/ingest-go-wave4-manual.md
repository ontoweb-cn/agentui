# 摄取域 wave4(sync-runner)——运维口径手册(2026-12-17)

## 1. 三模式
- report(默认,零写入):SetDB+EnsureT6Columns+due 清单。翻转窗口第 0 步。
- migrate:D-IGW-05 落位(MigrateConnectorT6Columns 幂等补 connector.config_revision/connector2kb.import_mode/sync_logs.fetch_retry_set)。幂等可重复。
- run:⚠ fail-closed 双保险(--max-total-bytes 必填+SYNC_RUNNER_ALLOW_RUN=1)。LogSink 落位=仅记录;生产翻转=真 sink 就位后另行批准。

## 2. 翻转窗口命令
0) 冒烟(只读):`kubectl -n intellect port-forward pod/intellect-rag-postgres-0 15432:5432` 后
   `SYNC_RUNNER_DSN=<worker-db secret DSN 改 127.0.0.1:15432> sync-runner -mode report`
1) 落位:`sync-runner -dsn <DSN> -mode migrate`(幂等)
2) 双跑对照 + 3) 真 sink + 4) run 灰度 + 5) CronJob 翻转/python 退役——逐门批准。
