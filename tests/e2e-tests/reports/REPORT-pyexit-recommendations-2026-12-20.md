# REPORT-pyexit-recommendations(#9/#10 建议落地批)-2026-12-20

> 九步交付(轻量批):承接 pyexit-critical-path 批 #9/#10 判定的三项建议落地。
> 上游=REPORT-pyexit-critical-path-2026-12-19.md+docs/pyexit-remaining-work-2026-12-18.md(cdd24f53 刷新)。

## 0. 结论摘要

| 建议 | 处置 | 证据 |
|---|---|---|
| #10 数据卫生:测试 dataflow canvas 归档 | ✅ 执行 | `测试智能体创建1`(3c8fa130f74a11f1ab0913604ec390bf,owner=0000 租户,2026-12-14 建)版本行+canvas 行删除,全量 JSON 备份=/tmp/canvas-backup-full.json;复核 user_canvas 73→72、**dataflow canvas=0**、version 残留=0、无 FK 约束(约束核验在先) |
| #9 决策固化:Go runner 暂缓+守卫保留 | ✅ 落档 | rag `internal/ingest/context.go` F-D1 注释落拍板(零使用证据/产品化三步同窗/回归测试指针),ab8fb8504,main+simon 双推;回归=ingest+rag-worker 测试绿 |
| §5 遗留清单核对 | ✅ | i18n 直显=已修(D-PCP-27 de2b2776);防御渲染=Go 层 null-safe(sql.NullString+coalescedDocColumns)+agentui 比较式 null-safe+数据已修→不可复现,R6 受限;其余(checksum/词典/D-PCP-24/上传)跟进批已修 |

## 1. 用例执行

| 编号 | 验证点 | 结果 |
|---|---|---|
| TC-REC-01 | 目标行唯一性+归属核验(0000 租户) | ✅(count=1,owner 实录) |
| TC-REC-02 | 依赖面核对(version 表 user_canvas_id 列+FK 约束=0) | ✅ |
| TC-REC-03 | 删除前全量备份(row_to_json 落盘) | ✅(3078B+version 行追加) |
| TC-REC-04 | 归档执行+复核(0/0/72/0) | ✅ |
| TC-REC-05 | F-D1 注释固化+回归(ingest TestLoad 族+rag-worker 全量) | ✅ |
| TC-REC-06 | main/simon 双分支对齐(本地+远端 ab8fb8504) | ✅ |

## 2. 受限注记

- R6-REC-01:备份文件落 /tmp(本机重启即失)——如需永久留档请告知,可转入仓内 fixtures
  或对象存储;数据面为纯测试残留(零执行/零关联任务),丢失无业务影响。
- R6-REC-02:D-PCP-22 防御渲染未实施——崩溃面不可复现(数据已修+Go 层 null-safe 实证
  metadata.go:784 sql.NullString+agentui doc.run 全 === 比较);如未来再出现 run 空值
  列表异常,以 D-PCP-22 编号重开。
- R6-REC-03:rag 仓检点被并行会话切至 main(分支拓扑迁移中)——本批提交按 main 落、
  simon 同步对齐;后续会话注意 `git branch --show-current` 先核。

## 3. 九步闭环声明

轻量批九步适配完成:调研(user_canvas schema/版本表/FK/守卫测试/遗留清单核对)→
执行(归档+固化)→回归(ingest+worker 绿+双分支对齐)→报告归档+记忆。
#9/#10 判定自此全部落地:无未决项。
