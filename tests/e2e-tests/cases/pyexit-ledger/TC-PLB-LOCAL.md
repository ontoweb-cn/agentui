# TC-PLB-LOCAL：五项台账本地组（L1~L5）

> 九步交付步骤 4 产物。**证据目录**=`results/pyexit-ledger/`（文件名=`TC-PLB-L<组>-<步>.log`）。
> **隔离声明**：真库=本机一次性容器 pcp-pg（R3，用例自建 schema，测试自身 DROP 重建）；
> 生产零触碰（R6：dnsConfig/404 语义随下一版发版生效，本批不触生产）。
> **R1 口径**：本组无业务 UI 操作面（纯工程防线与运维模板）；提醒收窄的用户级验收以 jest +
> 下次前端发版后 UI 复核为准（受限注记）。

## L1 设默认模型 404 语义（rag，D-PLB-01）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | 真库无 `tenant` 行租户 → `SetTenantDefaultModel` | 返回 `ErrNotFound`（wrapping）；HTTP 层映射 404 | TC-PLB-L1-01.log |
| 2 | 有行租户 → 写 embd_id/llm_id | 更新生效，`TenantDefaultModels` 回读一致 | TC-PLB-L1-02.log |
| 3 | 空串清理语义 | 写空串仍成功（原语义保留） | TC-PLB-L1-03.log |
| 4 | 既有 A2 全组回归 | 全绿（含 PATCH 入口单测如有） | TC-PLB-L1-04.log |
| 5 | 评审轮：normal 成员写默认 | ErrNotFound（owner 守卫） | TC-PLB-L1-08-review-round.log |
| 6 | 评审轮：owner+租户无行 | ErrNotFound（0 行分支） | 同上 |
| 7 | 评审轮：kb-app 空 NS 列表渲染 | helm fail exit 1 | 同上 |

## L2 建库提醒收窄（agentui，D-PLB-02）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | embd 空 + llm 空 | 弹提醒（原行为保留） | TC-PLB-L2-01.log |
| 2 | **embd 有 + llm 空** | **不弹**（修复点） | TC-PLB-L2-02.log |
| 3 | embd 有 + llm 有 | 不弹 | TC-PLB-L2-03.log |
| 4 | loading 期 | 不弹（防抖语义保留） | TC-PLB-L2-04.log |
| 5 | zh/en 文案 | 只引导嵌入模型；无「和LLM」措辞 | TC-PLB-L2-05.log |

## L3 dsl 门禁补登记（dsl，D-PLB-03）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | 修复前基线 | `check_pkg_coverage.sh` 列出 7 包，exit 1 | TC-PLB-L3-01.log |
| 2 | 登记 4 模式后 | 断言 exit 0 | TC-PLB-L3-02.log |
| 3 | 新登记包 gofmt/vet/单测 | 全绿 | TC-PLB-L3-03.log |
| 4 | `run_go_tests.sh` 全量 | 全绿（门禁整体口径） | TC-PLB-L3-04.log |

## L4 文档 worker 读取 schema 防线（rag，D-PLB-04）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | 修复前基线 | `column "suffix" does not exist`（复现） | TC-PLB-L4-01.log |
| 2 | DDL 补 8 列后 A2 全组 | 全绿（含 TestDocumentForWorkerReturnsRun 的 run 断言与跨租户拒绝） | TC-PLB-L4-02.log |

## L5 rag-go DNS 参数化（kb-app，D-PLB-05）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | values 默认渲染 | server+worker dnsConfig nameservers=三副本 IP；searches/options 不变 | TC-PLB-L5-01.log |
| 2 | values 覆写渲染 | 覆写值生效 | TC-PLB-L5-02.log |
| 3 | 渲染产物对拍 | 除 nameservers 行外与修复前逐字节一致 | TC-PLB-L5-03.log |
