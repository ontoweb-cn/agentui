# 切流 P1 缺陷批 · 维护者手册（cutover-p1-batch）

日期：2026-12-12 ｜ 适用：本地 D10 切流环境（九进程全绿，见 dev-loop/SERVICES.md）
性质：API 契约级口径手册（本批无新页面，全部为服务行为与数据投影口径）

## 1. 切流规则（BFF RAG_GO_RULES）

**16 前缀终态**（`.env`，改动后必须手动重启 BFF——tsx watch 不认 .env 变更）：

- → rag-go(9382)：`/api/v1/system`（前缀，覆盖 version/ping/config/healthz/stats/config/log/storage/config/app_permissions 等 12 条）、`models`、`datasets`、`chats`、`connectors`、`users`、`chat-channels`、`chatbots`、`providers`、`retrieval`、`files`
- → kb-platform(9381)：`agents`、`agentbots`、`tenants`
- 不入表（继续 Python 9380）：`documents*`（ingest/parse 入队）、`memories*`、`searchbots`、`/v1/llm`、canvas 组件调试等

**files 面（新增切流）**：知识库/文件管理页的 `/api/v1/files*` 走 rag-go files 柜。**边界**：Python 时代
上传的文件对象（多桶物理布局）经 rag-go（单桶 `rag-go-files`）不可见——需要历史文件可见即重传，或先落地
存储单桶统一（见 SERVICES.md P0 项）。

**system 面（前缀扩平）**：原 version/ping/config 三条精确规则扩为整个 `/api/v1/system` 前缀。
`/system/tokens` 三条为**有意判退**（W6，api_token 通道已被 withIdentity 三级回退替代），rag-go 404 为预期。

## 2. 用户身份投影（users/me 与 tenants 昵称）

**口径**：网关成员（imt_ 会话）经 BFF 调 `GET /api/v1/users/me`：

1. rag-go 以「成员 id（带 mem_ 前缀）优先、裸 id 兜底」双查 user 表；
2. 查不到 → 首访自动建壳（user+tenant+membership 三行，幂等，语义=Python ensure_team_user 移植）；
3. 命中但昵称/邮箱还是合成值（`mem_<id>@team.local`）→ 从身份镜像（identity_link→identity_user，
   kb-platform syncer 从网关 PG 投影）补真实 displayName/email，幂等不打回。

预期字段：`nickname` = 网关 displayName（如 "RAG Cutover E2E"）、`email` = 网关邮箱；
`code:102 "User not found!"` 不应再出现于真实成员。

**tenants 列表昵称**（9381）：JOIN 同一张 user 表——users/me 自愈或批量修复后，昵称即显示真实姓名，
kb-platform 无需改码。

**Python 面同步口径**：`ensure_team_user` 冲突分支不再覆盖 nickname（修过的名字不会再被合成值打回）。

## 3. 检索与机器人面口径（结案注记）

- `POST /api/v1/retrieval`（rag-go）：= 原 Python chunk_api 检索测试语义（dataset_ids+question+分页+
  denied_dataset_ids+chunk 键映射），1:1 移植，知识库「检索测试」可用。
- `POST /api/v1/datasets/{id}/search`（rag-go）：知识库页 UI 检索测试入口，已切流。
- `GET /api/v1/chatbots` 裸列表：上游从未存在（历史仅 {id}/info 与 {id}/completions，rag-go 均已补齐）。
  前端无消费方；404（40401 信封）为预期。
- `/api/v1/retrieval/test` 后缀路径：从未存在（历史探测笔误），勿据此报障。

## 4. 日志与状态口径

- **imt_ 会话静默**：Python 面每请求不再出现 "load_user from jwt got exception No b'.' found" 与
  "No APIToken found for token=imt_…" 两连 warning（imt_ 令牌跳过 JWT/APIToken 试探，语义不变）。
- **平台状态**：`GET :9381/api/v1/platform/status` 的 dependencies 键名 `mysql` → `postgres`
  （探的一直是真库 PG，纯标签修正；该键无前端消费方）。
- **datasets created_by**：维持租户 id 语义（与 Python 同构，零 UUID=0000 默认租户），**非缺陷**；
  文件面的 created_by（成员 id）是另一域约定，两域不一致为历史设计。

## 5. DSL 执行链（活体口径）

智能体页建 agent → 打开画布 → 组件调试：BFF `/canvas/{id}/components/{cid}/debug` → kb-platform
execution_routes（componentDebug）→ dsl-service(8099)（X-DSL-Token）。本地 dsl-service providers frozen
（healthz real/fake 边界），LLM 等依赖为 fake，链路证明不受影响。
排查提示：dsl-service 的 go-run 子进程可能不被 `lsof -iTCP -sTCP:LISTEN` 列出——以 `ps`/curl 为准。

## 6. 已知边界（本批不改，见 REPORT 受限注记）

- 对象存储单桶/多桶分裂（P0，另专项）：混合姿势下 rag-go 上传 + Python worker 解析断裂。
- documents/memories/searchbots 前缀仍在 Python；`/v1/llm`、openapi.json、channel 长连接为 Python-only。
- ProfileJSON 相比 Python to_safe_dict 缺 4 个装饰字段（create_date/update_date/is_authenticated/is_anonymous）。
