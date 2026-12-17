# 摄取域 wave4(路径 B:sync-runner 二进制)——Spec(2026-12-17)

> 路径 B 拍板=用户("选择 路径 B 下:runner 留 dsl 仓")。wave1-3 全部前置已交付。

## 1. 范围

dsl 仓 `cmd/sync-runner` 二进制:report(默认,零写入)/migrate(D-IGW-05 落位执行)/run(生命周期轮询,fail-closed 双保险)三模式;翻转评审材料(runbook)。

## 2. 执行结果(dsl main=c01dd32,远端复核✅)

- 三模式落地;构建/vet/全仓回归绿(syncer 3.77s+connector 5.68s+dao 3.4s;CGO_ENABLED=0 全仓绿)。
- run 守卫:`--max-total-bytes` 必填(D-IGW-11)+`SYNC_RUNNER_ALLOW_RUN=1` 显式(LogSink 落位不写存储,认领并完成=文档丢失)。
- D-IGW-05 落位能力就绪:`--mode=migrate` 即生产 PG 幂等补 T6 三列;执行=翻转窗口显式步骤。

## 3. 受限注记(R6)

- R6-W4-01:生产 PG 只读冒烟(report 模式)未完成——port-forward 双层隧道本机不稳(unexpected EOF);列为翻转窗口 runbook 步骤 0(命令在手册 §2)。
- R6-W4-02:run 模式文档落位=LogSink(真 sink=minio/ingestion 待柜桶拍板 B01+internal/ingestion 完成度)。
- R6-W4-03:部署形态(独立 Deployment/复用 combined 镜像入口)未定——翻转评审材料之一。

## 4. 翻转 runbook(评审材料,执行=批准后)

0. 冒烟:`SYNC_RUNNER_DSN=<worker-db secret DSN> sync-runner -mode report`(port-forward,零写入;确认 due 清单与 T6 列状态)
1. `--mode=migrate`(生产 PG 补 T6 三列;幂等可重复)
2. python 双跑对照:python sync_data_source 产出 vs runner LogSink 采集(同一连接器行)
3. 柜桶拍板(B01)→OnDocument 真 sink(按 dataset_id 入桶+parse 入队=internal/ingestion 复用)
4. `--mode=run`(ALLOW_RUN+MaxTotalBytes)灰度轮询→双跑观察
5. CronJob 指向翻转+python sync_data_source 退役

## 5. wave5 执行记录(2026-12-17,决策 1/2 拍板后按推荐实施)

| 项 | 结果 |
|---|---|
| 柜桶创建 | ✅ prod minio 建 `intellect-cabinet`(集群内 python minio client,10→11 桶) |
| rag-go bucket 配置 | ⚠ 两轮:①插入重复键→**yaml 解析崩,datasets/retrieval 全下线**(立即回滚恢复);②原位改值 L26→**"file cabinet assembled" storage=minio**,files/thumbnails 401 路由在,datasets 回归 401,upload/parse 警告全消(B01/B03 关闭)。教训:conf Secret 的 bucket 键已存在,**原位改值,禁插行** |
| RULES 27→30 | ✅ 5dfe1116(documents/files/thumbnails→9382)→agentui 滚动→env 30 条实证 |
| sync-runner 部署件 | ✅ deploy/k8s/sync-runner.yaml(report 先行,DSN secret 复用,MaxTotalBytes env)+镜像构建 +1 二进制(build-dsl-service.sh) |
| 环境回退 | ✅ SYNC_RUNNER_MAX_TOTAL_BYTES env 置于 flag.Parse 后 |
