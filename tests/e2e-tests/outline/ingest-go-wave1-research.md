# 摄取域 Go 迁移 wave1(连接器域上游同步)——调研笔记(2026-12-17)

> 九步交付步骤 1 产物。模块=ingest-go-wave1。策略依据=REPORT-t6-python-exit §11 修正策略(上游组件同步,非重写)。

## 1. 上游底牌(决定性)

- infiniflow/ragflow **v1.0.0(2026-11-06)=完整 Go 重写**,main 分支 internal/ 下 **3966 个 Go 文件**;ingestion 548/deepdoc 313/parser 217/syncer 139/tokenizer 35/channels 31。Apache-2.0。
- `internal/syncer/connector` = **完全自包含包**(139 文件全在此目录,无外部 syncer 框架文件):interface.go+models.go+registry.go+builtin+56 个连接器实现+≈56 个测试文件。
- 我方 39 个 Onyx vendored 连接器中 **29 个上游有同名 Go 实现**;3 个有替代(blob→s3/r2/gcs/oci_storage;rdbms→postgresql/mysql/rdbms_query;dingtalk_ai_table→dingtalk 通道需适配)。

## 2. 我方现状(比预想领先)

- dsl `internal/` 共 **1747 Go 文件**:agent 512/deepdoc 301(上游 313,≈96%)/entity 319/ingestion 192/parser 203(上游 217)/common 44/tokenizersvc 6。
- `internal/ingestion`(75 实现+测试)= 上游移植进行时:InfiniFlow Apache 版权头、go.mod 依赖 `infiniflow/onnxruntime_go v1.29.1`、`internal/deepdoc/parser/image` 已移植、parser_dispatch 区分 deepdoc/plain_text。
- **internal/syncer = 0(连接器域未移植)**——本 wave 的同步对象。
- internal/common 已有 connector_credentials.go(凭据胶水已见雏形)。

## 3. 缺口图谱(上游 main vs 我方,路径级 diff=2405 文件)

| 缺口块 | 文件数 | wave 归属 |
|---|---|---|
| syncer/connector | 112 | **wave1(本交付)** |
| ingestion/component | 189 | wave2(parse 链) |
| harness/core+graph | 251 | 不需要(agentic 域) |
| service/document+dataset+chunk+nlp | 186 | 不需要(ragflow server 域=我方 kb-app/rag-go 拓扑) |
| engine/* 存储后端 | ~150 | 我方 storage 25 文件已够用 |
| ingestion/pipeline+knowledge_compile+service+task | 164 | wave2/3 |

## 4. 生产驱动契约(Go runner 必须复刻的面)

- python 现状:`rag/svr/sync_data_source.py` 从 api/db connector 行读配置→实例化 `common.data_source` 连接器→下载文档→入 kb 存储→update_progress;生产由 connector-sync CronJob(每 5min)驱动。
- Go 目标形态:rag-go worker 侧(或 dsl svcagent)按同表驱动 Go 连接器;rag-go connector_routes CRUD 已写同批 PG 行。
- 对拍夹具:WebDAV/RSS/REST 三类可本地起 fixture 容器(e2et6 前缀隔离)。

## 5. wave1 范围裁定(九步 DoD)

1. 同步上游 `internal/syncer/connector` 全包(112 文件)至 dsl 仓,import 适配 `github.com/infiniflow/ragflow→gitee.com/wustbd/intellect-dsl`,依赖闭合到既有 internal/{entity,common}。
2. 上游连接器测试套件(≈56 文件)随迁并在本仓跑绿。
3. Go runner 骨架:连接器注册表→实例化→sync 接口(不含生产排班翻转)。
4. 对拍夹具+一条真实链路活体(WebDAV 或 RSS fixture→Go 连接器→文档产出)。
5. **生产翻转(te.* / cron 切换 / python sync_data_source 退役)= wave2**,需 parity 证据+用户批准(R6-DEP-04 同族二次批准)。

## 6. 风险登记

- R-G1 上游 connector 的 models/interface 与我方 internal/entity 已移植版可能有版本代差(上游 main 快进中)——以"包内自洽"优先,必要时连 interface/models/registry 一起同步并在适配层收敛。
- R-G2 上游测试可能依赖上游 testutil/CI 环境——随迁后逐一适配或降级 R6 注记。
- R-G3 dingtalk_ai_table/blob/rdbms 三缺口连接器:python 面继续服务,Go 面登记缺口(不阻塞 wave1)。
- R-G4 本 wave 不触生产;flipping 前置=wave2 parity 证据。
