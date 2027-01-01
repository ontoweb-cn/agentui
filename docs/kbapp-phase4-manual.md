# 手册：Phase 4 收口与加固（U18-b / U19 / U20 / U21 / U22，2027-01-01）

业务口径手册（面向运维/管理员/门户使用者）。实现细节与验证证据见
`tests/e2e-tests/reports/REPORT-phase4-2027-01-01.md`。

## 1. U18-b：kb-app 运维管理面双通道（D7）

### 1.1 谁能进 kb-app 管理面

kb-app 管理面（`/api/v1/admin/*`、`/admin/v1/*`）现在接受**两种身份通道**，任一通过即可：

| 通道 | 凭证 | 何时可用 | 权限 |
|---|---|---|---|
| legacy 超管会话 | `Authorization: Bearer <admin-session>`（`POST /api/v1/admin/login` 签发） | `KB_LEGACY_ADMIN_SESSION`=true（默认）且 `KB_BREAK_GLASS_ADMIN`=true（默认） | 超管全量（break-glass） |
| uid 断言 + 应用权限点 | `X-UID-Assertion`（EdDSA JWS，aud=kb-app）+ uid 应用权限点 | 配置了 uid 断言验签（JWKS/静态公钥）且 uid M2M 凭据可查权限点 | `app/kb-app:platform-admin` → 全量读写；`app/kb-app:ops-read` → 只读（GET/HEAD/OPTIONS） |

- 权限点来自 uid 应用契约 `kb-app`（U18-a：`platform-admin` / `ops-read`，平台档）。
  kb-app 用既有 uid M2M 凭据（`KB_IDENTITY_UID_CLIENT_ID/SECRET`）调
  `GET /api/sync/app-permissions?subject=<断言 sub>` 解析（uid 侧按 `subject` 先查
  `unified_id` 再回退 `principal_uuid`，同 `PersonAuthState` 口径；`unified_id`/
  `principal_uuid` 显式参数保留）；查询失败=无权限（fail-closed）。
- **`ops-read` 只读范围（评审 SEC-P4-01 收紧）**：仅允许下列 GET/HEAD 端点——
  `GET /api/v1/admin/version`、`GET /api/v1/admin/log_levels`、`GET /api/v1/admin/configs`、
  `GET /api/v1/admin/services`、`GET /api/v1/admin/services/{id}`；其余全部拒绝
  （包括 `users/{email}/keys`、`variables`、`environments`、`sandbox/config`、
  `kb/executions`、`files/shares` 与 `/admin/v1/*` 身份域）。
- 权限缓存：成功结果缓存 30 秒（uid 侧回收权限后最多 30 秒生效，auth_version 强制下线
  不受此限）；失败结果短负缓存 5 秒（避免无权限断言持有人在 uid 故障时放大请求）。
- 拒绝口径：未认证=未认证信封（legacy 面 HTTP 200+code 401 / v2 面 401/40101）；
  断言有效但无权限点（或只读权限写操作）= 非管理员（legacy 面 400+code 100 / v2 面 403/40301）。
- 审计：两种通道都落 `adminaudit` JSONL，actor=该管理员邮箱（uid 通道取 `identity_user.email`，
  缺失回退本地用户 id）——`/admin/v1/*` 的审计 tee 已移到认证之后（此前 actor 恒空）。
- 开关：
  - `KB_LEGACY_ADMIN_SESSION=false`：关闭 legacy 超管会话通道（legacy token 一律 401），只留 uid 断言通道。
  - `KB_BREAK_GLASS_ADMIN=false`：关闭本地 break-glass 管理员——跳过默认超管引导
    （`EnsureDefaultAdmin`）并拒绝 `POST /api/v1/admin/login`（401）。
  - 两项任一为 false 即关闭 legacy 会话通道；默认均为 true（保留 break-glass，回滚=置回 true）。
- **BFF**：`/api/v1/admin/*` 管理代理在存在 IdP 会话时自动附带 `X-UID-Assertion`
  （aud=`BFF_UID_ASSERTION_AUD_RAG` 或 `kb-app`）；取不到断言时保持原有 legacy 会话透传。
- 断言重放防护：管理面通道启用 `jti` 一次性校验（`userauth.MemoryReplayCache`，窗口=断言
  TTL 上限 90s；同一断言第二次出现即 401，缺失 `jti` 的断言同样拒绝）；用户面路由保持历史
  行为（不校验 jti）。多副本部署下缓存为进程内（重复请求落到另一副本仍在 ≤60s TTL 窗口内，
  与 uid 自身 ReplayCache 的部署前提一致）。
- 未认证/无权限的管理面**写**请求会记一行 stdout 日志（`admin auth: ...`，不进审计 JSONL）。

### 1.2 门户运维入口（按权限点门控）

- UID 门户「运行维护」分组新增 **kb-app 运维** TAB：仅当 `/api/me` 的 `permissions` 含
  `app/kb-app:platform-admin` 或 `app/kb-app:ops-read` 时可见（`kb-app-access.ts` 判定，`*` 视为全量）。
- 页面列出 kb-app 运维控制台入口（服务状态/运行时配置/沙箱/平台目录/文件共享/Harness 后端/
  统一认证/租户绑定/监控）。`ops-read` 用户看到只读提示；写入最终由 kb-app 服务端按权限点拒绝。
