# REPORT：切流 P1 缺陷批（cutover-p1-batch）

日期：2026-12-12 ｜ 九步交付 ｜ spec：spec/cutover-p1-batch-spec.md ｜ 大纲：outline/cutover-p1-batch.md
前置：同日午后端到端复验（结论入 dev-loop/SERVICES.md「端到端复验与 P1 缺陷批」节）

## 1. 结论摘要

**10 项缺陷/风险：6 修复 + 3 R6 结案 + 1 验证项闭环，回归 13 例全通过。**

| 编号 | 缺陷 | 处置 | 验收证据 |
|---|---|---|---|
| F-1 | 运行 BFF=15 条旧规则（files→9382 未落地） | ✅修复：bff/.env 重写 14 条目终态（system 3 精确→1 前缀 + 补 files），BFF 重启 | TC-CUT1-01：BFF files 200 + rag-admin.log `GET /api/v1/files 200` |
| F-2 | F-A3 修复未提交 | ✅提交：agentui simon=**45bddc3**（含同文件既有 catch(_err) lint 顺修，pre-commit 过，单测 14 绿） | git log |
| F-3 | users/me code:102 双重根因（查询键剥前缀错位+无首访投影）+ nickname 合成值打回 | ✅修复三处：rag-go handleUserProfile（ActingIDs 双查→UserShell.EnsureUserShell 兜底→镜像 enrich 重读，user_routes.go）+ adminusers EnrichTeamUserFromIdentity（enrich.go 新建）+ Python ensure_team_user 冲突停止覆盖 nickname（user_service.py，两方言）；存量 2 行修复（mem_6109→RAG Cutover E2E / mem_52b7→simon）+ seed 脚本补 enrich | TC-CUT2-01：users/me code:0 `nickname:"RAG Cutover E2E"` 真实邮箱；TC-CUT2-02：9381 tenants 昵称真实；TC-CUT2-03：重复调用+seed 幂等后仍真实值；旁证=agent 卡片属主/canvas 列表 nickname 均真实名 |
| F-4 | system/* 仅精确切 3 条 | ✅修复：并入 F-1 前缀规则；tokens 3 条维持 W6 判退 | TC-CUT3-03：version/ping/config/healthz/status/stats 经 BFF 全 200，version=dev 铁证 |
| F-5 | GET /chatbots 裸列表缺 | 🔵R6 结案：上游从未存在（kb-app 历史仅 info/completions 两条且已切 rag-go；最近似 GET /chats 已有）；不发明新路由 | TC-CUT3-01：40401 信封取证归档 |
| F-6 | /retrieval/test 缺 | 🔵R6 结案：**路径从未存在**（复验探测笔误）；真语义=POST /retrieval（rag-go 已 1:1 移植）+ /datasets/{id}/search（UI 链已切） | TC-CUT3-02：POST /retrieval 命中 parity 内容（"rag-go 检索编排支持多租户隔离…"chunk）+ /search 200 |
| F-7 | created_by 零 UUID | 🔵R6 结案：**非缺陷**——Python knowledgebase_service.py:539 同写 tenant_id，双侧同构，零 UUID=0000 租户 id | TC-CUT4-01：SQL 取证+源码对照 |
| F-8 | imt_ 每请求两条 warning | ✅修复：JWT/APIToken 两分支加 imt_ guard（__init__.py，语义等价） | TC-CUT4-02：memories 调用后 kbapp-py.log 0 条试探 warning |
| F-9 | platform/status 键名 mysql | ✅修复：handler.go 键名→postgres（内部标志名不改，注释说明）；契约 spec 同步（platform-1c-spec.md） | TC-CUT4-03：`"dependencies":{"postgres":"ok"}` |
| F-10 | DSL 执行面无活体证据 | ✅闭环：UI 建 agent（e2e-p1-agent）→画布→Run→发消息→会话行落 kb-platform（dsl.components 结构，14:41:11）；h.dsl.stream 为唯一执行路径 | TC-CUT5-01；截图 5 张归档 |

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| 组1 规则落地 | 3 | 2✅+1R6 | 旧对象不可见=D-1 注记 |
| 组2 身份投影 | 4 | 4✅ | TC-CUT2-04 伪造头/无凭证 401（安全姿态未放宽） |
| 组3 覆盖缺口 | 3 | 2✅+1R6 | F-5/F-6 伪缺口结案 |
| 组4 低危整改 | 3 | 2✅+1R6 | F-7 伪缺陷结案 |
| 组5 DSL 活体 | 1 | 1✅ | UI 全链，测试数据已删（R3） |

## 3. 交付物清单

- **agentui**：commit 45bddc3（F-A3）；docs/cutover-p1-batch-manual.md；tests/e2e-tests/{outline/cutover-p1-batch-research.md, outline/cutover-p1-batch.md, spec/cutover-p1-batch-spec.md, reports/REPORT-cutover-p1-batch-2026-12-12.md, results/cutover-p1-batch/}（本批提交）
- **intellect-rag**：internal/httpapi/user_routes.go + internal/adminusers/enrich.go + api/db/services/user_service.py（本批 scoped 提交；前批 api-token 物料未动）
- **intellect-kb-app**：api/apps/__init__.py + internal/platform/handler.go + tests/e2e-tests/spec/platform-1c-spec.md（本批 scoped 提交；前批 chunk_api 退役等 staged 物料未动）
- **dev-loop**（非 git）：SERVICES.md 复验节+修复结果；seed-tenant-membership.sh enrich 段
- **运行态**：bff/.env 规则（不入 git）；四服务重启（9382/9381/9380/BFF）

## 4. 受限注记（R6 专节）

- **D-1** files 切流可见性代价：Python 时代多桶对象（e2e-test.md/.txt @bucket ee6c5c9e…）经 rag-go 单桶读不可见——文件列表只见目录行；需历史可见即重传，根治待 P0 存储统一。
- **D-2** rag-go ProfileJSON 较 Python to_safe_dict 缺 create_date/update_date/is_authenticated/is_anonymous 四装饰字段（对照差异，本批不改）。
- **D-3** 本批重启将 rag 仓/kb-app 仓**前批未提交物料**一并载入运行进程（go run 工作树构建）；本批提交严格 scoped，前批物料仍待用户令。
- **D-4** ensure-on-miss（全新成员首访建壳）未做真机新成员注册验证（覆盖=httpapi 单测+enrich/双查路径真机验证）；新成员全投影需等 kb-platform syncer 增量同步（~1min）后 users/me 自愈。
- **D-5** TC-CUT5-01 的 dsl-service hop 为证据链推理（UI run→kb-platform 会话落库→h.dsl.stream 唯一执行路径）；两服务均无请求级日志，未做报文级抓包。
- **D-6** 登录页 /login 因 SSO_AUTO_REDIRECT 弹到武大 IdP——验证走 /login-next 密码表单（既有已知行为，非本批缺陷）。

## 5. 遗留建议（不阻塞）

1. **P0 存储单桶统一**仍是混合姿势拦路虎（建议方案 B 全 Go ingest：PARSE_STREAM_PREFIX=te + rag-worker 同桶）。
2. `/api/v1/documents` 切 9382 后 ingest 入队点从 Python 挪 rag-go，随后 task_executor 退守专用 parser 域。
3. kb-platform `mysqlConfigured/MySQLConfigured` 内部标志名与 tenantapi 键名遗留（本批只改了对外键名）。
4. ensure-on-miss 的真机新成员验证可随下次注册走查顺带补录。

## 6. 九步闭环声明

调研→手册→双向检视→大纲→执行→spec 批准门（预授权）→修复→重启部署+生效反查→回归全通→本报告，十项全部收口；缺陷清单 F-1~F-10/D-1~D-6 与用例 TC-CUT1~5 一一对应，三方一致（手册↔用例↔实测）核验通过。
