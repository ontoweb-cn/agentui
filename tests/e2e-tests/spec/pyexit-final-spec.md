# pyexit-final Spec（2026-12-12 深夜，九步批准门）

> 模块=Python 交付层退场最后一役。继承 `py-face-retirement-spec.md`（12-10，其 §3 ①-⑥ 中 ①②③④ 已被后续批次执行完毕，⑤⑥ 归入本批）。
> 调研：`outline/pyexit-final-research.md`（三路深挖+真源核对）；大纲：`outline/pyexit-final.md`；手册：`docs/pyexit-final-manual.md`。

## 1. 缺陷清单（本轮实测编号）

| 编号 | 级别 | 缺陷 | 修复 |
|---|---|---|---|
| D-PYF-01 | P1（切流阻断） | searchapp completion 两条路由未挂 userauth.RequireUser（handler.go:69-77）→rag 路径 UserID 恒 ""，全部请求 109 | 注册补中间件（对齐同文件其余 6 条）+2 单测（creator 放行/非 creator 109） |
| D-PYF-02 | P2（契约） | mcp test 端点 Go=map，Python=list（handler.go:428 vs mcp_api.py:342-359） | Go 改 list 对齐+单测 |
| D-PYF-03 | P2（接线） | start-kbapp-go.sh 缺 KB_RAG_API_BASE →searches completion 切流即 503 | 补 env=:9382（生产登记 T6 checklist） |
| D-PYF-04 | P2（工具链） | gen-api-types.ts 默认在线拉 9380 openapi.json →9380 停后类型生成断 | 切离线工件（OPENAPI_SPEC_URL 已支持）+工件入库 |
| D-PYF-05 | P1（产品口径） | system tokens 前端页 vs 已删的 tokens 面（F-S1）：页 TODAY 已对 rag-go 404 | 待批 Q1 |
| D-PYF-06 | P2（endgame 判据） | rag.flow 组件注册挂在 intellect_server.py 启动（:188-189）→9380 停即断 | 迁 dsl boot 登记（保留引擎路径） |

## 2. 修复范围（步骤 6 执行清单）

1. kb-app（Go）：D-PYF-01/02 修复+单测；kbapp-go 启动脚本（dev-loop）补 KB_RAG_API_BASE。
2. agentui：RAG_GO_RULES 增 5 前缀（searches→9381/searchbots→9382/mcp→9381/tasks→9382/auth→9382）；gen-api-types.ts 离线工件（D-PYF-04）；Q1 若批→删 tokens 页。
3. kb-app（Python 删码，切流验证后）：search_api.py/bot_api.py/mcp_api.py/task_api.py/user_api.py auth 9 条/system tokens 3 条/openapi 2 条/dev_only 3 条/api/channels（3.2k 行，⑥）/intellect_server.py 启动面收缩+rag.flow 处置（D-PYF-06）。
4. rag-go：死路由核对（verdict #9，/system/tokens 残留等）。
5. 本地停机演练：kill 9380→TC-PYF-5 全表（endgame 本地判据达成）。
6. 生产 T6 checklist+helm RULES diff 草案（不执行，D10 双跑观察属部署窗口）。

## 3. 待批裁决（用户门）

- **Q1（必答）**：system tokens 页处置——建议删前端页+两侧路由（zero_consumer+rag-go W6 已删+页 TODAY 已 404）。
- Q2（建议默认接受）：searches completion SSE 伪流式观感差异。
- Q3（建议默认执行）：mcp test 形状对齐为 list。
- Q4（建议默认）：本批边界=本地切流+删码+停机演练+T6 交付物；生产部署不在本批。

> **2026-12-12 深夜批准回填**：Q1=**删前端页+两侧路由**；Q4=**本地退场+生产交付物**（T6 只出 checklist+helm diff 草案）；Q2/Q3 按建议默认执行。
> **消费方审计追加缺陷**：D-PYF-07（P1，auth 切流）BFF 社区 auth 腿刻意绕过 RULES（auth.ts:522）→社区腿（login/me/logout/channels/oauth 五处）改 resolveRagBaseUrl RULES 感知；D-PYF-08（P2）webui 直连 9380 三腿（storage-config/upload+parse/models）→实测改指 9382，storage/config 若 Go 缺则 R6+T6 登记，document_api.py/system_api.py 删码随之定夺。

## 4. 报告与归档路径

- EXEC：`tests/e2e-tests/results/pyexit-final/EXEC-2026-12-12.md`
- REPORT：`tests/e2e-tests/reports/REPORT-pyexit-final-2026-12-12.md`（P6 完成报告，接 py-face-retirement 系列）
- 提交：agentui/intellect-team?（无）/intellect-kb-app/intellect-rag（死路由核对如涉及）
