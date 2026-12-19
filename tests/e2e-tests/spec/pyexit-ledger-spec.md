# Spec——pyexit-ledger（五项另批台账：设默认模型 404 语义 / 建库提醒收窄 / dsl 门禁补登记 / schema 防线 / DNS 参数化）

## 1. 结论（步骤 1-5）

| 编号 | 缺陷 | 根因定位 | 修复方案 |
|---|---|---|---|
| D-PLB-01 (P2) | 设默认模型：租户无行时改 0 行仍回 success（静默丢失），与旧入口行为不一致 | rag `batch3.go SetTenantDefaultModel` 不看 RowsAffected | 0 行 → `ErrNotFound`（`writeFileError` 映射 404）+ 真库回归测试（L1） |
| D-PLB-02 (P2) | 公共租户 llm_id 空 → 每个成员建库必弹「添加嵌入模型和LLM」提醒；且模型页已 gateway-managed，UI 无路径补 RAG 链 chat 模型；建库/解析只需 embedding | agentui `useWarnEmptyModel` 条件 `embd \|\| llm`（上游继承的过宽） | 条件收窄 embedding-only + zh/en 文案改只提嵌入模型（**待拍板 Q1**）（L2） |
| D-PLB-03 (P2) | dsl 门禁覆盖断言红：7 包未登记（Jenkins dsl-go-platform #67/#68） | `go_pkg_patterns.sh` 缺 wave1-4 连接器域模式 | 补 4 模式 `./cmd/sync-runner/... ./internal/dao/... ./internal/syncer/... ./internal/testutil/...`（L3） |
| D-PLB-04 (P3) | `TestDocumentForWorkerReturnsRun` 红：`column "suffix" does not exist`（生产列全，仅夹具漂移） | 测试 DDL 20 列 vs `docColumns` 29 列，缺 8 列 | DDL 补 8 列（类型对照 python db_models）（L4） |
| D-PLB-05 (P3) | dnsConfig nameserver 单点 pod IP 写死在模板（CoreDNS 3 副本，.87 重排即断） | `rag-go.yaml:80,233` 硬编码；绕行本身有据（CNI 策略挡 ClusterIP:53，v0.41.10 实测），不可删/不可换 ClusterIP | 参数化 `ragGo.dnsNameservers`，values 默认=三副本 IP（**待拍板 Q2**）；下一版生效（L5） |

本地执行基线已归档：`results/pyexit-ledger/TC-PLB-L3-01.log`（coverage exit=1 列 7 包）、
`TC-PLB-L4-01.log`（suffix 复现）。环境：pcp-pg 一次性容器（127.0.0.1:55432, a2/a2test）。

## 2. 批准后执行序列

A. rag：D-PLB-01 + D-PLB-04 同支修复（batch3.go + model_config_e2e_test.go DDL）→ A2 真库全组 +
   `run_go_tests.sh`（90s 门禁）→ 全量 lint_gate → 提交推 rag main（**不动 v0.42.16 tag**）。
B. agentui：D-PLB-02 修复（hook 条件 + zh/en 文案）→ 相关 jest 全绿 + type-check → 提交推 simon。
C. dsl：D-PLB-03 补登记 → coverage 0 + run_go_tests.sh 全量 → 提交推 main。
D. kb-app：D-PLB-05 模板参数化 → 渲染三验证 → **本地提交，待列车 #145 GitOps 提版落地后随翻转批推送**
   （避免 bump push 撞车；随下一版发版生效，不在 v0.42.16 内）。
E. 回归：每项修复的用户级验收证据（jest/真库/门禁/渲染对拍）+ 涉及仓的全量门禁。
F. 报告 `reports/REPORT-pyexit-ledger-2026-12-18.md` + 归档 + 记忆更新；与临界路径批共用时序：
   列车 #145 一结束优先插步做 C（sync+preflight）/D（翻转），本批在其空档连续推进。

## 3. 需要你拍板的事项

