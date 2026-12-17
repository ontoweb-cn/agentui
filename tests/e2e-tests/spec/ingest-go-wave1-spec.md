# 摄取域 Go 迁移 wave1(连接器域上游同步)——Spec(2026-12-17)

> 九步交付批准门。策略=REPORT-t6 §11 修正策略(上游组件同步);用户指令"调用九步交付技能,实施修正后的实施策略"=已批准实施。

## 1. 范围裁定(调研后)

wave1=连接器域(自包含、机械同步、有 python 面可对拍);parse 链(ingestion/component 189 缺口+pipeline 族)=wave2;生产翻转=wave2(parity 证据+二次批准)。

## 2. 执行结果(dsl main=e202961,远端复核✅)

- 同步:internal/syncer/connector 112 文件+utility/sqllex 2+testutil 1;import 全改写 `github…ragflow`(模块名裸 ragflow)→gitee module,残留 0;InfiniFlow Apache 版权头保留。
- 适配(符号级代差补齐):entity+ConfigRevision/ImportMode 常量+Connector2Kb.ImportMode/SyncLogs.FetchRetrySet/投影五字段;dao 增量 connector.go+sync_task.go+database.go(包级 DB 句柄,SetDB 显式注入)+errors.go(IsNotFoundErr)。
- 验证:上游套件 **791 PASS/0 FAIL**(6.2s)在本仓实证;全仓 CGO_ENABLED=0 构建绿;entity/dao/syncer 测试绿。TC-S1-01/02/03+S2-01+S4-01/02 全过;TC-S3-01=registry 实例化由上游 registry_test 在树内实证。

## 3. 缺陷/适配台账

| 编号 | 内容 | 处置 |
|---|---|---|
| D-IGW-01 | entity 代差(上游新增 5 字段/2 常量,我方移植早于上游快进) | 补齐(gorm tag 与上游逐字对齐,含 MySQL TEXT 无 DDL 默认注释) |
| D-IGW-02 | 我方无 internal/dao;上游 database.go 1232 行含驱动初始化不可整迁 | 只迁 connector.go+sync_task.go,DB 句柄改 SetDB 显式注入(集成层负责) |
| D-IGW-03 | utility/sqllex 缺失(rdbms 词法器) | 随迁 2 文件 |
| D-IGW-04 | testutil 缺失(rdbms_query_test 依赖) | 随迁 db_logger.go |

## 4. 受限注记(R6)

- R6-W1-01:TC-IGW-S3-02/03(fixture WebDAV/RSS 活体+python 面对拍)未执行——需 fixture 容器环境与对拍窗口,**顺延 wave2 执行**,不阻塞本 wave(同步+套件即本 wave DoD)。
- R6-W1-02:上游测试中外网依赖用例(如有)在 6.2s 全绿中已自行跳过;逐条 skip 清单未单独归档(791/0 无 FAIL)。
- R6-W1-03:生产零影响由设计保证(无 CronJob/队列/服务变更),TC-S4-01 以 git diff 断言(无部署清单变更)。

## 5. wave2 待办(登记)

parse 链补全(ingestion/component 189+pipeline 族)+fixture 活体+python parity+连接器 runner 接 rag-go+生产翻转评审(R6-DEP-04 同族二次批准)。
