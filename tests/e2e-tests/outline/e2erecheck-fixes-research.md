# e2erecheck-fixes 调研笔记（2026-12-12）

> 模块=端到端复核（2026-12-12）发现的四缺陷修复 + A 类活跃 Python 收口。
> 前置调研=同日四路代码审计+真机走查（见项目记忆 e2erecheck-2026-12-12），本笔记只记**修复落点**的补充精读。

## 缺陷① /v1/runs rag_enabled 缺省 false（AgentUI KB 聊天断路）

- 缺省链：`intellect-config/src/parts.rs:1214` `rag_enabled: self.rag_enabled.unwrap_or(false)`。
- 三执行路径对比：
  - chat.rs（OpenAI 路径）:854/963 `cfg.rag_enabled = true`（缺省启用）。
  - agent_api.rs:596-603 `apply_rag_block` 后 `if rag_obj.is_none() { cfg.rag_enabled = true }`（PR-2 F2 兼容：只有显式 false 才关）。
  - **runs.rs（/v1/runs，BFF 聊天走此路径）：无兜底**——`run_and_close` :265-280 只在 body 无 rag 块时 `apply_session_rag_config`（chat.rs:731-764 只补 kb_ids/rag_scope/rerank_id/prompt_config，不补 rag_enabled）。
- BFF adapter：`bff/src/services/adapters/intellect-enterprise/intellect-enterprise-adapter.ts:331-343` sendMessage body 只有 `{input, session_id, model?, attachments?}`——不传 rag 块。
- 会话行：`sessions` 表 kb_ids 列持久化正常（实测 `api_1797083648_…` 行有 kb_ids+member_id）。
- 实测证据：无 rag 块=20 tool defs 无 search_knowledge；显式 `rag:{enabled:true}`=RAG manager init 9382+21 tool defs+9382 `/api/v1/retrieval` 200（21:58:13 命中）。
- **修复落点（网关 runs.rs:267-279 None 分支）**：`apply_session_rag_config` 之后，若会话 kb_ids 非空 → `cfg.rag_enabled = true`。
  - 取「kb_ids 非空才启用」而非 chat.rs 的无条件启用：无 KB 会话行为不变（零回归面），KB 会话精确修复；body 显式 rag 块仍最高优先（Some 分支不动）。
  - 与 agent_api PR-2 注释口径的差异（session 无 kb_ids 仍关）记入 spec 取舍。

## 缺陷② 网关 MEM 代理腿无伴签 401

- mem 守卫：`intellect-mem/internal/handler/identity.go:126-140` checkServiceToken——带 X-Intellect-* 身份头必须配对 `X-Intellect-Service-Token`（值=MEM_SERVICE_TOKEN），否则 401 identity_service_token_invalid。本地守卫已回开（start-mem.sh 2026-12-12 恢复 export）。
- 网关侧：`build_mem_proxy_request`（proxy.rs:327-411）注入身份头(:369)+X-MEM-Tenant-ID 镜像(:375)+Bearer MEM_API_KEY(:387-404)，**无伴签头**；全仓无 countersign 实现。
- 配置链：GatewayConfig.mem_api_key（config.rs:123）读 MEM_API_KEY|INTELLECT_MEM_API_KEY（config.rs:576-583）；AppState 字段 mod.rs:363-371+装配 mod.rs:1275-1283。
- **修复落点**：
  1. config.rs 新增 `pub mem_service_token: String`（读 MEM_SERVICE_TOKEN，alias INTELLECT_MEM_SERVICE_TOKEN，同名 env 与 mem-server/env.sh/kb-platform 回退链一致）。
  2. mod.rs AppState 增 `mem_service_token: Option<String>`+装配。
  3. proxy.rs build_mem_proxy_request 在身份头 apply 之后 attach `X-Intellect-Service-Token`（配置了才发；未配置=守卫关部署不受影响，fail-open）。
  4. config.rs:116 doc 注释 9381→9383 修正（顺带）。

## 缺陷③ 本地 MCP 桥发现失败（run 无 Python 工具）

- 发现顺序：INTELLECT_PYTHON_SRC_ROOT → INTELLECT_HOME → exe 祖先 → cwd → config 键（intellect-config/src/python_src.rs:69-124）；本地四处均无 python_tool_server/，真身=`~/workspace/intellect-team-python/python_tool_server/`。
- 日志实证：`python3.11: No module named python_tool_server`+「MCP bridge not available … running without tools」。
- **修复落点（dev-loop，不入库）**：start-team.sh 增 `export INTELLECT_PYTHON_SRC_ROOT="$HOME/workspace/intellect-team-python"`。

