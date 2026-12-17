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

## 6. 质量与安全评审(2026-12-17,对 e202961+908f41f)

**安全 posture:强,无 P0/P1 可利用项**:
- SSRF 守卫成体系:host 安全(IP 解析+私网段)/URL 安全校验+HTTPS 强制/重定向逐跳复验+IP 钉扎/MaxRedirects 上限;InsecureSkipVerify 仅测试文件(自签证书注释)
- 凭据:加密前缀协议,无前缀行透传(向后兼容 python 明文);凭据不入日志(扫描净);webdav TLS RootCAs 不跳校验
- SQL 面边界一致:自定义查询=设计内能力;子查询包装+TrimTerminator+`;`+`\` 拒绝+go-sql-driver 默认禁多语句;表名反引号 doubling;bigquery 有 validateIdentifiers
- 供应链零增量(go.mod/go.sum 不变);go vet 净;791 测试全数运行无静默 skip;ragflow/internal 改写残留 0

**发现项**:
- **D-IGW-05(P1,wave2 前置)**:entity 三新列(config_revision/import_mode/fetch_retry_set)prod PG 表不存在——gorm 全模型 SELECT 会报错;tests 过=in-memory sqlite AutoMigrate(D-PYF-16 同类)。wave2 集成前置=三列 schema 迁移;python peewee 显式列选择不受多余列影响。
- **D-IGW-06(P1,wave2 设计)**:凭据加密双跑兼容——启用 RAGFLOW_CONNECTOR_KEY 加密写入后,python sync_data_source(在役)读 Go 加密行=断链。wave2 二选一:过渡期明文 / python 侧加解密读。当前 python 侧零加密实证;Go 侧无前缀透传=明文行兼容。
- P3 标识符校验不对称(bigquery 有 validateIdentifiers,mysql/pg timestamp_column/id_column 无显式校验——非可利用面:能配 query 者本就任意 SELECT;不偏离上游,登记加固建议)
- P3 filesystem_desktop 路径清洗(desktop-only,不在服务部署路径)
- ✅ 已修:SetDB write-once 并发注记(908f41f)

## 7. 修复轮(2026-12-17,按 §6 评审意见——dsl 0c2da24 已推远端复核)

| 评审项 | 修复 | 证据 |
|---|---|---|
| D-IGW-05(P1) | `internal/dao/migrations.go`:MigrateConnectorT6Columns(幂等 HasTable→HasColumn→AddColumn)+EnsureT6Columns 防御检查;测试=旧形建表(模拟 prod)→迁移前 Ensure 报错→迁移后 Ensure 过+全模型 Count 可用+幂等重跑 | dao 套件 0.566s 绿 |
| D-IGW-06(P1) | 策略落档不改行为:Encrypt/Decrypt 无 key 透传(代码实测);手册 §6 明文"python 在役期间不得设置 RAGFLOW_CONNECTOR_KEY" | 手册 §6 |
| P3 标识符加固 | validateRDBMSIdentifier(字母/下划线开头,≤64)+List 变体;接入 mysql/postgresql Validate 四组标识符位;标记"本仓加固,上游未含——同步时保留" | 2 例自测 PASS;connector 套件 2.648s 绿 |

回归:connector 2.648s/dao 0.566s/entity+models 0.6+6.9s 全绿;gofmt 注记:上游原样文件(azure_blob 等)保持不重排(控制后续同步 diff)。
