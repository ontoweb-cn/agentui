# REPORT-pyexit-ledger（五项另批台账九步交付）-2026-12-18

执行窗口：2026-12-18 21:47–22:10+（与临界路径列车 #145 并行；批准门 Q1=A 收窄+改文案、Q2=A 三副本全量）。

## 0. 结论摘要

| 缺陷 | 修复 | 验收证据 | 落点 |
|---|---|---|---|
| D-PLB-01 设默认模型：租户无行改 0 行仍回 success | rag `6bc60f587`：RowsAffected==0 → `ErrNotFound`（HTTP 404）；清空语义不变；真库回归 ×2 | A2 真库全组 ok；`run_go_tests.sh` EXIT=0；`lint_gate` 全量无问题 | rag main=simon=`6bc60f587`（已推） |
| D-PLB-04 `TestDocumentForWorkerReturnsRun` schema 漂移 | 同提交：a2Schema document 表补 8 列（suffix/thumbnail/process_*/四时间戳）+ 注释锁步 docColumns；新增 tenant 夹具 | 修复前复现 `column "suffix" does not exist`（TC-PLB-L4-01）→ 修复后全组 ok（TC-PLB-L1-01） | 同上 |
| D-PLB-02 建库提醒过宽（公共租户 llm 空必弹） | agentui `34d61a1c`：`useWarnEmptyModel` 条件收窄 embedding-only（签名去 llmId）+ zh/en 文案只提嵌入模型 | jest ×5（新）+ 既有 ×2 全绿；tsc --noEmit 无错误；pre-commit prettier+eslint 过 | agentui simon=`34d61a1c`（已推） |
| D-PLB-03 dsl 门禁 7 包未登记 | dsl `19f2a78`：GO_GATE_PKGS 补 4 模式（82 包口径）；**顺带清偿门禁暴露的两笔存量**——desktop 连接器死面 6 文件删除（tidy 因缺失 internal/localfs 全局失败；该面自述 not part of the deployed build、无构建入口）、G-CODE 基线按新分母评审上调（理由入文件） | 修复前 coverage exit=1 列 7 包（TC-PLB-L3-01）→ exit=0（82 包+2 豁免）；`run_go_tests.sh` 全量 EXIT=0（新包单测实证：dao/syncer/connector ok，FAIL=0） | dsl main=simon=`19f2a78`（已推） |
| D-PLB-05 dnsConfig 单点 pod IP 写死 | kb-app `88ce776`（**本地提交，待列车提版落地后随翻转批推送**）：values 新键 `ragGo.dnsNameservers` 默认=CoreDNS 三副本；模板两处 range 渲染 | 渲染对拍 10 行差异=注释×2+新增 NS×4+checksum 注解（TC-PLB-L5-01）；其余逐字节一致 | kb-app simon 领先 origin 1 提交 |

## 1. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| L1 rag 设默认模型 | 4 | 全过 | 真库矩阵：无行→ErrNotFound；有行→写入/回读/清空 |
| L2 agentui 提醒收窄 | 5+2 | 全过 | 修复点=「嵌入模型已设+LLM 空 → 不弹」；防抖/开关语义保留 |
| L3 dsl 门禁 | 4 | 全过 | 基线 exit=1 → coverage 0 + 全量门禁 EXIT=0 |
| L4 rag schema 防线 | 2 | 全过 | 复现→修复→全组 ok |
| L5 kb-app DNS 参数化 | 3 | 全过 | 默认/生产 values 渲染 + 逐字节对拍 |

## 2. 交付物清单

- 代码：rag `internal/metadata/batch3.go` + `model_config_e2e_test.go`；agentui `src/hooks/use-warn-empty-model.tsx` + `use-user-setting-request.tsx` + `src/locales/{zh,en}.ts` + 新测试；dsl `ci/go_pkg_patterns.sh` + `ci/lint_baseline.txt` + 删 6 文件；kb-app `helm/values.yaml` + `helm/templates/rag-go.yaml`
- 手册：`docs/pyexit-ledger-manual.md`（五面业务口径）；调研/差异清单/用例/Spec 在 `tests/e2e-tests/{outline,cases,spec}/pyexit-ledger*`
- 证据：`tests/e2e-tests/results/pyexit-ledger/`（12 件）

