# REPORT——摄取域 wave2(连接器 runner 活体化+对拍)九步交付(2026-12-17)

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| runner 骨架 | ✅ internal/syncer/runner.go(DefaultRunner/SyncOnce,ConfigFactory 免 DB 路径) |
| 密封活体 | ✅ 进程内 WebDAV(x/net/webdav MemFS+httptest)→SyncOnce=4 文档+.bin 过滤,全对 |
| **双面对拍** | ✅ **PARITY-OK**:Go SyncOnce↔python webdav4 slim 快照↔manifest 黄金源,三面一致 |
| wave1 遗留补跑 | ✅ TC-IGW-S3-02/03(=S1-01/S2-01) |
| 回归 | ✅ syncer/dao/entity 测试绿;生产零影响(翻转=wave3) |
| dsl main | ✅ 020ae79 已推送远端复核 |

## 2. 用例执行

TC-IGW2-S1-01/02/03 ✅;S2-01 ✅ PARITY-OK;S3-01/02 ✅(wave1 遗留补跑);S4-01/02 ✅。用例记录见 spec/outline。

## 3. 交付物

- dsl:internal/syncer/runner.go+runner_test.go;connector/webdavfixture(对拍服务);connector/ssrf.go 测试缝=**020ae79**
- agentui:fixtures/ingest-go-wave2/{seed×5,parity_webdav.py,run_parity.sh,manifest};research/manual/outline/spec/REPORT

## 4. 受限注记

R6-W2-01 registry 全量活体留 wave3;R6-W2-02 parity=集合口径(字节级 wave3);R6-W2-03 builtin 覆盖面未逐一打开;D-IGW-09 环境代理注入(uv 链)驱动侧 NO_PROXY 绕过——**wave3 rag-go 接线时同款排查适用(生产 pod 内无此代理,不受影响)**。

## 5. wave3 待办

runner 接 rag-go(SetDB+MigrateConnectorT6Columns+dao.F)→te.* 排班翻转评审→parse 链同步(ingestion/component 189 缺口)→三缺口连接器适配→D-IGW-05 迁移在 bootstrap 落位。

## 6. 九步闭环声明

九步执行完毕;wave2 范围内全部用例通过(含 wave1 遗留补跑);生产翻转显式留待 wave3。
