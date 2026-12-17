# 摄取域 wave1(连接器 Go 同步)——测试大纲(2026-12-17)

> 九步交付步骤 4。报告=reports/REPORT-ingest-go-wave1-2026-12-17.md。隔离=e2et6 前缀(fixture 数据),R3/R5 适用。身份通道不涉及(连接器凭据自带,S-1 无关)。

## 组 S1:上游同步落地

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW-S1-01 | 112 文件同步完整:文件数/名称与上游 main 一致;import 无 ragflow 残留 | P0 |
| TC-IGW-S1-02 | `go build ./internal/syncer/...` 零错误 | P0 |
| TC-IGW-S1-03 | 依赖闭合:仅引用本仓 module+三方;无 github.com/infiniflow/ragflow import | P0 |

## 组 S2:上游测试套件

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW-S2-01 | `go test ./internal/syncer/connector/...` 全绿;依赖外网的用例逐条登记跳过清单 | P0 |

## 组 S3:runner 骨架+活体

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW-S3-01 | registry→按 type 实例化连接器(覆盖≥1 代表连接器) | P0 |
| TC-IGW-S3-02 | fixture 活体:本地 WebDAV/RSS 容器→Go 连接器 sync→文档清单产出 | P0 |
| TC-IGW-S3-03 | 与 python 面对拍:同一 fixture 配置,文档数量+名称集合一致 | P1 |

## 组 S4:边界与回归

| 用例 | 目的 | 优先级 |
|---|---|---|
| TC-IGW-S4-01 | 生产零影响断言:CronJob/python sync_data_source/te.* 队列无任何变更 | P0 |
| TC-IGW-S4-02 | dsl 全仓 `go build ./...`+既有测试套件回归(同步不破坏现有面) | P0 |

## 夹具

- `fixtures/ingest-go-wave1/webdav-e2et6/`(docker compose 起 WebDAV+种子文档)
- RSS fixture:python -m http.server 提供 rss xml(或内嵌样例)
