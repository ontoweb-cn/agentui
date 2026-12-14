# 调研+大纲：四缺陷修复波（D-T6-05b/06/07/08，2026-12-14 晚，九步交付）

## 1. 根因与修法定案（全部代码级实证）

### D-T6-05b（memories 切流真阻断）— kb-app client 层
- **双层根因**：routes.go 出站租户槽传 userID（c9bc143 修）→ **仍 500**；深挖=client.listMemories（client.go:180+）身份头两槽用**数据范围租户**（单租户径 tenants[0]、多租径 fetchAllForTenant(tenant,…)），joined[0]=user 值 → mem-go db 身份 403。
- **mem-go 契约**（handler/memory.go List+service ListFiltered 实证）：身份租户=数据范围（idn.TenantID 进 ListAccessibleFiltered），无任意租户过滤参数；身份对按 identity_membership 严格校验。
- **修法（终版）**：listMemories 塌缩单次调用（身份两槽=调用方凭据 (tenantID,userID)），逐租户迭代与 fetchAllForTenant 退役（mem-go 语义下 joined 迭代无意义）；routes.go 同步去 tenants 展开。
- 测试：既有 TestListMemoryForwardsCredentialTenantAndUser 继续钉身份对转发 ✓ 全包回归绿。

### D-T6-07（PG 联动）— kb-app chart
- postgres.yaml:45 checksum/config-env + :64 envFrom env-config → 应用 env 变更必滚 PG。PG 容器只需显式 POSTGRES_USER/DB+infra Secret 的 PASSWORD（渲染比对实证）。
- 修法：去 checksum 注记+envFrom env-config（infraSecretRefs 保留）。渲染实证：postgres 块 checksum=False/env-config=False/infra=True；redis/minio 的合法 checksum 不动。

### D-T6-08（python 池危机跨版本持续）
- 7662a47（close_all 复位）不覆盖「PG 滚动窗口期启动」模式（connection refused at init→池危机→healthz 挂死→137）。
- 修法（本波范围）：**探针分拆**——liveness 改 /system/ping（纯浅检零查库，system_api.py:40 实证 return "pong",200），readiness/startup 保持 healthz 深检。效果：DB 故障期 readiness 关流量但**不再处决进程**，消除重启风暴；池深查（启动期 PG 等待/池预检）登记遗留。
- 落点：intellect.yaml $livenessPath 可覆盖+values-aiwust probes.liveness.path=/api/v1/system/ping（渲染实证）。

### D-T6-06（dsl run-level parity）— dsl harness
- 失败夹具=iteration-nonempty（#53 日志 391 行 MISMATCH）：`final.Iteration:PetiteBanksWarn._result[0] ref=Agent:AfraidBearsShare@content` GO 解析值 "fake-llm-reply" vs PY `__py_unresolved_stream__` 哨兵。
- 定性：**harness 比较语义缺陷**（非引擎分歧）——compare_runs.py 叶比较已有 UNRESOLVED_STREAM 豁免（:362），逐项值交叉核对（:421）缺同款宽免。
- 修法：逐项值交叉核对补同口径宽免（PY=哨兵且 GO=标量→计数上报不算分歧）；dsl-go #56 重触发实证。
- 归档：dsl-go 是纯质量门禁（无出图 stage），SUCCESS 即 D-T6-06 关闭；dsl-service 镜像出图归 D-T6-04 立项的部署阶段。

## 2. 发版与部署序列

- 四仓 v0.42.4（tag 全 ✓）→ kb-app-release #83 combined/rag-go v0.42.4 出图 ✓ 已部署（probe split+PG 解耦先行生效）→ memories 列表仍 500（D-T6-05b 塌缩未随车——routes.go 修复进了 v0.42.3/4 但 client 层塌缩在工作树未提交，v0.42.4 tag 漏带）→ **生产 memories 走 python 承载零影响**（RULES 该前缀已回退）。
- **v0.42.5 外科提版**（kb-app 随车塌缩；rag/dsl/mem 配套纯提版）→ combined 0.42.5 → memories/messages 切流 → 收口。
