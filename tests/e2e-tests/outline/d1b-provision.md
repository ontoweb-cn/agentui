# D1b 租户 key 发放脚本 — 测试大纲

- 日期:2026-12-20 | 模块:d1b-provision
- 前置:端点/凭据/幂等读全部实证(见 -research.md);R1 口径声明=本模块是运维工具,无 UI,用例=脚本 self-test 桩矩阵+生产只读 dry-run(工具类模块口径,spec 记录)
- 隔离:R3/R5 不涉写(本批零生产写);apply 真实发放不在本批(R6 注记)

## 用例矩阵

| 编号 | 主题 | 类型 | 环境 | 关联手册 |
|---|---|---|---|---|
| TC-D1B-S1 | 全新租户全流程顺序(建号→铸 key→provider→instance→model,顺序与载体字段) | self-test 桩 | 无网络 | 手册§3 |
| TC-D1B-S2 | 幂等跳过(号在/key 在/行在→零对应写) | self-test 桩 | 无网络 | 手册§5 |
| TC-D1B-S3 | 失败不中断(单步 500,errors 记录,其余租户继续,退出码 1) | self-test 桩 | 无网络 | 手册§7 |
| TC-D1B-S4 | apply 双确认(缺 --apply 或缺 D1B_APPLY=YES 拒绝,零写) | self-test 桩 | 无网络 | 手册§5/§7 |
| TC-D1B-S5 | 输入归一(租户名白名单替换+告警;GPUStack base_url 尾斜杠强制) | self-test 桩 | 无网络 | 手册§7 |
| TC-D1B-P1 | 生产 dry-run 只读(pod 内,读 aistack+rag 现状→逐租户 plan,零写) | 线上只读 | 生产 pod | 手册§5 |

## 退出条件
- S1-S5 全绿;P1 plan 产出且日志零 POST/PUT;apply 留待用户发话(R6)。