## 缺陷④ P3 遗留清单（逐项落点）

| # | 项 | 落点 | 方案 |
|---|---|---|---|
| 4a | teams/projects 网关 client 回退默认 9381 | bff/src/routes/teams.ts:72、projects.ts:63 | 默认改 `http://127.0.0.1:8642`（与 harness-backends.json enterprise endpoint 一致）+注释 |
| 4b | INTELLECT_ADMIN_URL 默认 9381 名不副实 | bff/src/routes/admin-users.ts:255-260 | 默认链 `INTELLECT_ADMIN_URL → INTELLECT_RAG_URL(9380 Python) → 字面 9380`；「Flask」语义=kb-app Python |
| 4c | HONEST_401 本地未开 | bff/.env（不入库） | 增 `BFF_PROXY_HONEST_401=true`；代码已就绪（proxy.ts:287-316） |
| 4d | vite dev `/api`、`/v1` 直连 9380 旁路 | vite.config.ts:53-56、228-237 | 解析 `RAG_GO_RULES`（与 BFF/docker gen-go-split 同源格式）生成有序前缀代理数组，置于 /api、/v1 catch-all 之前；未设 RULES=旧行为 |
| 4e | api.ts:249 过时注释 | src/utils/api.ts:249-254 | 改为「全走 Gateway session API；旧 chats 代理 410（proxy.ts:133-149）」 |
| 4f | PYTHON_ADMIN_PORT 命名漂移 | docker-entrypoint.sh:7,20,22、docker-entrypoint.source.sh:10,16、docker-compose.yml:10、deploy/subpath/{docker-entrypoint.sh:17,40,k8s-deployment.yaml:59-61}、RUNNING.md:141 | 改名 KB_PLATFORM_ADMIN_PORT，读取兼容回退 `${KB_PLATFORM_ADMIN_PORT:-${PYTHON_ADMIN_PORT:-9381}}`（老 manifests 不破坏） |
| 4g | 网关 config.rs:116 注释端口漂移 | intellect-gateway/src/config.rs:115-118 | 9381→9383 示例修正 |
| 4h | 矩阵车口径 | kb-app tests/e2e-tests/fixtures/mem-admin-stub-migration/admin_matrix.py | 改「Go 契约断言（不变）+Python 删码守卫（py=404 即 PASS，py 复活 code:0 即 FAIL）」 |

## A 类活跃 Python 收口（kb-app :9380）

- 死文件 7 个（grep 全 api/ 零 import 方，2026-12-12 复核）：`api/apps/services/{dataset,file,models,provider}_api_service.py`、`api/apps/services/canvas_replica_service.py`（Go=kb-platform internal/agentflow/replica.go）、`api/services/model_config_client.py`、`api/services/qa_migrate.py`。
- llm_app.py（/v1/llm 8 路由）：api/ 零消费方 + agentui 前端/BFF `/v1/llm` 零命中 → E5 裁决 G7 成立，本轮删。
- 孤儿测试 10 文件（import 已删/将删模块，testpaths=test/unit_test 之外不进 gate）：test/testcases/conftest.py 等（清单见 EXEC）。
- **暂缓删**（活 import 零流量，等影子收敛）：memory_api_service.py、api/adapters/mem_rest_service.py、mem_types.py、document_api_service.py——记 R6。
- 不可收口（后续批次）：auth 链 9 条、searches、searchbots、mcp、tasks、thumbnails、openapi.json、channels 运行时、启动期职责（init_web_db/provisioner/LiteLLM/mem bootstrap/update_progress）——迁移判据=closeout plan P0-B/E5。
- gate：`pytest test/unit_test`（pyproject testpaths:146）；重启后 9380 删码路由 404 取证。

## 环境与运行态基线

- 服务：9391/9390/8642/9380/9381/9382/9383/8099/9119 全 UP（2026-12-12 21:4x 实测）。
- 测试账号：ragcutover-e2e / E2eLocal-20261212（SERVICES.md:127）；BFF 直打登录=无前缀 `/auth/login`。
- 数据集 8dffdcd99c8f13cb68c58ae096444439（全Go摄取验证，4 chunks）；KB 会话 api_1797083648_5ef6e69da26e4b194731774da9e955cb（kb_ids 已绑）。
- 遗留物清理项：网关半注册成员 e2e_probe_1212（SQL 删）。
