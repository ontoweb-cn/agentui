# REPORT — dsl python 退役判定批（2026-12-20）

> 规则（用户令，承 B 组批同款）：参考上游 RAGFlow 迁移相关代码，删除 python 部分；不能删除的列清单。
> 上游真源：fork `b05535a8c`=`upstream-lock-b05535a8c`。调研=`outline/dsl-python-retirement-research.md`。

## 1. 结论摘要

| 判定 | 内容 | 依据 |
|---|---|---|
| 删 122 py + 根 pyproject/uv.lock | 引擎本体 47（intellect_dsl 根 8+component 23+plugin 4+_compat 12）、工具 24（tools 23+__init__）、沙箱客户端族 10（providers 8+client+result_protocol）、引擎测试 21（tests 根 8+component 2+contract 11）、parity harness 15（e2e-tests executors+fixture 生成器+stub_llm_server）、providers 测试 7、comparator 邻件修正（恢复 test_compare_rules 1） | 上游 python agent 面已零；我方 Go `internal/agent/{component,tool,sandbox}` 早已全覆盖；rag python 已删（摄取依赖消） |
| **保留清单（27 py）** | 见 §2 | 上游无 Go 解 / 自研工具 / 数据资产 |

净变化：149→27 py；根 pyproject.toml+uv.lock 删除（保留面 env=sandbox 子树自带）；`.venv`/`intellect_dsl.egg-info` 本地残渣清理。

## 2. 不能删除的清单（27 py+数据资产）

1. **executor_manager 沙箱服务 18 py**（`intellect_dsl/tools/sandbox/executor_manager/**`）——上游仓**不含**该服务（独立部署件），Go `internal/agent/sandbox` 的 SelfManaged provider（:9385）与 marker wire-format 的**契约对端**；`deploy/k8s/sandbox-executor-manager.yaml` 部署件在；配套非 py 资产（base_image python/nodejs Dockerfile、compose/Makefile/自带 pyproject+uv.lock、scripts）全保留。
2. **沙箱服务安全测试 3 py**（`tests/sandbox/{test_security,sandbox_security_tests_full,__init__}.py`）——测保留服务；providers 族测试 7 个随族删除。
3. **compare_runs.py 归一化器 1 py**（tools/contract-replay）——自研、纯 stdlib、无上游对应；其规则守护 `tests/e2e-tests/fixtures/a1a8-closeout/test_compare_rules.py` 一并保留（1 py，本批从删除清单恢复）。
4. **Go 树内 golden 捕获器 4 py**（internal/ingestion tool-py 3+deepdoc testdata gen_warp_golden 1）——黄金件已入库的冻结再生成工具（rag 先例）。
5. **数据资产（非 py，不动）**：`intellect_dsl/templates/*.json`（Go runtime/template.go 消费）+ fixtures JSON 语料。

## 3. CI 手术

- **Jenkinsfile.gate**：闸①（normalize 对拍）/闸⑧（run 级对拍 36 fixtures）随 python 引擎退役终结；「准备 Python 环境」整段（pandoc apt/venv/pip/PYTHON_BIN）删除；stage 改名「门禁（闸③）」；闸③ `run_gates_go.sh`+闸⑨ rag 探针不变。内层 sh 语法校验 OK。
- **ci/run_gates.sh**（本地全闸）：闸①/⑧ 调用摘除+退役注记；闸⑧ 前置守护保留 `test_compare_rules.py`（比较器规则，PASS 实测），selftest/loop_cap（引擎面）退场。
- **Go 测试侧零手术**：live_parity_test（需 .venv）与 raster_alignment_test（需 uv）本就有缺环境 Skip 守卫，闸③ 不断。

## 4. 验证门实测

| 门 | 结果 |
|---|---|
| `go build ./...`（CGO=0） | ✅ |
| 全量 `go test ./internal/... ./cmd/... ./tools/...`（FAIL 过滤） | ✅ 零 FAIL |
| 保留面引用扫描（kept py→被删模块） | ✅ 零残留 |
| `bash -n` run_gates.sh + gate 内层 sh | ✅ |
| test_compare_rules.py 守护（python3 -I） | ✅ PASS |
| executor_manager 独立面（零 intellect_dsl 依赖） | ✅ 实证 |

## 5. 受限注记（R6）

1. **闸①/⑧ 终结=双引擎行为对拍保护消失**：Go 引擎回归保护由闸③（Go 门禁+黄金件/注册表确定性闸⑪）承担；「Go-only 语料回归闸」（36 fixture 语料+cmd_runparity+compare_runs.py 黄金对照）登记为后续候选批——语料与比对器均已保留，缺的只是接线。
2. providers 测试/引擎测试/harness 的历史能力随引擎退场；git 史可考（删码前提交恢复口径同 rag 批）。
3. `docs/` 历史 batch 手册（a1a8/ab/c2/gclose/m1c 等）保留历史口径未改写；活文档 `agent-dsl-go-port-status.md`/`contract-corpus.md` 已补终局标注。

## 6. 交付物

- dsl 工作树（未提交）：删 122 py+pyproject/uv.lock、恢复 1 py、Jenkinsfile.gate+ci/run_gates.sh 手术、两份活文档标注。
- agentui（未提交）：本文档+outline 调研笔记。
- **commit&push 待用户令**。

## 7. 质量安全评审轮（2026-12-20，对工作树全量 diff）

**发现项（F-DR-01~07）**：

