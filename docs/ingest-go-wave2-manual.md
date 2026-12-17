# 摄取域 wave2(连接器 runner)——运维口径手册(2026-12-17)

## 1. 形态
- `internal/syncer/runner.go`:DefaultRunner()(registry+builtins)/SyncOnce(裸配置驱动,免 DB)/CollectAll 批循环;懒取体可选。
- fixture:`internal/syncer/connector/webdavfixture/`(go run 独立进程,x/net/webdav 挂目录+manifest);对拍脚本 `tests/e2e-tests/fixtures/ingest-go-wave2/parity_webdav.py`(uv run,common.data_source)。

## 2. 操作与预期
- Go 活体:`go test ./internal/syncer/ -run TestWebDAVFixtureSync`(进程内 httptest WebDAV→SyncOnce→断言文档集合)。
- 双面对拍:`bash tests/e2e-tests/fixtures/ingest-go-wave2/run_parity.sh`——起 fixture serve(后台)→Go SyncOnce 输出 JSON→python 驱动输出 JSON→diff 文件名集合;预期=集合一致,不一致即 FAIL 并保留两侧现场。
- 错误路径:fixture 起服失败(端口占用)→换端口重试;python 侧 uv 环境缺依赖→按 rag 仓 uv sync 口径。

## 3. 边界(wave2 不做)
- 不接生产 CronJob/rag-go/te.*;不移交任何生产行为;runner 仅库形态(二进制化=wave3)。
