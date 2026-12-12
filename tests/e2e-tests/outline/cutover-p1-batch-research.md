# 调研笔记：切流 P1 缺陷批（cutover-p1-batch）

日期：2026-12-12 ｜ 前置：端到端复验（同日午后，结论见 dev-loop/SERVICES.md「端到端复验与 P1 缺陷批」节）
仓库：agentui（BFF）/ intellect-rag（rag-go）/ intellect-kb-app（kb-platform Go + Python 面）/ dev-loop（台账）

## 1. BFF 规则 16 前缀未落地（files→9382）

- 运行进程：tsx watch PID 随时会变（`pkill -f 'tsx watch --env-file=bff/.env'` + `npm run dev:bff` 后台重跑；
  进程树 = npm→tsx watch→node child，杀 watch 即带子）。**tsx watch 不因 .env 重启**（实测）。
- `bff/.env` RAG_GO_RULES 现状 15 条；SERVICES.md 第四批口径=16 条（+=`/api/v1/files=http://127.0.0.1:9382`）。
  files 前缀不在 FORBIDDEN_GO_PREFIXES（admin/platform/bff/wargame），合法性校验可过。
- **可见性代价（R6）**：Python 时代 file 对象为多桶物理布局（现存 e2e-test.md/.txt @ bucket ee6c5c9e…），
  rag-go files 柜单桶读（RAG_GO_MINIO_BUCKET=rag-go-files）不可见 → 切流后经 BFF files 面看不到这两件
  （dev 夹具级损失，重传即可）。file 表存量 10 行（多为目录/夹具）。
- BFF .env 不入 git（gitignored），本项无提交物，只有运行态变更+回归证据。

## 2. F-A3 未提交修复（agentui）

- `bff/src/middleware/backend-context.ts`：`getBackend(backendId)` → `getBackend(backendId || '0')` 两处
  （P3 Team/Project 注入段 + P5 Tenant 注入段）。r32/切流回归根因修复，与 proxy.ts 内联版、
  resolveBackendContext() 兜底口径对齐。单测 14 绿（`npx vitest run src/middleware/backend-context.test.ts`）。
- git status 仅此一个改动文件 → 提交干净。分支 simon，提交后**不推送**（推送另请示）。

## 3. users/me code:102 身份投影缺口

- 现象：BFF→9382 `GET /api/v1/users/me` → `{"code":102,"message":"User not found!"}`（ragcutover-e2e，
  mem_6109293a162dbc70）。同时 9381 tenants 列表 nickname=mem_6109293a162dbc70（合成值）。
- **根因链**（调研实锤，双重根因）：
  1. **查询键错位**：rag-go `user_routes.go:50` 用 `Caller.UserID`（**剥 mem_ 前缀**，identity.go:194-205）
     查 `WHERE id=?`（user_profile.go:110-115）；而团队用户行 id=mem_6109293a162dbc70（**带前缀**，
     Python ensure 原样写入）——既有行也永远查不到 → 102。裸 id 用户（0000 租户主 api-token 通道）
     MemberID==UserID 恰好命中，掩盖了此 bug（对拍夹具自洽假象之二）。
  2. **无首访投影**：users 前缀切流前，Python users/me 首访触发 `ensure_team_user`
     （api/db/services/user_service.py:49）建 user 行；切 9382 后 rag-go 无 ensure 语义 → 新成员永不投影。
  3. **合成值 + 打回**：ensure_team_user 写 nickname=member_id、email=member_id@team.local
     （user_service.py:100-101），`ON CONFLICT DO UPDATE SET nickname=EXCLUDED.nickname`
     **每次调用打回**——修数据会被冲掉。
  4. 真实 displayName 在身份镜像：`identity_link(team,member,external_id=mem_…→local_id)` →
     `identity_user(id=local_id, display_name, email)`（PG 实测 mem_6109293a162dbc70→00d13cdc…→
     "RAG Cutover E2E"/ragcutover-e2e@local.test）。
- **修复设计（已定型）**：
  - rag-go `handleUserProfile`（user_routes.go:44-56）：①ActingIDs 双查（acting=MemberID 带前缀 →
    ownerAlso=UserID 裸）②miss 时 `s.cfg.UserShell.EnsureUserShell(acting, caller.TenantID, role)`
    （复用 adminusers/ensure.go:50 逐行对齐 ensure_team_user 的现成实现，Config.UserShell
    routes.go:32/main.go:239 已装配，nil 门控）③命中但 auth_provider='intellect-team' 且
    nickname==id → 身份镜像 enrich（新方法 EnrichTeamUserFromIdentity，dialect 双分支）→ 重读。
  - Python `ensure_team_user`：ON CONFLICT 不再覆盖 nickname（两方言分支各删一词），终止打回；
    不做镜像 enrich（Python 面退役中，rag-go 侧自愈已覆盖）。
  - 存量修复：一次性 UPDATE join（同 enrich 谓词）修 mem_6109/mem_52b7 两行；seed 脚本追加同款
    （未来成员防回归）。9381 tenants nickname 随 user 表行修复即愈（store.go:92 JOIN，不改 kb-platform）。