| 级别 | 项 | 处置 |
|---|---|---|
| **P1** | F-DR-01 **鉴权头契约错位**：保留的 executor_manager `/run` 只认 `X-API-Key`，而 Go `internal/agent/sandbox/self_managed.go`（上游同步面）发 `Authorization: Bearer`——设了 SANDBOX_API_KEY 则 Go 调用恒 401，保留的"契约对端"自身契约断裂 | **已修**：服务端中间件兼容双头（X-API-Key 原语义不变+Bearer 前缀精确解析，空值/异 scheme 落常时比较拒绝路径）；py_compile+双形态自测（正确/错 key/无 scheme/空值四路径）全过 |
| **P1** | F-DR-02 **死脚本簇 5 个**：闸①⑧ runner（run_run_parity/run_attachment_parity/run_normalize_parity）+run_remote_backend_e2e（import 已删引擎+kb-app canvas_backend 双死）+probe_dsl_host_boundaries（消费已删 stub_llm_server）——引用被删 py，任何人执行必 ModuleNotFoundError | **已删**（删除批收尾）；删后 ci/ 全量悬空复查零残留 |
| P2 | F-DR-03 SANDBOX_API_KEY 占位符无启动校验：部署件内联占位 Secret（已标注"严禁真实环境"）+kustomize test overlay NodePort 30385 组合=脚手架陷阱；服务仅对未设 key 告警，占位值照常生效 | 登记：建议启动 fail-fast 拒绝 `change-me-` 前缀值（服务行为变更，留服务 owner/修复轮拍板） |
| P2 | F-DR-04 双引擎行为对拍保护消失（闸①⑧） | 已在 §5-R6-1 登记；Go-only 语料回归闸为候选批 |
| P3 | F-DR-05 environments.go:706 注释指向已删 pyproject.toml 的 ORT pin 对齐面 | 注记（DeepDocORTVersion 常量本身有效） |
| P3 | F-DR-06 test_compare_rules.py 子进程 sys.executable 无 -I | 注记（跑自有 compare_runs.py+TemporaryDirectory 隔离，可接受） |
| P3 | F-DR-07 两个 Go golden 测试（retrieval_reference_shape/g05）的黄金件再生成器随 harness 删除 | 注记（冻结件口径，git 恢复；全量套件实证测试本体绿） |

**正向确认（安全 posture，保留面）**：executor_manager `/run` 鉴权=hmac.compare_digest 常时比较；沙箱容器 `--user` 非 root+`--network none` 缺省（改网络模式打响亮 SSRF 警告）；AST 安全分析器（危险 import/call）+rate limiter；k8s 部署件 ClusterIP+占位 Secret 显式警示+`--from-literal` 强随机指引；.env.example/compose 密钥面文档化；Go 客户端出站走 netguard 家族 helper。**悬空引用系统化扫描**：124 个被删文件基名 vs 全部保留 go/sh/yaml——除注释级历史锚（C 批先例）与已修死脚本外零承重引用；全量 Go 套件删后零 FAIL=经验实证。

### 7.1 整改轮（同日，用户令「根据评审意见修复代码」）

| 项 | 整改 | 自测 |
|---|---|---|
| F-DR-03（P2） | executor_manager 启动 **fail-fast 拒绝占位密钥**：`SANDBOX_API_KEY` 以 change-me/changeme 开头或属已知占位值（placeholder/your-api-key[-here]）→ `SystemExit` 拒启（真实密钥不受影响，未设 key 仍走告警路径=本地开发态） | py_compile ✅ |
| **F-DR-04（P2）** | **闸⑫ Go-only 语料回归建成**：`ci/run_corpus_regress.sh`——36 条在闸语料（原闸⑧口径，contract-corpus.md 为真源）逐条经 `cmd_runparity`（Go 引擎进程内 harness，确定性 fakehost）跑出事件流，归一化后与入库黄金件（`tests/e2e-tests/fixtures/corpus-goldens/` 36 件）diff。归一化口径：噪声键剥离（created_at/_created_time/_elapsed_time/elapsed_time）+message_id 首现序数化（事件序确定）+UUID 形态串统一脱敏（cpn_id/doc_id 每运行随机且并行首现序不稳→单 token）+附件临时名 8-hex 前缀脱敏（保扩展名）；**构造期拒绝亦可对拍**（text2sql 的 ExeSQL 无库拒绝=预期结果，stderr 首行入黄金件） | **三连全绿** ✅（--write-golden 首建 36+1 形态；漂移迭代史=时间戳→elapsed_time→cpn_id/doc_id UUID→附件 hex8 四轮归一化收敛） |
| F-DR-05（P3） | environments.go ORT 注释改为 Go 侧自洽表述（pyproject 已删） | go vet+build ✅ |
| F-DR-06（P3） | test_compare_rules.py 子进程加 `-I`（父已 -I，子对齐） | 守护测试 PASS ✅ |
| F-DR-07（P3） | 维持注记（冻结件口径，不修复） | — |

**接线**：闸⑫ 进 `ci/run_gates.sh`（本地全闸，闸⑪ 后）与 `Jenkinsfile.gate`（tag 闸，闸③ 后）——bash -n/内层 sh 语法全过。闸⑫ 语义=闸⑧ 的 Go 半边独任：语料行为契约（事件流+final 快照+构造期拒绝形态）单侧全钉。

## 8. 九步闭环声明（含评审整改+整改轮）

调研（上游对照+消费方盘点）→判定表→实施（删码+CI 手术+活文档）→验证门全绿→评审轮（P1×2 当修+P2/P3 登记）→**整改轮（P2×2 落地：占位密钥 fail-fast+闸⑫ 建成接线）**→报告/记忆。规则适用同 B 组批（用户令预授权），保留清单=用户点名交付物（§2）。