## 3. 受限注记（R6）

- R6-PLB-01 D-PLB-02 的用户级 UI 复核待 agentui 前端下次发版（本批 jest 级验证；生产 webui 未部署）。
- R6-PLB-02 D-PLB-01/05 的生产行为随下一版发版（v0.42.17+）；本批不动 v0.42.16、不触生产、kb-app 提交未推送（防列车 bump 撞车）。
- R6-PLB-03 agentui 回归口径：全量 jest 后台跑（结果补录 §5）；未跑 BFF vitest（本批未触 BFF）。
- R6-PLB-04 公共租户 llm_id 仍空（数据面事实不变）；聊天域 LLM 引导属模型页/网关体系。
- R6-PLB-05 dsl desktop 连接器为上游桌面形态：删除使本仓与上游连接器域产生受控分叉；后续上游同步请继续跳过该形态（或连带 internal/localfs 一起同步后再评估恢复）。

## 4. 遗留建议（不阻塞）

- 上游 ragflow v1.x 的 `internal/localfs` 若后续需要恢复 desktop 连接器，从 infiniflow 上游 sparse-fetch 后再评估。
- agentui 模型页对「gateway-managed 模式下 RAG 链模型不可增」可加能力提示条（联动 capabilities 门控，另一批）。

## 5. 补录

- 22:11 agentui 全量 jest 回归：**161 套件 / 1402 用例全绿，EXIT=0**（含 changeLanguage 收尾栈与
  worker 强退告警，均为既有噪声；TC-PLB-L2-02-full-jest.log）。步骤 8 回归全组完成：
  rag=真库全组+quick gate+lint_gate；agentui=全量 jest+tsc；dsl=run_go_tests 全量；kb-app=渲染对拍。

## 6. 评审整改轮（2026-12-18 22:20–22:30）

代码评审（质量+安全，六提交全量通读）产出 1 安全 + 2 质量项，用户批准后当轮修复：

| 编号 | 发现 | 修复 | 验收 |
|---|---|---|---|
| S-1 (P2·安全·既有) | `PATCH /models/default` 无角色守卫——企业成员数据面租户=共享公共租户，D-PLB-01 修复后普通成员可真改共享默认模型（置错→全员解析失败/清空→无法建库） | rag `151033b4f`：store 层镜像旧入口 owner 守卫（`tenant_membership role='owner'`，非 owner→ErrNotFound/404）；GET 侧 `TenantByID` 只读回退不变 | 真库三分支用例全过（normal→拒/owner+无行→拒/owner+有行→写读清）；quick gate + lint_gate EXIT=0 |
| Q-1 (P3·质量) | 新 RowsAffected 检查吞驱动错误（`err == nil && n == 0`），错误路径静默视为成功 | 同提交：`err != nil` 即上抛 | 三分支用例覆盖 |
| Q-2 (P3·质量) | `ragGo.dnsNameservers` 空列表渲染出无解析器 dnsConfig=静默回落被 CNI 策略挡死的 ClusterIP 路径，无渲染期信号 | kb-app `f60410f`（本地）：两处 dnsConfig 前 `fail` | 空列表→helm exit 1；values-aiwust 同名对拍仅注释行差异 |

评审同时核过的干净项：SQL 全参数化、租户隔离（写仅限 identity 派生租户）、404 文案不回显租户号、
BPE 钉值构建闸、dsl 删除面零外引、agentui 调用点/防抖/消毒语义、六提交无泄密。
S-1 语义影响：非 owner 成员模型页保存默认从「(假)成功」变 404——产品拍板（用户批准评审建议）；
生产行为随 v0.42.17+。核过的遗留备忘：sha1 钉值若升信任边界换 sha256；PATCH 入口 HTTP 层 404
映射无专测（nice-to-have）。
