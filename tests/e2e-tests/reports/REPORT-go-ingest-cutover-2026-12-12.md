# REPORT：全 Go 摄取 + 新成员投影（go-ingest-cutover）

日期：2026-12-12 ｜ 九步交付 ｜ spec：spec/go-ingest-cutover-spec.md ｜ 前置：P1 批 REPORT 遗留两项

## 1. 结论摘要

**两项遗留全部闭环：P0 方案 B 全 Go 摄取落地（页面传文档解析链修复+验证）、D-4 ensure-on-miss 真机走查通过；13 例全绿（含 2 R6 边界取证）。**

| 编号 | 缺陷/事项 | 处置 | 验收证据 |
|---|---|---|---|
| F-G1 | 摄取执行面 Python 独占（桶失配 P0 本体） | ✅修复：rag-worker 上线（CGO=1 原生+生产闸门显放）+task_executor 停机 | worker 能力位全 true；`fetched document from object storage bucket=8dffdcd9…`（**同桶读取铁证**）；`task indexed chunks=1 … elapsed_s=3.74` |
| F-G2 | parse/stop/ingest 路由未挂载 | ✅修复：start-rag-admin.sh +`RAG_GO_PARSE_STREAM_PREFIX=te`，重启 | `parse control assembled stream_prefix=te`；parse 返回 `queued 1 tasks`；负形 40001 校验 |
| F-G3 | /api/v1/documents 未切 9382 | ✅修复：bff/.env 15 条目，BFF 重启 | rag-admin.log `/api/v1/documents/ingest 200` |
| F-G4 | 混流双跑断裂（P0） | ✅消除：单消费方（Go）后桶模式自洽 | TC-ING2-03 上传→DONE 全链无 "Can not find file" |
| D-4 | ensure-on-miss 无真机验证 | ✅闭环：注册→登录→users/me→syncer→enrich→seed→幂等 | TC-ENS1-01~06 全过：102 消灭、user 行 ensure 建成、真名自愈、幂等不打回 |
| F-E1 | CGO=0 两连启动失败（词典→cgo required） | ✅现场修复：CGO=1 原生模式（build-native.sh --env 配方），DeepDoc ready | worker.log 两失败对照+成功位图（**PDF 版面路径可用，优于 spec 预期**） |

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| 组1 parse control | 2 | 2✅ | TC-ING1-02 参数键名=document_ids（documents 为旧契约键） |
| 组2 全 Go 解析链 | 6 | 4✅+2R6 | TC-ING2-05 live stop 未测（任务 4s 完成窗口不可行）；TC-ING2-06 dataflow 探针改代码级取证（避免孤儿任务违 R3） |
| 组3 documents 切流 | 2 | 2✅ | 五连打+P1 抽检（users/me 真名）不回退 |
| 组4 D-4 新成员 | 6 | 6✅ | TC-ENS1-02 UI 表单受浏览器 cookie-jar 共享限制→同通道 BFF 端点（R6；表单形态已在上批 UI 验证） |

## 3. 交付物清单

- **dev-loop**（非 git）：start-rag-admin.sh（+PARSE_STREAM_PREFIX）、**start-rag-worker.sh 新建**（CGO=1 原生模式，经 build-native.sh --env 配方，env 落 .native-env.sh 属主可控）、bff/.env 15 条目（不入 git）
- **agentui**：docs/go-ingest-cutover-manual.md + tests/e2e-tests/{outline/go-ingest-cutover-research.md, outline/go-ingest-cutover.md, spec/go-ingest-cutover-spec.md, reports/REPORT-go-ingest-cutover-2026-12-12.md, results/go-ingest-cutover/}（本批提交）
- **运行态变更**：task_executor（PID 36989）停机退役；rag-worker 常驻（task_executor_go_common_0）；9380 保留（memories 面）；**无任何仓库代码改动**（纯配置+编排）
- **夹具**：e2e-ing-go 数据集保留（Go 摄取 parity 夹具，先例同 e2e-retrieval-parity）；e2e-ens-member 成员留存（网关无删除 API）

## 4. 受限注记（R6 专节）

- **R-1 混流边界**：dataflow（canvas Ingestion pipeline 重跑）与 memory（save-to-memory）任务在 te.* 无消费方——本地 Ingestion pipeline agent 暂停；save-to-memory 入队源（Python dialog completions）本地已切 rag-go 实际休眠；恢复=Go 产能对齐（战略 P2）。
- **R-2 live stop 未测**：单 chunk 任务 3.74s 完成，stop 窗口不可行；stop 路由挂载+校验已证。
- **R-3 dataflow 探针未打活**：会造孤儿任务（无消费方）违 R3，代码级取证替代。
- **R-4 注册 fixture 经 API**：agentui 前端无注册页；UI 表单登录因浏览器 cookie-jar 与存量会话共享改走同通道 BFF 端点（表单形态已在上批真机验证）。
- **R-5 membership 不由 ensure 创建**：KB_IDENTITY_MODE=team 门控刻意跳过（§11.6 syncer tenant-scope 语义）——新成员租户可见性仍走 seed-tenant-membership.sh（既定运维路径），ensure 只覆盖 user 投影（102 根因）。
- **R-6 GPUStack 外部依赖**：embed 段经 ai.wust.edu.cn 端点（worker 位图 embedding_model 实证解析成功）；外网断则 embed 停摆（all-or-nothing 闸门会拒绝启动=安全侧倒向）。

## 5. 遗留建议（不阻塞）

1. dataflow/memory 任务的 Go 消费实现（战略 P2 endgame 主项）。
2. 生产部署清单需补：rag-worker systemd/supervisor 化 + CGO 原生构建物 + RAGFLOW_DICT_PATH 装配（manual §12）。
3. 摄入器管理面（:9381 ingestors）可观察 Go worker 心跳（TASKEXE 集合）——下次管理页走查可顺带截证据。
4. e2e-ens-member/mem_05431a… 如需清理走 DB（网关无删除 API）。

## 6. 九步闭环声明

调研（worker 启动面/混流边界/CGO 实证）→手册→双向检视→大纲→基线（P0 证据沿用 P1 批+当日 WARN）→spec 预授权门→实施（纯配置编排，零代码改动）→部署+生效反查→回归 13 例→本报告。两处现场升级：CGO=1 原生模式（PDF 路径复原）、documents 参数键名=document_ids 契约确认。
