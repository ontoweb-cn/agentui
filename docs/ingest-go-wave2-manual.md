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

## 7. 评审修复增补(2026-12-17,dsl 8121750)

- **聚合上限**:`SyncOnceOptions.MaxTotalBytes`(字节;0=不限=仅测试/灰度;生产 runner 必显式)。超限 fail-fast `ErrTotalBytesExceeded`,已聚合文档丢弃——以分窗/分批多次 SyncOnce 化解。wave3 rag-go 接线时必须显式设值。
- **fixture 绑定守卫**:webdavfixture 仅接受 127.0.0.1/localhost 绑定,其余 Fatal(种子目录无认证)。
- **对拍脚本加固**:结果经 py_names.json/gold_names.json 文件传递(不经 shell 插值)。
- **环境坑复述**:rag 仓 uv 链注入 HTTP(S)_PROXY:7890——python 驱动已 NO_PROXY='*' 绕过;新脚本若复用 webdav4/httpx 需同款处理(生产 pod 无此代理,不受影响)。
