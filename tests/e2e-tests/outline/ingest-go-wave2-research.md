# 摄取域 wave2(连接器 runner 活体化+对拍)——调研笔记(2026-12-17)

> 九步交付步骤 1。依据=REPORT-ingest-go-wave1 §5 wave2 待办。

## 1. Go 连接器接口契约(已同步包,自洽)
- `Connector{Validate/OpenSync/OpenPrune}`;`SyncSession.NextBatch→SyncBatch{Documents []SourceDocument, Checkpoint}`;`Fetcher.Fetch(懒取体)`;`SourceDocument{SourceID/SemanticIdentifier/DisplayName/Extension/Blob/Locator}`;`SyncRequest{TaskID/ConnectorID/KBID/SourceType/Fingerprints/FromBeginning/Window/Resume}`。
- registry:NewRegistry+RegisterBuiltIns(registry)(builtin.go:30,泛型 registerBuiltIn 同时注册 Factory(dao.SyncTaskContext)与 ConfigFactory(裸 config map))——**wave2 runner 走 ConfigFactory 路径=免 DB**(dao.F 路径留 wave3 接 rag-go)。

## 2. runner 骨架设计(internal/syncer/runner.go)
- `DefaultRunner()`=NewRegistry+RegisterBuiltIns;`SyncOnce(ctx,source,config,SyncRequest)` 驱动 OpenSync→NextBatch 循环至耗尽,聚合 SourceDocument;遇 Fetcher 且 Blob 空时懒取(按配置开关)。
- bootstrap 不触 DB(ConfigFactory 无 dao 依赖);SetDB+MigrateConnectorT6Columns 留 wave3(接 rag-go 时)。

## 3. fixture 形态(选定:进程内 WebDAV,零容器)
- `golang.org/x/net/webdav v0.63.0` 已在 go.mod;httptest+x/net/webdav.Handler+mem FS=全密封 Go 活体测试(无需 docker)——TC-IGW2-S1-01。
- python 对拍:WebDAV fixture server 以 `go run` 独立进程起(x/net/webdav 挂种子目录+写 manifest.json),python 侧 `uv run` 用 common.data_source 的 WebDAVConnector 对同一 server 列举下载,输出 JSON 双面对拍(TC-IGW2-S1-02)。替代方案(记 R6):wsgidav 未装,python 起服不可行,Go 起服为唯一公共面。

## 4. python 驱动契约(对拍基准)
- `common.data_source.webdav_connector.WebDAVConnector(config)`:config 键与 Go 侧对齐(webdav_url/username/password/path/extension 白名单);列举产物=文件名集合+大小。对拍口径=**文件名集合与数量一致**(字节级留 wave3 存储 parity)。

## 5. 范围裁定
- wave2=runner 骨架+密封 fixture 测试+双面对拍脚本+wave1 遗留(TC-S3-02/03)补跑。
- 不做:CronJob/生产排班/rag-go 接线/te.* 翻转(wave3);blob/rdbms/dingtalk 三缺口适配(wave3 决策)。