- rag-go ProfileJSON 与 Python to_safe_dict 字段差异（create_date/update_date/is_authenticated/
  is_anonymous 缺席）记 R6——非本批范围。

## 4. 切流规则覆盖缺口（调研修正：两项是"伪缺口"）

- **`GET /api/v1/chatbots` 裸列表：上游从未存在**。kb-app 历史仅 2 条实体路由（6587d25 已删），
  上游 RAGFlow 同源亦无 list；rag-go 已补齐 info+completions 两条。最近似语义=GET /api/v1/chats（rag-go 已有）。
  **决议：不发明新路由，R6 注记**（双侧 404 非回归；错误形状 rag-go 40401 信封 vs Python Quart 404 各按自身信封，不强求一致）。
- **`POST /api/v1/retrieval/test`：路径从未存在**——系复验时我方探测用错后缀。真实语义三处：
  ①Python chunk_api.py `retrieval_test` 的路由就是 **POST /api/v1/retrieval**（rag-go 已 1:1 移植，
  retrieval_endpoint.go:89+shapeRetrievalResult:319，denied_dataset_ids/chunk 键映射全有）；
  ②UI 检索测试走 `POST /api/v1/datasets/{id}/search`（rag-go 已挂载）——SERVICES.md 第三批
  「UI 检索测试已走 rag-go」即此；③searchbots/retrieval_test（bot_api.py:91-226）仍在 Python，未切无消费方。
  **决议：不新增路由，R6 注记 + 步骤 8 对 POST /retrieval 与 /datasets/{id}/search 做活体对拍验收。**
- **`system/*`**：rag-go 现有 12 条（含 Go 独有 /system/stats），Python 14 条差集=仅 3 条 tokens
  （**W6 有意判退**，batch3.go:114-118 注释；Go 侧 store 方法仍在但 handler 已删）。Python 的
  `/retrieval/test` 语义同上不涉及。**决议：规则扩成前缀 `/api/v1/system=9382`（3 条精确规则替换为
  1 条前缀），tokens 维持判退不恢复（R6）；健康铁证=version 返回 dev 串。**

## 5. 低危观察项（两项 R6 结案、两项改码）

- **created_by 零 UUID → 非缺陷**：Python 建库同写 `created_by: tenant_id`（knowledgebase_service.py:539），
  rag-go 写 c.TenantID（knowledgebase_write.go:147）——**双侧同构**，零 UUID 即 0000 租户 id。
  file 面的成员 id 先例是另一域的约定。**决议：R6 注记结案，不改码**（改了反而偏离 Python 语义）。
- **imt_ warning 噪音 → 改码**：kb-app `api/apps/__init__.py` `_load_user` 试探链 Beta→JWT→APIToken→…
  →imt_（imt_ 在最后）；imt_ token 每请求两条 warning（:248 "No b'.' found"、:273 "No APIToken found"）。
  修法：JWT 与 APIToken 两分支加 `if not auth_token.startswith("imt_"):` guard（对 imt_ 恒不命中，
  语义等价，最小 diff）。
- **mysql 标签 → 改码**：kb-platform `internal/platform/handler.go:131` `"mysql": mysql` 键名改 `postgres`
  （探真库，agentui 前端/BFF 无消费方，grep 实证）。
- **nickname 合成值 → 并入 §3 身份投影批**（rag-go enrich + Python 停止打回 + 存量/seed 修复）。

## 6. DSL 执行面活体

- dsl-service(8099,Go) 在跑（ps 可见；`lsof -iTCP -sTCP:LISTEN` 对 go-run 子进程漏显——记入台账防误判）。
- kb-platform→dsl 四处出站（execution_routes.go:93 componentInputForm / :133 componentDebug / :157 resetDSL /
  :477,:509 stream），头=X-DSL-Token（KB_PLATFORM_DSL_AUTH_TOKEN）。
- 活体路径（R1 用户等价）：agentui /agents 页 UI 建 agent → 打开画布 → 组件调试（debug）→ 断言 dsl hop。
  既有先例：SERVICES.md「智能体页（UI 原生建 agent 成功）」。dsl-service 本地 providers frozen（healthz
  real/fake 边界），LLM=fake 不影响链路证明。

## 7. 部署真源与重启程序（步骤 7 用）

| 服务 | 重启 | 生效验证 |
|---|---|---|
| BFF 9390 | `pkill -f 'tsx watch --env-file=bff/.env'` → 后台 `npm run dev:bff` | 日志首行 / files 面走 9382 |
| rag-server 9382 | pkill go-build rag-server → `bash dev-loop/start-rag-admin.sh` 后台 | 新路由/新字段 live |
| kb-platform 9381 | pkill go-run kb-platform → `bash dev-loop/start-kbapp-go.sh` 后台 | status 键名 postgres |
| kb-app 9380 | pkill `api/intellect_server\.py` → `bash dev-loop/start-kbapp-py.sh` 后台 | imt_ 静默（日志无两连 warn） |

注意：rag 仓/kb-app 仓有**前批未提交物料**（api-token 通道批、chunk_api 退役批等）——本批提交严格限定本批文件；
go run 从工作树构建，重启会一并载入前批代码（已在跑，非本批引入）。
