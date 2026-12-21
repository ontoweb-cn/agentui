# REPORT-schema-audit-v04219（schema 审计迁移批+v0.42.19 发版）-2026-12-21

> 九步交付。用户令：①三门户（#5 会话/#12 列车/#1 拍板）②黄金 DDL vs 生产 schema 全量
> 分歧审计+增量迁移 SQL（不动空库快照语义）③tag v0.42.19 发新版+实施生产 PG schema 迁移批。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| **schema 全量审计** | ✅ 黄金 DDL（44 表）vs 生产 62 表**三面脚本对拍**（表/列/索引）——分歧=**task 缺 name/tenant_id 两列+task_tenant_id 索引**（其余 62 表列全对齐；prod 多 18 张 Go-era 表=登记不处置）。根因=cutover 快照截取后 python-era peewee 迁移未在 PG 重放 |
| **增量迁移 SQL** | ✅ `internal/bootenv/migrations/2026-12-21-task-name-tenant-id.sql`（四句全可空+IF NOT EXISTS=幂等零锁；**空库快照语义未动**）已入库推送 |
| **生产迁移实施** | ✅ ALTER×2+CREATE INDEX 产线实测→**全量复核零分歧**→迁移后服务活体（rag-go healthz 200/dsl healthz auth:token/kb ping 通） |
| **v0.42.19 发版** | ✅ 四仓 tag→**kb-app-release #160 SUCCESS（24.6min）**→bump-prod 提版→ArgoCD→**产线四镜像 v0.42.19 全上**（rag-go server+worker/dsl-service/combined 0.42.19/mem） |
| **#1 dataflow 翻转** | ✅ worker env 两键在位+日志 "dataflow runner wired"+五 caps——**dataflow 产品化三步同窗全程走完** |
| **#12 列车核验** | ✅ chunker_dispatch 腿+B 组 A2 资产随 v0.42.19 生产生效 |
| **F-DSS-06/07** | P1 翻转批+产线两缺陷：RUNNER_URL 误入 combined env 块（worker 不可见→移 ragGo.env）；**node 192.168.1.184 CNI 挡 ClusterIP:5432→/readyz 503 卡滚动→删 pod 重排收敛**（DNS 挡同族先例 #53-#59；deterministic 解=重排，根治=节点 CNI 升级[台账 #14]） |

## 1. 审计方法与结果

- 三面脚本对拍：黄金 CREATE TABLE/INDEX/CONSTRAINT 解析 ↔ 产线 information_schema+pg_indexes
- 分歧明细：task.name varchar(255)/task.tenant_id varchar(32)/task_tenant_id btree 索引
- 新代码触达表单核：pipeline_operation_log/user_canvas 列完备（dataflow leg INSERT 前提）
- 迁移文件口径：**不动空库快照语义**（baseline_postgres.sql 原样——ensure 仅空库生效）；
  本文件只对既有库补列/补索引（可空列+IF NOT EXISTS=对运行中服务零锁零风险）

## 2. 门户终态

- **#1 v0.42.19 翻转** ✅：worker env 两键在位（env 实读）+"dataflow runner wired" 日志+
  五 caps——dataflow leg 生产激活（URL 空=F-D1 回退形态永久保留）
- **#12 列车核验** ✅：#160 SUCCESS+产线四镜像+chunker 腿生效
- **#5 UI 回归**：R6（用户会话）——**唯一残门**

## 3. 受限注记

- R6-SA-01：UI 级回归三合一（#5）待用户会话（三次登记）。
- R6-SA-02：node 192.168.1.184 的 CNI 异常为节点级——后续 pod 若再调度到该节点会复现
  （D-PCP-18 dnsConfig 只修 DNS；ClusterIP:5432 挡死无 chart 级修法）——**根治=节点
  docker/CNI 升级（台账 #14）**；临时缓解=删 pod 重排。
- R6-SA-03：dataflow leg 生产激活后无真实 dataflow 任务流（生产零使用已实证）——
  首个真实画布运行=P2 回归窗口任务（#5 同窗）。

## 4. 九步闭环声明

调研（baseline 定位+产线 schema 导出+三面对拍）→审计（全量分歧=4 产出）→迁移 SQL
（口径钉死）→四仓 tag+列车（#160）→生产迁移实施（产线实测+复核）→bump-prod/ArgoCD→
产线验证（镜像/healthz/worker 接线/F-DSS-06/07 修复）→报告+台账+记忆。
