# 摄取域 Go 迁移 wave1(连接器域)——运维口径手册(2026-12-17)

> 九步交付步骤 2 产物。依据=outline/ingest-go-wave1-research.md。

## 1. 域拓扑(wave1 后)

- **python 面(现役,不变)**:`rag/svr/sync_data_source.py`+`common/data_source`(39 连接器)——由 connector-sync CronJob 每 5min 驱动,写 `rag/svr/task_executor` 队列产出解析任务。
- **Go 面(wave1 新增,影子态)**:dsl 仓 `internal/syncer/connector`(上游 ragflow v1.x 同步,39 连接器对齐 29+替代 3)+runner 骨架。**不接生产排班**,仅 fixture 活体+上游测试套件。
- 两面共享:api/db connector 配置行(PG)、kb 存储目标、解析任务队列。

## 2. 同步与构建口径

- 同步源=infiniflow/ragflow main `internal/syncer/connector`(112 文件);import 改写 `github.com/infiniflow/ragflow→gitee.com/wustbd/intellect-dsl`;版权头保留 InfiniFlow Apache-2.0(我方同族)。
- 构建:`go build ./internal/syncer/...`;上游测试:`go test ./internal/syncer/connector/...`(预期全绿或逐条适配/注记)。
- 错误路径:依赖缺失(上游 entity/models 代差)→在包内收敛或从上游补对应 entity 文件,禁改上游语义。

## 3. 活体验证口径(wave1 DoD)

- fixture 链:本地起 WebDAV(或 RSS)容器→Go 连接器以 e2et6 配置跑 sync→产出文档清单与 python 面对拍(数量+文件名集合一致)。
- 上游套件:`go test ./internal/syncer/connector/...` 全绿为默认通过线;上游测试自身依赖外网的→标记 R6 并跳过清单归档。

## 4. 明确不做(wave1 边界)

- 不接生产 CronJob;不退役 python sync_data_source;不翻转 te.* 队列;不做 39 连接器全量生产对拍(仅 fixture 代表类)。
- wave2 前置=本 wave 交付物+parity 证据+用户批准(R6-DEP-04 同族)。

## 5. 值班口径

- 同步失效排查顺序:上游 main 变更(diff 我方快照)→import 适配层→凭据胶水(internal/common/connector_credentials)→fixture 容器状态。
- 回滚=git revert 同步 commit(纯增量,无生产面)。
