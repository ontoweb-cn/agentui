# pyexit-ledger——差异清单与测试大纲（2026-12-18）

## A. 差异清单（手册↔代码双向检视）

| 编号 | 级别 | 手册口径 | 代码/现场现状 | 依据 | 处置 |
|---|---|---|---|---|---|
| D-PLB-01 | **P2** | 保存默认模型：成功=已保存 | `SetTenantDefaultModel` 不看 RowsAffected，租户无行改 0 行仍回 code:0（静默丢失）；旧入口同场景报 `Tenant not found!`，两入口不一致 | rag `internal/metadata/batch3.go`；`writeFileError` ErrNotFound→404 | 修复：0 行 → `ErrNotFound`（404）+ 真库回归测试 |
| D-PLB-02 | **P2** | 提醒=缺模型时引导配置 | `useWarnEmptyModel` 条件 `embd || llm`；公共租户 llm_id 空 → 每个成员建库必弹；且模型页已 gateway-managed，UI 无路径补 RAG 链 chat 模型；建库/解析只需 embedding | agentui `use-warn-empty-model.tsx`、`use-user-setting-request.tsx:86`、`locales/{zh,en}.ts` | 修复：条件收窄 embedding-only + zh/en 文案改只提嵌入模型（gate 拍板） |
| D-PLB-03 | P2 | 门禁覆盖=go list 全包 | `cmd/sync-runner`、`internal/dao`、`internal/syncer/**`(3 包)、`internal/testutil` 共 7 包未登记 → 覆盖断言红（Jenkins dsl-go-platform #67/#68） | dsl `ci/check_pkg_coverage.sh` 实测 | 修复：GO_GATE_PKGS 补 4 模式 + 本地全量断言/单测 |
| D-PLB-04 | P3 | 回归防线=真库 29 列 schema | 测试 DDL document 表仅 20 列，缺 8 列（suffix/thumbnail/process_begin_at/process_duration/create_time/create_date/update_time/update_date）→ `TestDocumentForWorkerReturnsRun` 报 `column "suffix" does not exist`（生产列全，仅夹具漂移） | rag `model_config_e2e_test.go` a2Schema vs `metadata.go docColumns` | 修复：DDL 补 8 列 |
| D-PLB-05 | P3 | DNS 由 values 配置且抗副本重排 | dnsConfig nameserver 单点 pod IP 写死在模板（`rag-go.yaml:80,233`）；CoreDNS 3 副本（.87/.103.119/.104.146），.87 重排即断；绕行本身有据（CNI 策略挡 ClusterIP:53），不可删/不可换 ClusterIP | kb-app `helm/templates/rag-go.yaml`；git 6f3212a；集群实测 | 修复：参数化 `ragGo.dnsNameservers`（默认三副本）+ 注释更新；下一版生效 |

### 评审轮（2026-12-18 代码评审整改，用户批准评审建议后执行）

| 编号 | 级别 | 发现 | 处置 |
|---|---|---|---|
| D-PLB-06（=评审 S-1） | **P2·安全** | `PATCH /models/default` 无角色守卫：企业成员数据面租户=共享公共租户，D-PLB-01 修复后普通成员可真改共享默认（既有缺陷，被本次修复放大可见） | rag `151033b4f`：镜像旧入口 owner 守卫（非 owner→ErrNotFound/404；GET 只读不变）+ 三分支真库用例 |
| D-PLB-07（=评审 Q-1） | P3·质量 | `RowsAffected` 错误路径被 `err == nil &&` 静默视为成功 | 同提交：`err!=nil` 即上抛 |
| D-PLB-08（=评审 Q-2） | P3·质量 | `ragGo.dnsNameservers` 空列表渲染出无解析器 dnsConfig=静默回落被策略挡死的 ClusterIP 路径 | kb-app `f60410f`（本地）：两处 dnsConfig 前 `fail` 快速失败；非空渲染逐字节不变（同名对拍仅注释行） |

## B. 测试大纲（本地组；生产面=随下一版发版，本批不触生产）

- TC-PLB-L1 rag·设默认模型：真库矩阵——无行→404 语义（ErrNotFound）；有行→写入生效可回读；清空语义不变；旧入口行为不回归。
- TC-PLB-L2 agentui·提醒收窄：jest——embd 空→弹；embd 有+llm 空→**不弹**（修复点）；embd 有+llm 有→不弹；loading 期→不弹；文案含「嵌入模型」不含强制 LLM 措辞。
- TC-PLB-L3 dsl·门禁：check_pkg_coverage → 0；新登记 4 模式的包 gofmt/vet/单测通过；run_go_tests.sh 全量绿。
- TC-PLB-L4 rag·schema 防线：A2 真库全组测试（含修复的 TestDocumentForWorkerReturnsRun + 全文件其余用例）全绿。
- TC-PLB-L5 kb-app·DNS 参数化：helm template 渲染（默认值/覆写两形态）——nameservers=三副本 IP；渲染其余块逐字节不变。

## C. 夹具

- 无文件型夹具。真库夹具=pcp-pg（127.0.0.1:55432, user=a2, db=a2test，A2_E2E_PG_DSN 运行时注入，口令不落盘）。
- jest 夹具=既有 hook 测试模式（renderHook + queryClient mock）。