| # | 事项 | 推荐 | 备选 |
|---|---|---|---|
| Q1 | D-PLB-02 提醒处置 | **方案 A：条件收窄 embedding-only + 文案同步改只提嵌入模型**（用户级根因消除；LLM 引导归模型页） | B：维持双条件，DB 手工给公共租户补 llm_id（违反 R1、共享租户写库敏感）；C：只收窄条件、文案不动（省事但文案与行为不符） |
| Q2 | D-PLB-05 DNS 默认值 | **参数化 + values 默认=三副本 IP 全量**（单副本重排零影响） | B：参数化但默认仅现值 .87（行为等价现状，无冗余）；C：本批不动（另批再议） |

D-PLB-01/03/04 无分叉，按上表方案执行。

## 4. 回滚

- rag/agentui/dsl：git revert 对应提交（均为零数据变更的代码/测试/清单改动）。
- kb-app：模板改动未推送前=本地文件；推送后 revert+sync 即回（渲染兼容缺省回退，不强制）。

## 5. 受限注记（R6）

- R6-PLB-01 提醒收窄的用户级 UI 复核待 agentui 前端下次发版（本批 jest 级验证）。
- R6-PLB-02 D-PLB-01/05 的生产行为变化随下一版发版（v0.42.17+），本批不触生产、不动 v0.42.16。
- R6-PLB-03 dsl `run_go_tests.sh` 本地全量时长受 darwin CGO 限制，按仓内既有口径执行（CGO_ENABLED=0）。
- R6-PLB-04 公共租户 llm_id 仍为空（数据面事实不变）；聊天域 LLM 引导属模型页/网关体系，不在本批。

## 6. 报告与归档路径

- 报告：`tests/e2e-tests/reports/REPORT-pyexit-ledger-2026-12-18.md`
- 证据：`tests/e2e-tests/results/pyexit-ledger/`
- 记忆：`pyexit-final-batch`（台账清偿状态）+ `release-chain-ops`（dnsConfig 参数化新键）

## 补录（执行结果，2026-12-18 22:10）

| 项 | 结果 | 要点 |
|---|---|---|
| D-PLB-01/04（rag） | ✅ | `6bc60f587` 已推 main；真库全组 ok；quick gate/lint_gate EXIT=0 |
| D-PLB-02（agentui） | ✅ | `34d61a1c` 已推 simon；jest ×7 全绿；tsc 无错误；全量 jest 161 套件/1402 用例全绿 |
| D-PLB-03（dsl） | ✅ | `19f2a78` 已推 main；coverage 82 包 exit=0；全量门禁 EXIT=0。**额外清偿**：desktop 连接器死面 6 文件删除（tidy 因缺失 internal/localfs 全局失败）+ G-CODE 基线按新分母评审上调 |
| D-PLB-05（kb-app） | ✅ 本地 | `88ce776`（ahead 1 未推——防列车 bump 撞车）；渲染对拍 10 行差异全为预期 |
| 步骤 7 审查 | ✅ | 四仓编译/lint 零错误；agentui pre-commit prettier+eslint 过 |
| 步骤 8 回归 | ✅ | 见报告 §5 补录 |

## 补录四（评审整改轮，2026-12-18 22:20–22:30；用户批准评审建议后执行）

| 项 | 结果 | 要点 |
|---|---|---|
| 评审 S-1（P2·安全） | ✅ rag `151033b4f` 已推 main | PATCH /models/default 加 owner 守卫（共享租户默认不再对普通成员可写；GET 只读回退不变）；真库三分支用例（RefusesNonOwner/RequiresTenantRow/WritesExistingTenant）；metadata 全组 ok + 两道门禁 EXIT=0 |
| 评审 Q-1（P3） | ✅ 同提交 | RowsAffected 错误路径上抛，不再静默视为成功 |
| 评审 Q-2（P3） | ✅ kb-app `f60410f`（本地，随翻转批推） | 空 dnsNameservers 渲染期 fail；values-aiwust 同名对拍仅注释行差异；enabled-on-default 渲染报错属 intellect.yaml 既有 values 依赖，与本守卫无关 |
| 文档同步 | ✅ | 手册 §1/§5 语义更新；差异清单 +D-PLB-06/07/08；用例 +L1-05/06/07；报告补 §6 评审轮 |
