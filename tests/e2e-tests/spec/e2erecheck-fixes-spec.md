# e2erecheck-fixes Spec（2026-12-12，批准门）

> 用户预授权：「调用九步交付技能逐项实施：1.2 新发现缺陷（按严重度）；A. 仍在链路上活跃的 Python」——本 spec 记录范围/方案/取舍后连续执行，不再中途确认。

## 缺陷清单与修复方案

| 编号 | 缺陷 | 修复 | 仓 | 取舍 |
|---|---|---|---|---|
| F-ER-01 | /v1/runs rag_enabled 缺省 false，会话 kb_ids 不进开关 → AgentUI KB 聊天检索断路 | runs.rs None 分支：apply_session_rag_config 后 `if kb_ids 非空 { cfg.rag_enabled = true }` | intellect-team | 取「kb_ids 非空才启用」而非 chat.rs 无条件启用：无 KB 会话零行为变化（回归面最小）；与 agent_api「缺省全启用」口径的差异留待网关侧统一；body 显式 rag 块优先级不变（enabled:false 仍可关） |
| F-ER-02 | 网关 MEM 代理无伴签 → GAP-11 守卫回开后 401 | GatewayConfig+AppState 增 mem_service_token（读 MEM_SERVICE_TOKEN‖INTELLECT_MEM_SERVICE_TOKEN）；build_mem_proxy_request 伴签 X-Intellect-Service-Token | intellect-team | 配置了才发（fail-open 兼容守卫关部署）；MEM_API_KEY fail-closed 语义不动 |
| F-ER-03 | 本地 MCP 桥发现失败 → run 无 Python 工具 | start-team.sh 增 INTELLECT_PYTHON_SRC_ROOT | dev-loop | 仅环境修复（网关代码不动，发现链本身健康） |
| F-ER-04 | P3 遗留八项 | 4a teams/projects 默认 8642；4b admin 回落默认 9380；4c 本地 .env 开 HONEST_401；4d vite RAG_GO_RULES 分流；4e api.ts 注释；4f KB_PLATFORM_ADMIN_PORT 兼容改名；4g 网关注释 9383；4h 矩阵车新口径 | agentui+intellect-team+kb-app | 4f 用新旧双读兼容（发版窗口内不动 k8s manifests 语义）；4c 仅本地 .env 不入库 |
| F-ER-05 | A 类 Python 死面收口 | 删死文件 7+llm_app 8 个；删孤儿测试 10 文件；pytest gate+9380 重启 404 取证；矩阵车复跑 | intellect-kb-app | 暂缓删四文件（活 import 零流量）记 R6-2；auth/searches/searchbots/mcp/tasks/channels/openapi/thumbnails/启动期职责=R6-3 留档后续批次 |

## 报告与归档路径

- 执行记录：`tests/e2e-tests/results/e2erecheck-fixes/EXEC-2026-12-12.md`
- 报告：`tests/e2e-tests/reports/REPORT-e2erecheck-fixes-2026-12-12.md`
- 手册：`docs/e2erecheck-fixes-manual.md`；大纲：`outline/e2erecheck-fixes.md`；调研：`outline/e2erecheck-fixes-research.md`
- 提交：agentui（BFF+vite+api.ts+entrypoint+测试资产）、intellect-team（runs.rs/proxy.rs/config.rs）、intellect-kb-app（删码+矩阵车）；dev-loop 不入库

## 验收口径

1. TC-ER-1~5（outline）全 PASS 或 R6 注记。
2. 每修复项用户级证据：①KB 会话检索命中 9382 日志+回答引用 KB；②/v1/mem 200；③网关日志桥连接；④逐项单测/grep/实测；⑤pytest 全绿+404 取证+矩阵 ALL PASS。
3. BFF vitest 定向（teams/projects/admin-users 相关套件）+ 网关 cargo 增量编译零错误。
