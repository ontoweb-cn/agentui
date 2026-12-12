# Spec：切流 P1 缺陷批（cutover-p1-batch）

日期：2026-12-12 ｜ 状态：**已获用户预授权**（本消息列表即范围），落盘后连续执行至步 9
范围来源：用户指令「P1 缺陷/风险」六项 + DSL 活体 ｜ 前置调研：outline/cutover-p1-batch-research.md

## 缺陷清单与处置决议

| 编号 | 缺陷/风险 | 处置 | 改动面 |
|---|---|---|---|
| F-1 | 运行 BFF=15 条旧规则（files→9382 未落地，SERVICES.md 第四批口径丢失） | **修**：恢复 16 前缀并**同时把 system 三条精确规则扩成前缀**（F-4 合并落规则），重启 BFF | bff/.env（不入 git）+ 重启 |
| F-2 | F-A3 修复（backendId\|\|"0"）未提交 | **修**：scoped 提交（分支 simon，不推送） | agentui backend-context.ts |
| F-3 | users/me code:102 双重根因：①查询键剥 mem_ 前缀错位（既有行也查不到）②无首访投影；叠加 ensure 合成值打回（nickname） | **修**：rag-go handleUserProfile 三步（ActingIDs 双查→UserShell.EnsureUserShell 兜底→合成值时身份镜像 enrich 后重读）；Python ensure_team_user 冲突分支停止覆盖 nickname；存量两行修复 + seed 脚本补 enrich | intellect-rag（user_routes.go + adminusers 新 enrich 方法）+ intellect-kb-app（user_service.py 一处）+ dev-loop（seed 脚本）+ 一次性 SQL |
| F-4 | system/* 仅精确切 3 条 | **修**：并入 F-1 前缀规则；tokens 三条维持 W6 判退（R6） | 随 F-1 |
| F-5 | GET /chatbots 裸列表缺 | **结案 R6**：上游从未存在（kb-app 历史仅 2 条实体路由已切 rag-go；最近似=GET /chats 已有）；不发明新路由 | 无改码 |
| F-6 | /retrieval/test 缺 | **结案 R6**：路径从未存在（探测笔误）；真语义=POST /retrieval（rag-go 已 1:1 移植）+ /datasets/{id}/search（UI 链已切）——步 8 活体对拍验收 | 无改码 |
| F-7 | created_by 零 UUID | **结案 R6**：双侧同构（Python knowledgebase_service.py:539 同写 tenant_id），零 UUID=0000 租户 id，非缺陷不改码 | 无改码 |
| F-8 | imt_ 每请求两条 warning 噪音 | **修**：JWT/APIToken 两分支加 imt_ guard（语义等价，imt_ 对两分支恒不命中） | intellect-kb-app api/apps/__init__.py |
| F-9 | platform/status dependencies 键名 mysql | **修**：改 postgres（探真库 PG；无消费方） | intellect-kb-app internal/platform/handler.go:131 |
| F-10 | DSL 执行面无活体证据 | **修（验证项）**：UI 建 agent→画布→组件调试，取证 kb-platform→dsl hop | 无改码（UI 驱动） |
| D-1 | files 切流可见性代价：Python 时代多桶对象经 rag-go 单桶读不可见 | R6 注记（夹具 e2e-test.md/.txt，重传口径；P0 存储分裂另专项） | 无 |
| D-2 | ProfileJSON 缺 4 装饰字段（create_date/update_date/is_authenticated/is_anonymous） | R6 注记（对照差异，非本批） | 无 |
| D-3 | 步骤 7 重启将载入 rag 仓/kb-app 仓**前批未提交物料**（api-token 批/chunk_api 退役批等） | R6 注记：go run 从工作树构建，非本批引入；本批提交严格 scoped | 无 |

## 修复方案要点

### F-3 rag-go users/me（核心）
1. `internal/httpapi/user_routes.go` handleUserProfile：
   - `acting, ownerAlso := access.ActingIDs(id.Caller)`；先 `GetUserProfile(acting)`，miss 且 ownerAlso≠acting 再查 ownerAlso；
   - 仍 miss 且 `s.cfg.UserShell != nil`：`EnsureUserShell(acting, id.Caller.TenantID, id.Caller.Role)` → 重读；
   - 命中且 `auth_provider=="intellect-team"` 且（nickname==id 或 email==id@team.local）：`EnrichTeamUserFromIdentity` → 重读。
   - 失败路径全部降级为现有 102/错误信封（ensure/enrich 失败不 500，log 可见）。
2. `internal/adminusers`（新方法）`EnrichTeamUserFromIdentity(ctx, userID)`：
   `UPDATE "user" SET nickname=iu.display_name, email=iu.email FROM identity_link l JOIN identity_user iu ON iu.id=l.local_id
    WHERE l.source='team' AND l.entity='member' AND l.external_id="user".id AND iu.display_name<>''
      AND "user".id=? AND ("user".nickname="user".id OR "user".email="user".id||'@team.local')`
   （MySQL 方言对应改写；email UNIQUE 冲突→捕获跳过 best-effort）。
3. Python `api/db/services/user_service.py`：PG `ON CONFLICT DO UPDATE SET` 删 `nickname = EXCLUDED.nickname,`；
   MySQL `ON DUPLICATE KEY UPDATE` 删 `nickname = VALUES(nickname),`。
4. 存量修复（一次性，事后留痕 REPORT）+ `dev-loop/seed-tenant-membership.sh` 追加 enrich UPDATE。

### F-1/F-4 规则
`RAG_GO_RULES` 终态 14 条目（覆盖面=原 16 前缀口径，system 3→1 合并）：
system(前缀)/models/datasets/chats/connectors/users/chat-channels/chatbots/providers/retrieval/files → 9382；
agents/agentbots/tenants → 9381。

## 手册↔代码双向检视声明

手册 docs/cutover-p1-batch-manual.md 每条口径的代码依据见 outline/cutover-p1-batch-research.md
（全部带 文件:行号）；代码→手册方向：本批无未捕获的新用户可见行为（改码面=投影修复/日志静默/标签）。

## 测试与回归

大纲 outline/cutover-p1-batch.md 五组 13 例；报告 reports/REPORT-cutover-p1-batch-2026-12-12.md；
证据 results/cutover-p1-batch/。

## 提交与部署

- 提交（scoped，分支各仓当前分支，**不推送**）：
  - agentui：backend-context.ts（F-2）+ 本批测试资产/手册
  - intellect-rag：user_routes.go + adminusers enrich（F-3）+ 本批测试资产
  - intellect-kb-app：user_service.py + __init__.py + handler.go（F-3/F-8/F-9）
  - dev-loop：SERVICES.md + seed 脚本（不提交？dev-loop 非 git 仓则仅落盘）
- 重启：BFF→rag-server→kb-platform→9380（顺序无强约束，各重启后生效反查见步 7）。
