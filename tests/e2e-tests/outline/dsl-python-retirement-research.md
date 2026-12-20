# dsl python 退役判定批——调研笔记（2026-12-20）

> 规则（用户令，同 B 组批）：参考上游 RAGFlow 迁移相关代码，删除 python 部分；不能删除的列清单。
> 上游真源：fork `b05535a8c`=`upstream-lock-b05535a8c`。对象：intellect-dsl 149 py。

## 1. 关键现状

1. **上游 python agent 面已零**：fork 无 python agent/tools/canvas 树；上游 agent=纯 Go（`internal/agent/{component,canvas,runtime,dsl,tool,sandbox,templates,audio,chat,retrievalbridge}`）。
2. **我方 Go 侧早已全覆盖**：`internal/agent/component` 50 文件覆盖全部 22 python 组件（历批审计）；`internal/agent/tool`（akshare/anysearch/aliyun/artifacts/catalog…）与 `internal/agent/sandbox`（provider 全族：SelfManaged/Aliyun/E2B/Local/SSH，upstream 注释逐条 "Matches Python's XProvider"）均在库。
3. **上游 Go sandbox=纯客户端族**：SelfManaged 指向 **executor_manager HTTP 服务（:9385）**，该服务**不在上游仓内**（独立部署件）——python executor_manager **无上游 Go 解**。
4. **我方 deploy/k8s/sandbox-executor-manager.yaml** 部署件在（预生产）；Go `internal/agent/sandbox/{provider,result_protocol,self_managed,local}.go` 与 executor_manager 是活线协议契约（marker wire-format、CodeExecutionResult）。
5. **rag 侧摄取依赖已消**：rag python 树已删（B 组批），intellect_dsl 的最后生产相邻消费方消失；dsl python 现状=parity 基准+闸①/⑧ 对拍半边。
6. **闸①（normalize 对拍）与闸⑧（run 级对拍 36 fixtures）= Python↔Go 双引擎对拍**，python 半边=引擎本身；引擎删则两闸终结（Jenkinsfile.gate 是唯一 CI 消费方；闸③=Go 侧 run_gates_go.sh 不受影响）。
7. **compare_runs.py 纯 stdlib**（归一化比对器，自研工具无上游对应）；`internal/` 4 py=Go 树内 golden 捕获器（黄金件已入库）。
8. 根 pyproject/uv.lock=引擎依赖面（pandas/json-repair/jinja2/pydantic）；保留面（executor_manager）有**自己的 pyproject/uv.lock+compose/Makefile**（独立 env）。

## 2. 判定表

| 组 | py 数 | 上游/我方 Go 解 | 判定 |
|---|---|---|---|
| 引擎本体：intellect_dsl 根 8（graph/canvas/interfaces/settings/model_config_utils/stream_utils/dsl_migration/__init__）+component 23+plugin 4+_compat 12 | 47 | Go internal/agent 全覆盖+上游 python 已删 | **删** |
| 工具：tools 23 个工具 py+tools/__init__ | 24 | Go internal/agent/tool（55 文件上游/我方已在库） | **删** |
| 沙箱客户端族：providers 8+client.py+result_protocol.py（消费方=providers 族与 tests/providers 测试） | 10 | Go internal/agent/sandbox 同族 providers | **删** |
| 引擎测试：tests/__init__+root 7+component 2+contract 11（fakehost_py+run_py_harness+normalized 消费契约，均 import 引擎） | 21 | —（随引擎） | **删** |
| parity harness：tests/e2e-tests 15（executors 5 引擎 e2e+fixtures 生成器 9+stub_llm_server 1[仅 py/sh 消费]） | 15 | —（引擎死则 harness 死；语料 JSON 保留，Go 侧黄金件回归在） | **删** |
| providers 测试：tests/sandbox 7（test_providers/verify_sdk/test_{aliyun×2,e2b,local,ssh}_provider） | 7 | —（随 providers） | **删** |
| 引擎 env：pyproject.toml+uv.lock（根） | —（非 py） | — | **删**（保留面 env=sandbox 自带） |
| **沙箱服务：intellect_dsl/tools/sandbox/executor_manager 21 py** | 21 | **无上游 Go**（上游仓不含该服务，独立部署件；Go SelfManaged 的契约对端） | **保留** |
| 沙箱服务测试：tests/sandbox {test_security,sandbox_security_tests_full,__init__} | 3 | —（测保留服务；test_security import 服务内 models/services 模块） | **保留** |
| compare_runs.py（tools/contract-replay） | 1 | 无（自研归一化器，纯 stdlib） | **保留** |
| Go 树内 golden 捕获器：internal/ingestion 3+internal/deepdoc 1 | 4 | 无（黄金件已入库=冻结工具，rag 先例） | **保留** |
| 数据资产：intellect_dsl/templates/*.json+fixtures JSON | 非 py | Go runtime/template.go 消费 | **保留不动** |

**删 ≈120 py+根 pyproject/uv.lock；留 ≈29 py。** 删后活协议契约面（Go sandbox↔executor_manager）与部署件完好。

## 3. CI 手术（Jenkinsfile.gate）

- stage 名「门禁（闸① ③ ⑧）」→「门禁（闸③）」；头部注释 15/23-26 行同步。
- 删：「准备 Python 环境」整段（pandoc apt 换源/venv/pip/PYTHON_BIN）+ 闸① `run_normalize_parity.sh` + 闸⑧ `ci/run_run_parity.sh`（含 GATE8_TOTAL_TIMEOUT_S）。
- 留：闸③ `ci/run_gates_go.sh`（+闸⑨ rag 探针不变）。
- R6 注记：闸①/⑧ 随 python 引擎退役终结；闸⑧ 的 36 fixture 语料 JSON 保留，「Go-only 语料回归闸」（cmd_runparity+黄金件）为后续候选批。

## 4. 验证门

1. `go build ./...` + 全量 Go 测试（run_go_tests.sh 口径）零回归；
2. 保留面引用扫描：kept py 对被删模块零 import（providers/client/result_protocol/engine 零残留）；
3. kept 服务测试语法层可加载（sandbox env 缺失时 R6 注记，不强行装 env）；
4. Jenkinsfile.gate 改后 sh -c 语法完整（bash -n 层面核对）+ ci/ 其余脚本无被删 py 引用；
5. gatecheck/run_gates_go 本地绿。