- 旧 `/admin/*` 控制台：`AdminAuthorizedLayout` 现接受两种会话——legacy 超管会话
  （break-glass）**或** UID 门户会话持 `app/kb-app:platform-admin`/`app/kb-app:ops-read`
  权限点（探针 `GET /api/bff/uid/api/me`）；后者由 BFF 管理代理携带 `X-UID-Assertion`
  调 kb-app，写操作仍受 `ops-read` 服务端拒绝约束。
- 门户 `kbApp` TAB 的入口链接按 `IS_ENTERPRISE` 过滤监控页（非企业版构建不显示死链）。

## 2. U19：sync-back 退役与本地模式

- **口径**：uid 是唯一组织写源。`KB_IDENTITY_MODE=local` 是独立部署形态（不接 uid/team），
  不把本地团队/项目写回 uid。
- `KB_IDENTITY_UID_SYNC_BACK`（默认 false，**已弃用**）：显式置 true 仍可运行但启动日志会打
  `WARNING KB_IDENTITY_UID_SYNC_BACK=true is deprecated (U19)`；默认路径零 sync-back。
- 本地 break-glass 管理员：`KB_BREAK_GLASS_ADMIN`（默认 true）——`false` 时跳过默认超管引导与
  本地超管登录（见 §1.1）。
- 迁移步骤（local(+sync_back) → uid）见 `kb-app docs/tenant-identity-ops-checklist-2026-12-01.md` §9。

## 3. U20：UID 门户新增操作（原 API-only）

| 页面 | 操作 | 谁能做 | 说明 |
|---|---|---|---|
| 人员详情 | 变更状态（离职 left / 暂停 suspended） | `person:write` + 人员范围；仅 `active`/`suspended` 人员显示 | 立即生效：禁止登录、吊销应用直授；**无恢复 active 的 API**（需另行重新授权） |
| 人员详情 | 认领 IdP 账号 | `role:admin` + 校级；仅 `pending_account` 且未绑定 IdP 显示 | 填 IdP 名称；可选「同步写入 CAS」「确认合并」（无证据时需确认合并，否则 409） |
| 人员详情 | 外部身份绑定（列表/绑定/解绑） | `role:admin` + 校级（面板可见） | 仅显示当前人员绑定；绑定 provider 缺省 intellect；解绑需确认 |
| 项目详情 | 关闭项目 | 项目可写（`project:write` 或本人负责的 `project:write:own`）+ active | 不可恢复：成员置离职、直授撤销、通知应用侧 |
| 项目详情 | 转移负责人 | `project:transfer_owner` + active | 新负责人须同组织在职教职工；原负责人 owner-only 直授被撤销 |
| 项目详情 | 加入/移出黑名单 | 项目可写 + active | 黑名单无列表查询接口 → 按人员选择增/删；原因可选 |
| 运行维护·同步任务 | 批量重试全部（人工队列） | `role:admin` + 校级 | 空体=重试全部 manual；结果提示已重试/跳过；`truncated=true` → 再执行一次 |

错误路径：403 无权限按页面既有 Forbidden/提示；409 冲突（claim-idp 需确认合并、重复绑定）在弹窗内提示；
网络/服务错误显示错误文案。

## 4. U21：文档与台账

- 现行路由归属权威：`kb-app docs/kbplatform-cutover-manual-2026-12-11.md`（v2，含 `/api/v1/users` 订正与门面表）。
- `intellect-rag docs/e5-route-equivalence-ledger-2026-12-03.md` 加指针注记（冻结快照，不再反映 Phase 3/4 归属）。
- `agentui docs/frontend-architecture.md`：新增 §5.5 UID 门户路由（三分组 TAB + kbApp 门控 + U20 页面入口），
  §20 文档索引补 Phase 3–4 文档。

## 5. U22：运维观测（部署侧）

- 指标端点：`GET /internal/v1/metrics`（kb-platform；服务令牌=`KB_IDENTITY_SERVICE_TOKEN`，
  `X-Intellect-Service-Token` 或 Bearer；未配置 501/不符 401）。生产带路径前缀：
  `/intellect-kb/internal/v1/metrics`。
- 指标：`kb_platform_http_requests_total{surface,status}`、
  `kb_platform_http_request_duration_seconds`（histogram：`_bucket{surface,le}`/`_sum`/`_count`，
  桶 0.005..10s）、`kb_offboard_queue_items{status}`（抓取时查库）、
  `kb_offboard_queue_scrape_failed`（抓取时队列读取失败=1，此时 queue=0 不可当健康）、
  `kb_reconcile_live|missing|orphans{object}`（最近报告）。
- reconcile 周期留痕：`KB_RECONCILE_REPORT_INTERVAL`（默认 0=关；建议 24h）——后台只读报告 + 日志
  `reconcile: periodic …` + 刷新 gauges；手动 `GET /internal/v1/identity/reconcile` 同样记日志。
- 部署资产：`kb-app deploy/observability/kb-app-ops/{prometheus-rules.yaml,grafana-dashboard.json,README.md}`
  （模板，不入 ArgoCD；抓取/告警/阈值说明见其 README）。
