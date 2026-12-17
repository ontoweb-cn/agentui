# REPORT——摄取域 Go 迁移 wave1(连接器域上游同步)九步交付(2026-12-17)

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 上游 internal/syncer/connector 同步 | ✅ 112 文件(import 改写 gitee module,残留 0;InfiniFlow Apache 头保留) |
| 上游测试套件 | ✅ **791 PASS / 0 FAIL**(6.2s)在本仓实证 |
| 符号级代差补齐 | ✅ entity 5 字段/2 常量+dao connector.go/sync_task.go/database.go/errors.go+utility/sqllex+testutil(D-IGW-01..04) |
| 全仓回归 | ✅ CGO_ENABLED=0 `go build ./...` 绿(office_oxide CGO 头=预存环境项,记忆在案);entity/dao/syncer 测试绿 |
| 生产影响 | ✅ 零(影子态 by design;翻转=wave2 二次批准) |
| dsl main | ✅ e202961 已推送远端复核 |

## 2. 用例执行

TC-S1-01/02/03 ✅(112 文件/构建绿/import 闭合);TC-S2-01 ✅(791/791);TC-S3-01 ✅(registry_test 树内实证);TC-S3-02/03 → R6-W1-01 顺延 wave2;TC-S4-01 ✅(git diff 零部署清单变更);TC-S4-02 ✅(全仓构建+实体测试)。

## 3. 交付物

- dsl:`internal/syncer/connector`(112)+`internal/dao`(4:connector/sync_task/database/errors)+`internal/entity/connector.go`(代差补齐)+`internal/utility/sqllex`(2)+`internal/testutil`(1)= **e202961**
- agentui:spec/outline×2/manual(本报告)

## 4. 受限注记

R6-W1-01 S3-02/03 fixture 活体+python 对拍顺延 wave2;R6-W1-02 上游 skip 清单未单列(791/0);R6-W1-03 生产零影响=设计内+diff 断言。

## 5. 遗留建议(wave2+)

1. parse 链同步(ingestion/component 189+pipeline/knowledge_compile 族)+RAGFLOW_DICT_PATH 资源装配。
2. runner 接 rag-go(读 connector 表→实例化→同步→产物入 kb 存储)。
3. fixture 对拍环境(WebDAV/RSS 容器夹具)建成→wave1 遗留用例补跑。
4. 三缺口连接器(blob/rdbms/dingtalk_ai_table)适配决策。
5. 生产翻转评审(R6-DEP-04 同族二次批准)。

## 6. 九步闭环声明

九步执行完毕(调研→手册→检视→用例→执行→Spec→适配→构建验证→回归归档);wave1 范围内交付全通,生产翻转显式留待 wave2。
