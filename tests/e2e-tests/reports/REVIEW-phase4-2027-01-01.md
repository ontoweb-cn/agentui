# 代码评审：Phase 4 收口与加固（U18-b / U19 / U20 / U21 / U22 部署侧，质量与安全，2027-01-01）

- 评审对象：
  - **kb-app**：`0a68ccb`（U18-b 双通道 / U19 / U22）+ 合并 `b57ca86`（合入并行 model-gateway C 组 `c62828e`）
  - **uid**：`1b30614`（M2M 应用权限点端点）+ 合并 `2495492`
  - **agentui**：`ef479459`（U18-b 门户/BFF + U20 门户页面 + U21 文档）+ `896d425f`（提交位补录）
  - **rag**：`83651a401`（docs 注记，无代码）
- 评审视角：安全（鉴权/越权/密钥暴露/信任边界/SSRF/审计/日志）、质量（边界/错误处理/一致性/可维护性/测试覆盖/文档准确性）。
- 方法：逐文件 diff 阅读（`internal/admin/dual.go`、`internal/userauth/middleware.go`、`internal/uidperm`、`internal/server/{server,admin_dual_wiring,obs_wiring}.go`、`internal/obs`、`internal/config`、uid `appperm_lookup.go` / `server_app_permissions.go`、`bff/src/routes/admin-users.ts`、门户 U20 页面）；**动态探针 1 个**（临时 Go 测试：ops-read 断言通道 GET `/api/v1/admin/users/:email/keys` 等 → 200，已删除）；复跑定向单测（kb-app `internal/admin|uidperm|obs`、uid `internal/app|api`、BFF `admin-users.test.ts`）。
- 结论：**有条件通过（P0=0；P1=0；P2=2；P3=15）**。无未认证绕过/断言验签缺陷；两个 P2 分别是「ops-read 只读语义过宽，可读密钥类 GET 端点」与「门户 kbApp 入口指向仍由 legacy 登录态守卫的旧控制台（uid-only 用户为死路）」，建议发版启用 U18-b 权限点前处理或明确收敛。

## 1. 安全评审

### 1.1 发现

| 编号 | 级别 | 发现 | 证据 | 修复建议 |
|---|---|---|---|---|
| SEC-P4-01 | **P2** | **`app/kb-app:ops-read` 被实现为「全部 GET/HEAD/OPTIONS 放行」，覆盖到返回明文的敏感 GET 端点**：`GET /api/v1/admin/users/{email}/keys` 返回 `api_token` 明文（`token`/`beta` 字段）；`GET /api/v1/admin/variables` 返回 `system_settings` 全部值（`Value` 未脱敏）；`GET /api/v1/admin/sandbox/config` 返回沙箱 provider 配置原值（`api_key`/`password`/`private_key` 等 secret 字段未见掩码）；`GET /api/v1/admin/users` 返回用户邮箱等 PII。uid 契约对 `ops-read` 的描述是「服务状态/运行配置/日志级别查看」，实现范围超出契约。**动态探针实证**（临时用例，已删）：以 `ops-read` 断言访问挂载在 `business` 组的 `/api/v1/admin/users/:email/keys`、`/api/v1/admin/variables` → 均 200（探针伪造 handler 返回 `{"token":"intellect-PLAINTEXT"}`） | `internal/admin/dual.go:78-94`（`UIDAdminPermission`：`set[PermOpsRead] && isReadMethod`）、`:96-102`（GET/HEAD/OPTIONS 即只读）；`internal/adminuser/handler.go:168-178,548-564`（`keyResponse.Token` 明文）；`internal/adminconfig/variables.go:31-39,47-64`（`variableEntry.Value`）；`internal/adminsandbox/store.go:34-59` + `handler.go:134-147`（config 不脱敏）。`ops-read` 权限来自 uid 应用契约（`intellect-uid/internal/app/preflight_app.go:118-130` 描述=只读查看） | 将 `ops-read` 从「方法级放行」改为**路由白名单**（如 version / log_levels GET / services 状态类 / platform status），或对密钥类端点（`/users/*/keys`、`/variables`、`/sandbox/config`）显式拒绝/对 `ops-read` 掩码（token 只回前缀、settings secret 掩码）。加 `ops-read` 路由矩阵单测（允许/拒绝各一组）。 |
| SEC-P4-02 | P3 | `uidperm` 出站客户端使用默认 `http.Client{Timeout:10s}`（**跟随重定向**），且同一条链路携带 M2M `client_secret`（POST `/api/oauth/token`）与 Bearer 令牌。若 uid 基址被错误配置或上游异常 307/308 跳转，凭据/请求体可被带到非预期目标（Go 对跨域重定向会剥离 Authorization，但 307 保留请求体） | `internal/uidperm/client.go:90`（`&http.Client{Timeout: 10 * time.Second}`，无 `CheckRedirect`）、`:181-236`（form 内 `client_secret`） | 按仓库既有做法（Langfuse 守卫客户端）显式 `CheckRedirect` 拒绝跳转（或仅允许同 host 跳转）；补一条重定向拒绝单测。 |
| SEC-P4-03 | P3 | 权限缓存：成功结果缓存 30s（uid 侧撤销/停用 `platform-admin` 后，kb-app 最多仍放行 30s——auth_version 强制下线可覆盖停用/改密场景，但纯权限回收不 bump av 时有时延窗口）；**失败/无权限结果不缓存**，任意持有效断言但无权限的用户每次管理面请求都会触发一次 uid M2M 查询+token 刷新链（放大面） | `internal/uidperm/client.go:32`（`DefaultTTL = 30 * time.Second`）、`:122-153`（仅成功 `storeCache`）、`:155-179`（cache 无负项） | 可接受 30s 窗口但建议在手册注明「权限回收生效 ≤30s」；对「成功解析但无权限」结果做短 TTL 负缓存（如 5-10s）或上限；确认 uid 侧 `/api/sync/app-permissions` 有 M2M 频控（当前 `syncLimiter` 只在 `server_sync.go` 的对象列表使用）。 |
| SEC-P4-04 | P3 | **断言重放窗口（继承现状）**：kb-app 断言验签不校验 `jti` 一次性（`userauth.verifyUIDAssertion` 无 replay 检查，uid 自身 verifier 有 `ReplayCache`）。管理面断言 TTL 默认 30s（上限 60s），被截获的断言在 TTL 内可重放。属既有用户面同款性质，本批管理面继承 | `internal/userauth/middleware.go:410-459`（verifyUIDAssertion）；`internal/userauth/middleware.go:254-259`（`AuthenticateUIDAssertion` 复用） | 记为现状注记；如需收紧可在 kb-app 加 `jti` 短时 LRU（与 uid 同构），或缩短管理面断言 TTL；本批不阻断。 |
| SEC-P4-05 | P3 | uid 通道合成的 `adminauth.Credential` 固定 `IsSuperuser: true`（类型语义混用）：目前 `CurrentUser` 仅被 logout（legacy 组不可达）、审计 actor、self-superuser guard 使用，无直接提权；但任何未来代码以 `CurrentUser().IsSuperuser` 作为「超管能力」判断会误判 uid 通道（其真实能力由权限点决定） | `internal/admin/dual.go:156-172`（`:168 IsSuperuser: true`）；`internal/admin/handler.go:166`、`internal/adminuser/handler.go:459`、`internal/server/server.go:282` | 合成凭证改用显式 `AuthChannel` 区分（如新增 `Synthetic bool`/不置 `IsSuperuser`），或提供 `admin.IsUIDChannel(c)` 辅助并在文档声明「IsSuperuser 不代表 uid 通道权限」。 |
| SEC-P4-06 | P3 | `/admin/v1` 审计 tee 移到认证之后（actor 统一所需）后，**未认证**对 `/admin/v1` 的写请求不再产生 `admin audit: unauthenticated write request` 日志（此前 audit tee 在前会记 stdout，JSONL 不变）。安全观测面略有收窄（与 business 组既有姿态一致） | `internal/server/server.go:365-380`（identityGroup：auth → audit → gate）；`internal/adminaudit/audit.go`（`logUnauthenticated` 路径） | 可接受（与 business 组统一）；如重视探测可见性，可在认证失败分支补一条轻量 `log.Printf` 计数。 |
| SEC-P4-07 | P3 | `ops-read` 把 `OPTIONS` 也视为只读方法（`isReadMethod` 含 OPTIONS）。当前无 CORS preflight 语义依赖，风险极低 | `internal/admin/dual.go:96-102` | 可去掉 OPTIONS（只保留 GET/HEAD）以贴合「只读」语义。 |

### 1.2 已验证的安全属性（无需改动）

| 项 | 结论 | 依据 |
|---|---|---|
| 断言验签复用 | `AuthenticateUIDAssertion` 与 `RequireUser` 共用同一实现（EdDSA 签名、kid 选键、iss/aud、exp、sub→本地 id 映射、av 新鲜度），失败即拒、不降级到头/token 通道；非断言请求不受影响 | `internal/userauth/middleware.go:253-300`（helper + `authenticate` 改造）；`internal/admin/dual_test.go:177-256`（过期断言 401、不降级） |
| 权限解析 fail-closed | `Permissions == nil`（uid M2M 未配/连接失败）、uid 查无此人（404）、查询错误 → 一律视为无权限（legacy 面 400+100 / v2 面 403）；不缓存错误为「有权限」 | `internal/admin/dual.go:147-154,177-192`；`dual_test.go`（`fakePerms{err}` 拒绝） |
| 跨应用查询禁止 | uid `GET /api/sync/app-permissions` 的 `app_code` 必须等于 M2M token 的 `aud`，否则 403 `app_mismatch`；权限来源复用 `loadPrincipal` 平台档判定（撤销/停用目录行即时剔除；项目档/团队档点不计入） | `intellect-uid/internal/api/server_app_permissions.go:19-27`；`internal/app/appperm_lookup.go:28-82`；`server_app_permissions_test.go`、`appperm_lookup_test.go` |
| `ops-read` 写拦截 | 非只读方法（POST/PUT/PATCH/DELETE）对 `ops-read` 一律拒绝（legacy 面 400/100、v2 面 403）；`platform-admin` 才可写 | `internal/admin/dual_test.go:196-251`；`TestUIDAdminPermissionForms` |
| 开关零值安全 | `KB_LEGACY_ADMIN_SESSION` / `KB_BREAK_GLASS_ADMIN` 缺省启用；置 false 时 legacy 会话通道 401、`POST /api/v1/admin/login` 401、`EnsureDefaultAdmin` 跳过 | `internal/config/config.go`（`LegacyAdminSessionDisabled`/`BreakGlassAdminDisabled`）；`internal/server/server.go:265-273,340-346`；`admin_dual_wiring.go:27-40`；`TestLoadAdminDualAndBreakGlassSwitches` |
| BFF 断言注入边界 | 客户端 `X-UID-Assertion` 不在 BFF 白名单透传内，仅由 BFF 服务端 `resolveUidAssertion` 生成（取不到则不带头、回落 legacy 通道）；IdP 会话 cookie `SameSite=Lax` + `HttpOnly`，跨站写请求不携带 cookie（CSRF 面受 SameSite 保护；CORS allowlist 为显式配置） | `bff/src/routes/admin-users.ts:499-544`；`bff/src/routes/admin-users.test.ts`（+2）；`bff/src/routes/auth.ts:1524-1530`（cookie 属性）；`bff/src/index.ts:132-137`（CORS） |
| 审计 actor 统一 | 两种通道均以 `admin.CurrentUser(c).Email` 记 actor：legacy=email，uid=`identity_user.email`（缺失回退本地 id）；`/admin/v1` 审计顺序已修正 | `internal/server/server.go:280-286,365-380`；`internal/admin/dual.go:156-172` |
| 观测指标安全 | `/internal/v1/metrics` 服务令牌门（未配 501 / 不符 401，`svctoken.Equal` 常量时间）；只暴露 surface×status 计数与时长、队列状态计数、对账三类计数，不含租户 id/路径/请求体；`Surface()` 封闭词表 | `internal/obs/metrics.go:52-63,107-129`；`internal/svctoken/svctoken.go:74-100`；`internal/obs/metrics_test.go:62-108` |
| U20 输入与转义 | 门户新操作无 `dangerouslySetInnerHTML`（React 自动转义）；关键字段前端必填校验（claim-idp name、external_id、person_id）；状态仅 left/suspended；权限门控与 uid 后端权限点一致（UI 仅可见性，后端裁决） | `src/pages/portal/{person-detail,project-detail,jobs}.tsx`；u20 测试 6 例 |
| 门户权限点判定 | `kbAppAdminAccess` 仅接受 `*` / `app/kb-app:platform-admin` / `app/kb-app:ops-read`（兼容裸码），其它管理权限不误放 | `src/pages/portal/kb-app-access.ts`；`kb-app-access.test.ts`（5 例） |
| uid 权限端点信息面 | 只返回调用应用平台档 `perm_code` 列表（无角色名/无其它应用/无 PII）；未知主体 404、缺参 400、无令牌 401、跨应用 403 | `intellect-uid/internal/api/server_app_permissions_test.go` |

## 2. 质量与可靠性评审

| 编号 | 级别 | 发现 | 证据 | 建议 |
|---|---|---|---|---|
| QA-P4-01 | **P2** | **门户 kbApp TAB 对 uid-only 用户是死路**：`kb-app-ops.tsx` 只列出指向 `/admin/*` 的链接，而旧控制台 `AdminAuthorizedLayout` 以 localStorage 的 legacy admin token（`authorizationUtil.getAuthorization()` + userInfo）判定登录，未登录直接 `<Navigate to={Routes.Admin} />` 登录页；uid 权限点用户（只有 `bff_idp_session`，无 legacy admin token）点链接会被弹回登录页，且 `KB_LEGACY_ADMIN_SESSION=false` 时登录本身 401 → 门户入口实际不可用。另 `OPS_ENTRIES` 恒含 `monitoring`，但该路由仅在 `IS_ENTERPRISE` 下注册（非企业构建点开=无匹配路由） | `src/pages/portal/kb-app-ops.tsx:21-30,66`；`src/pages/admin/layouts/authorized-layout.tsx:9-12`；`src/routes.tsx`（`AdminMonitoring` 仅 IS_ENTERPRISE）；`bff/src/routes/admin-users.ts:530-544`（BFF 管理代理已支持断言通道，但被前端 localStorage 门挡住） | 二选一：(a) `AdminAuthorizedLayout` 对持有 kb-app 权限点的门户会话放行（读 `Me` 或让 BFF 探针确认）并让旧控制台请求走 BFF 断言通道；(b) portal 页面直接内嵌/迁入运维面板。至少按 `IS_ENTERPRISE` 过滤 `monitoring` 条目并修正页面文案。 |
| QA-P4-02 | P3 | 项目详情「转移负责人」弹窗的人员下拉数据加载条件不含 `canTransferOwner`：`persons` 仅在 `canWrite \|\| ownProject` 时加载，仅持 `project:transfer_owner` 而无 `project:write` 的用户能看到按钮但下拉为空（无法选新负责人） | `src/pages/portal/project-detail.tsx:83-86`（`canTransferOwner`）、`:162`（persons 加载条件）、`:541`（按钮显示） | 把 `canTransferOwner` 纳入人员列表加载条件（`if (canWrite \|\| ownProject \|\| canTransferOwner)`），并在该条件下也允许 `canReadPersons` 才拉取（保持 403 降级）。 |
| QA-P4-03 | P3 | **测试/报告准确性**：`legacyAdminLoginGate`（`admin_dual_wiring.go:27-40`）无直接单测；`TC-PHASE4` TC-P4-17 标注 `POST /api/v1/admin/login → 401` 已 PASS，实际只有 config 开关测试执行。REPORT §1 称 `internal/admin` 5 例，`dual_test.go` 实为 4 个 Test 函数 | `internal/server/admin_dual_wiring.go:27-40`；`tests/e2e-tests/cases/kbapp-phase4/TC-PHASE4.md` TC-P4-17；`tests/e2e-tests/reports/REPORT-phase4-2027-01-01.md` §1 | 补 `legacyAdminLoginGate` 单测（enabled 放行 / disabled POST login → 401、其它方法放行）；修 TC/REPORT 数字与「PASS」口径（改为「config 测 + 代码路径」或补测后保持 PASS）。 |
| QA-P4-04 | P3 | `authenticateAdminSession`（dual.go）与 `RequireAdminSession`（middleware.go）逻辑重复（cookie/Bearer、挂载条件、错误码两份实现），后续一处改动易漂移 | `internal/admin/dual.go:243-268`；`internal/admin/middleware.go:22-60` | 让 `RequireAdminSession` 复用 `authenticateAdminSession`（与 `RequireLegacyAdminSession` 已复用 `authenticateLegacyAdmin` 同款）。 |
| QA-P4-05 | P3 | `/internal/v1/metrics` 抓取时若队列读取失败（`queue(ctx)` 返回 err），`obs.Handler` 静默忽略并以 0 值渲染 `kb_offboard_queue_items`——告警表达式看到「队列 0」不会触发，可能把「DB 故障读不到」误报为「健康」且无日志 | `internal/obs/metrics.go:118-125`（`if got, err := queue(ctx); err == nil` 无 else/日志） | 失败时 `log.Printf` 并考虑输出 `kb_offboard_queue_items{status="error"}` 类标记或 503（保留已收集的 HTTP 指标亦可）；补一条失败用例。 |
| QA-P4-06 | P3 | `uidperm` 固定把断言 `sub` 以 `principal_uuid=` 查询 uid；uid 该参数只走 `FindPersonByPrincipalUUID`。BFF exchange 路径的断言 sub=principal_uuid（匹配），但 signer 网关直签路径的 sub 可能是 `unified_id`/用户名——这类断言会被 uid 404 → kb-app 拒绝（fail-closed，功能不可用而非提权） | `internal/uidperm/client.go:238-243`（`?principal_uuid=`）；uid `server_app_permissions.go:29-31`、`appperm_lookup.go:43-51`（`unified_id` 有 fallback，`principal_uuid` 没有） | kb-app 改传通用 `subject` 参数，uid 端点按 `PersonAuthState` 同口径（先 `FindPersonByUnifiedID` 再 `FindPersonByPrincipalUUID`）解析；补一条 unified_id 主体用例。 |
| QA-P4-07 | P3 | 指标命名/类型：`kb_platform_http_request_duration_seconds_sum` / `_count` 声明 `# TYPE ... counter`，但无 histogram/summary 家族基名，且只有 sum/count（均值，无分位）；非常规 Prometheus 家族约定，`promtool check metrics`/linter 可能告警 | `internal/obs/metrics.go:138-141,159-162`；`deploy/observability/kb-app-ops/` 面板按均值计算 | 接受现状则在 README 注明；或改为 `kb_platform_http_request_duration_seconds{surface}` 直方图族（另立批）。 |
| QA-P4-08 | P3 | 可维护性：`person-detail.tsx` 增至 1780 行、`project-detail.tsx` 1054 行（单文件多弹窗/多区块叠加）；U20 的项目关闭/转移/黑名单与 outbox 批量重试无组件级 jest（仅 type-check + 服务路径检视） | `src/pages/portal/person-detail.tsx`（1780 行）、`project-detail.tsx`（1054 行）；REPORT R6-P4-08 已登记 | 后续拆分（如 `project-detail-actions.tsx` / `person-detail-external-identity.tsx`）并补 U20 关键交互测试。 |
| QA-P4-09 | P3 | 「批量重试全部」无确认弹窗（`retryAllManual` 直接 `POST /api/outbox/retry` 空体=全部 manual），与仓库其它破坏性操作一律 `confirmDialog` 的惯例不一致；大批积压时一次全量重试冲击下游 | `src/pages/portal/jobs.tsx`（`retryAllManual`）；`src/components/ui/confirm-dialog` 既有惯例 | 提交前加 `confirmDialog`（含影响提示）；结果含 `truncated` 已提示。 |
| QA-P4-10 | P3 | 小重复：`isLoopbackHost` 在 `internal/uidperm` 与 `internal/identity` 各有一份实现 | `internal/uidperm/client.go:103-110`；`internal/identity/uid_source.go:112-125` | 可提取到公共小包或接受重复（极小函数）。 |

## 3. 测试与门禁（评审时复跑/核对）

| 门禁 | 结果 |
|---|---|
| kb-app `scripts/go-gate.sh`（合并后 `b57ca86`） | 交付时 **rc=0 全绿**（build/vet/test、契约对拍、分层与结构、存量 os_getenv 117/79 未增长、golangci-lint 0 issues、race 9 包）；评审只读未改动代码 |
| 评审期定向复跑 | `go test ./internal/admin ./internal/uidperm ./internal/obs` → ok；uid `go test ./internal/app ./internal/api`（2 个新测）→ ok；`npx vitest run bff/src/routes/admin-users.test.ts` → 49 passed |
| 动态探针（临时，已删除） | `ops-read` 断言：`GET /api/v1/admin/users/:email/keys`、`/api/v1/admin/variables`、`/api/v1/admin/version` → 全部 200（SEC-P4-01 实证） |
| agentui | 交付时 `npm run type-check` rc=0、BFF vitest 115 files/1863 passed、portal jest 18 suites/243 passed（本次评审未重复全量） |
| 一致性核对 | 四仓工作区干净、HEAD=origin/main（kb-app `b57ca86` / uid `2495492` / agentui `896d425f` / rag `83651a401`） |

## 4. 结论与整改建议

- **P0 = 0**（无未认证绕过、无验签缺失、无越权数据面直通）。
- **P1 = 0**。
- **P2 × 2**：
  1. **SEC-P4-01**：`ops-read` 方法级只读放行过宽，可读 `api_token` 明文（`/users/{email}/keys`）、`system_settings` 值（`/variables`）、沙箱凭据（`/sandbox/config`）——与契约「服务状态/运行配置/日志级别查看」不符；探针实证 200。
  2. **QA-P4-01**：门户 kbApp TAB 链接到仍由 legacy 登录态守卫的 `/admin/*` 控制台，uid-only 用户无法使用（且非企业构建含无效 `monitoring` 链接）。
- **P3 × 15**：SEC-P4-02..07（uidperm 重定向、缓存 TTL/负缓存、断言重放窗口、合成 `IsSuperuser`、`/admin/v1` 未认证审计日志、OPTIONS）；QA-P4-02..10（转移负责人下拉空、登录门无测试/TC 口径、重复认证实现、metrics 吞错、`principal_uuid` 参数假设、指标命名、文件规模/测试缺口、批量重试无确认、小重复）。
- 建议（按优先级）：
  1. **发版启用 `ops-read` 前**：按 SEC-P4-01 收紧 `ops-read` 路由白名单（或对密钥类 GET 掩码/拒绝）并补路由矩阵测试；决定 QA-P4-01 的落地路径（让旧控制台接受 uid 权限点会话，或 portal 页内嵌运维面板），至少修正 `monitoring` 企业门控与入口文案。
  2. **发版前可顺手修**：`legacyAdminLoginGate` 单测 + TC/REPORT 口径（QA-P4-03）；`canTransferOwner` 人员加载条件（QA-P4-02）；`uidperm` 禁重定向（SEC-P4-02）；`obs` 队列错误日志（QA-P4-05）；`uidperm` subject 参数兼容 unified_id（QA-P4-06）。
  3. **文档/注记**：权限回收 30s 生效窗口（SEC-P4-03）、断言重放窗口（SEC-P4-04）、指标命名约定（QA-P4-07）；U18-b 生产前置再确认：uid 应用注册行 `intellect-kb-app` 的 `app_code` 必须为 `kb-app`（使 M2M token aud=kb-app 与 `app/kb-app:*` 前缀一致）且 `UID_M2M_ENABLED=true`；BFF `BFF_UID_ASSERTION_AUD_RAG`（现 `kb-app`）必须与 kb-app `KB_UID_ASSERT_AUD` 同值。
  4. **后续批**：U20 项目/批重试补组件测试与拆分（QA-P4-08/09）；断言 jti 防重放（SEC-P4-04）可选增强。

> 评审边界说明：并行 model-gateway C 组（`c62828e`）为另一会话交付，本评审只覆盖 Phase 4 三仓提交（`0a68ccb`/`1b30614`/`ef479459`）与合并后的集成状态；未做生产写操作。

## 5. 整改记录（2027-01-01，按本评审意见修复）

用户令「根据评审意见修复代码，完善方案」。**P2×2 全部修复；P3×15 中 11 项代码修复、2 项文档/注记接受、2 项按接受注记**。整改提交：kb-app（本次整改提交，见报告尾部提交位）、uid（本次整改提交）、agentui（本次整改提交）。

### 5.1 P2 项

| 编号 | 处置 | 代码位置 | 验证证据 |
|---|---|---|---|
| SEC-P4-01 | `ops-read` 改为**封闭只读路由白名单**：仅 `GET/HEAD /api/v1/admin/version`、`/log_levels`、`/configs`、`/services`、`/services/{id}`；其余一律拒绝（`users`、`users/{email}/keys`、`variables`、`environments`、`sandbox/*`、`kb/executions`、`files/shares`、`/admin/v1/*` 等）；路径先 `path.Clean` 防穿越；OPTIONS 不再视为只读；`platform-admin`/`*` 仍全量 | `internal/admin/dual.go`（`opsReadAllowlist`、`uidOpsReadAllowed`、`UIDAdminPermission(perms, method, path)`、`isReadMethod` 去掉 OPTIONS） | `internal/admin/dual_test.go`：`TestUIDAdminPermissionForms` 路由矩阵（允许 6 条 / 拒绝 13 条）；`TestDualUIDAssertionChannel`（ops-read 仅允许路径 GET 200、写与未列路径拒绝） |
| QA-P4-01 | ① `AdminAuthorizedLayout` 双会话门：legacy 超管会话 **或** UID 门户会话持 `app/kb-app:platform-admin`/`ops-read` 权限点（探针 `GET /api/bff/uid/api/me`，经 `kbAppAdminAccess` 判定）→ 放行控制台；控制台 API 由 BFF 管理代理附带 `X-UID-Assertion` 走 kb-app 双通道。② 门户 `kbApp` 入口按 `IS_ENTERPRISE` 过滤 `monitoring` 条目 | `src/pages/admin/layouts/authorized-layout.tsx`（改为从 `@/constants/routes` 引 Routes，避免测试加载路由树）；`src/pages/portal/kb-app-ops.tsx`（`visibleEntries`） | 新增 `src/pages/admin/layouts/__tests__/authorized-layout.test.tsx` 3 例（ops-read 放行 / 无权限回登录 / 401 回登录）；portal 既有套件回归 |

### 5.2 P3 项

| 编号 | 处置 | 代码位置 | 验证证据 |
|---|---|---|---|
| SEC-P4-02 | `uidperm` 默认 HTTP 客户端 `CheckRedirect` 返回 `http.ErrUseLastResponse`——3xx 视为错误、不跟随（避免 M2M secret/Bearer 被带往他处） | `internal/uidperm/client.go`（New 内 CheckRedirect） | `client_test.go` `TestAppPermissionsRejectsRedirects`（重定向目标 0 次命中） |
| SEC-P4-03 | ① 失败/无权限查询短负缓存（`deniedTTL=5s`，缓存拒绝=空权限，fail-closed）；② uid `GET /api/sync/app-permissions` 接入 `syncLimiter`（10rps/burst20/并发5，429+Retry-After）；③ 30s 权限回收窗口与断言重放窗口写入手册 | `internal/uidperm/client.go`（`deniedTTL`/`storeDenied`）；`intellect-uid/internal/api/server_app_permissions.go`（syncLimiter）；`docs/kbapp-phase4-manual.md` §1.1 注记 | `client_test.go` 负缓存断言（同 subject 5s 内不再打 uid，过期后重查）；uid api 测试全绿（限流路径不破坏既有用例） |
| SEC-P4-04 | **接受注记**：断言不校验 jti 一次性（继承用户面既有姿态，TTL≤60s）；窗口写入手册 §1.1 注记，后续可加 LRU 增强 | 无代码改动 | `docs/kbapp-phase4-manual.md` |
| SEC-P4-05 | 合成凭证 `IsSuperuser: false`、`AuthProvider: "uid-assertion"`；权限权威只由权限点决定；`AuthChannel(c)` 标识通道 | `internal/admin/dual.go`（`uidActorCredential`） | `dual_test.go` 断言 `"superuser":false` |
| SEC-P4-06 | **接受**：`/admin/v1` 认证前不再记审计 stdout 行，与 business 组既有姿态一致（未认证写仍不能落 JSONL 审计） | 无代码改动 | 报告注记 |
| SEC-P4-07 | `isReadMethod` 仅 GET/HEAD（去掉 OPTIONS）；`HEAD` 仅镜像 GET 白名单规则 | `internal/admin/dual.go` | 矩阵拒绝 `OPTIONS /api/v1/admin/version`，允许 `HEAD /api/v1/admin/version` |
| QA-P4-02 | 项目详情人员列表加载条件加入 `canTransferOwner`（`load` 依赖数组同步） | `src/pages/portal/project-detail.tsx` | `project-detail-u20.test.tsx` 新增「仅 project:transfer_owner（无 project:write）也加载人员下拉」用例 |
| QA-P4-03 | 新增 `legacyAdminLoginGate` 单测（enabled 放行 / disabled POST login 401 / 非登录路由不受阻）；修正 TC/REPORT 数字与口径（dual 实为 4 个 Test 函数） | `internal/server/admin_dual_wiring_test.go`；`tests/e2e-tests/cases/kbapp-phase4/TC-PHASE4.md`；`tests/e2e-tests/reports/REPORT-phase4-2027-01-01.md` 追加 §7 更正 | `go test ./internal/server -run TestLegacyAdminLoginGate` ok |
| QA-P4-04 | `RequireAdminSession` 复用 `authenticateAdminSession`（会话规则单点） | `internal/admin/middleware.go` | 既有 `TestRequireAdminSession` 等全绿 |
| QA-P4-05 | 队列抓取失败：`log.Printf("obs: offboard queue scrape failed: ...")` + 指标 `kb_offboard_queue_scrape_failed`（0/1）；PrometheusRule 增 `KbOffboardQueueScrapeFailed` 告警；README/手册说明 | `internal/obs/metrics.go`（Handler/Render 签名 + flag）；`deploy/observability/kb-app-ops/{prometheus-rules.yaml,README.md}`；`docs/kbapp-phase4-manual.md` §5 | `obs` 新测 `TestHandlerQueueErrorFlagged` + `TestMetricsRender`（0/1） |
| QA-P4-06 | uid 端点新增通用 `subject` 参数（先 unified_id 再 principal_uuid 回退，同 `PersonAuthState`）；kb-app `uidperm` 改发 `?subject=`；`unified_id`/`principal_uuid` 显式参数保留 | `intellect-uid/internal/api/server_app_permissions.go`；`internal/uidperm/client.go`（fetch URL） | uid `TestSyncAppPermissions` 增 `subject=principal_uuid`、`subject=unified_id` 两断言；kb-app `uidperm` 测试改 `subject=` |
| QA-P4-07 | **接受注记**：`_sum/_count` 为均值口径（非 histogram 族），README 注明需分位另立直方图改造 | `deploy/observability/kb-app-ops/README.md` | 文档 |
| QA-P4-08 | ① 补 U20 组件测试：`project-detail-u20.test.tsx`（关闭/转移负责人/黑名单/仅转移权限下拉）、`jobs-batch-retry.test.tsx`（批量重试确认与调用）、`authorized-layout.test.tsx`；② 文件拆分（person-detail 1780 行等）留后续批（登记） | 3 个新测试文件 | 8 例全 PASS；`type-check` rc=0 |
| QA-P4-09 | 「批量重试全部」加 `confirmDialog` 确认（取消不调用），结果提示不变 | `src/pages/portal/jobs.tsx`；locales `batchRetryConfirm` zh/en | `jobs-batch-retry.test.tsx`（先取消不调用、确认后 `retryOutboxBatch({})` 并显示结果） |
| QA-P4-10 | **接受注记**：`isLoopbackHost` 在 `uidperm` 与 `identity` 各一份（极小纯函数，避免新增跨域依赖） | 无代码改动 | 报告注记 |

### 5.3 整改复跑门禁

| 门禁 | 结果 |
|---|---|
| kb-app 定向单测 | `internal/admin` / `internal/uidperm` / `internal/obs` / `internal/server` / `internal/config` / `internal/userauth` / `internal/identity` 全 ok |
| kb-app `scripts/go-gate.sh` | 见报告尾部（整改复跑 rc=0） |
| uid `go test ./internal/app ./internal/api` | 全绿 |
| agentui `npm run type-check` | rc=0 |
| agentui jest（portal + admin layout + locales） | 见报告尾部（新增 3 套件 8 例 + 既有全绿） |
| BFF vitest | 全绿（未改 BFF，回归复跑） |
| 文档同步 | `docs/kbapp-phase4-manual.md`（ops-read 白名单/缓存/重放/控制台双会话/新指标）、`deploy/observability/kb-app-ops/README.md`、TC-PHASE4/REPORT 更正、方案/细化方案 §14/v2.1、记忆 |

### 5.4 整改提交位

- kb-app：`955c5eb`（整改）+ 合并 `2c310c3`（合入并行 model-gateway 评审修复 `a866065`；合并后 go-gate 复跑 rc=0）→ main=simon
- uid：`93bdaa8` → main
- agentui：`572d9cdd` → main=simon
- rag：无代码改动（沿用 `83651a401`）

## 6. 第二轮整改（2027-01-01，按评审意见修复剩余「接受注记」与遗留项）

用户再次令「根据评审意见修复代码，完善文档」。§5 中标记为「接受注记」的 4 项与「文件拆分留后续」项在本轮全部修复：

| 编号 | 原状态 | 本轮处置 | 代码位置 | 验证证据 |
|---|---|---|---|---|
| SEC-P4-04 | 接受注记（断言 jti 可重放 ≤60s） | 管理面通道启用 **jti 一次性校验**：`userauth.AssertionReplayCache` 接口 + `MemoryReplayCache`（有界 8192、TTL 90s、空 jti 视为重放）；`verifyUIDAssertion` 投影 JTI/Exp；`AuthenticateUIDAssertion` 在验签后查缓存（重放→401，不降级）；`admin_dual_wiring` 为管理面 `UIDAuth` 装配缓存（用户面路由保持原行为，`Options.AssertionReplayCache` 为 nil 不启用） | `internal/userauth/replay.go`；`internal/userauth/middleware.go`（`verifiedAssertion`、`AuthenticateUIDAssertion`）；`internal/server/admin_dual_wiring.go`（`AssertionReplayCache`） | `userauth` `TestAuthenticateUIDAssertionReplayCache`（首用 200 / 重放 401 / 新 jti 200 / 缺 jti 401 / 无缓存不拒）、`TestMemoryReplayCacheExpiryAndBounds`；`admin` `TestDualUIDAssertionReplayRejected`（legacy 与 v2 双信封各重放一次→401） |
| SEC-P4-06 | 接受（`/admin/v1` 未认证写不再记日志） | 管理面双通道中间件在未认证/权限不足/未配置任一拒绝分支补 `logAdminAuthFailure`（仅写方法记 stdout：`admin auth: <reason> request_id=... method=... path=...`，不进 JSONL；读请求不记） | `internal/admin/dual.go`（`logAdminAuthFailure`、两个 Dual 中间件各拒绝分支） | 代码检视 + 既有 `admin`/`server` 测试全绿（日志仅 stdout，不影响响应） |
| QA-P4-07 | 接受（`_sum/_count` 非标准 histogram 族） | 升级为**标准 histogram**：`kb_platform_http_request_duration_seconds`（`_bucket{surface,le}` 固定桶 0.005/0.01/0.025/0.05/0.1/0.25/0.5/1/2.5/5/10/+Inf + `_sum` + `_count`，`# TYPE histogram`）；Grafana 延迟面板改 p95（`histogram_quantile(0.95,...)`）+ 均值两条线；PrometheusRule 延迟告警改 p95 > 2s；README/manual 同步 | `internal/obs/metrics.go`（`durationBuckets`/`surfaceHist`/Render）；`deploy/observability/kb-app-ops/{grafana-dashboard.json,prometheus-rules.yaml,README.md}` | `internal/obs` `TestMetricsRender`（桶累计值 0.005→1/0.025→2/0.05→3/+Inf→3 与 `# TYPE ... histogram`）；JSON 校验通过 |
| QA-P4-10 | 接受（`isLoopbackHost` 重复） | 提取共享叶子包 `internal/netutil.IsLoopbackHost`（localhost/127.0.0.0/8/::1）；`identity.uid_source` 与 `uidperm` 共用，删除两份本地实现 | `internal/netutil/loopback.go`(+test)；`internal/identity/uid_source.go`；`internal/uidperm/client.go` | `internal/netutil` `TestIsLoopbackHost`；identity/uidperm 套件全绿 |
| QA-P4-08（拆分部分） | 留后续批 | 拆出人员详情 U20 区块与角色弹窗、项目详情 U20 弹窗：`person-detail.tsx` 1780→**1494** 行（`person-detail-u20.tsx` 325 行 + `person-detail-roles-dialog.tsx` 161 行）；`project-detail.tsx` 1054→**895** 行（`project-detail-modals.tsx` 267 行）；行为不变 | `src/pages/portal/person-detail.tsx`、`person-detail-u20.tsx`、`person-detail-roles-dialog.tsx`、`project-detail.tsx`、`project-detail-modals.tsx` | 受影响 jest 4 套件 17 例全绿；`tsc --noEmit` rc=0 |

### 6.1 第二轮复跑门禁

| 门禁 | 结果 |
|---|---|
| kb-app 定向单测 | `internal/admin`、`internal/userauth`、`internal/uidperm`、`internal/obs`、`internal/identity`、`internal/netutil`、`internal/server`、`internal/config` 全 ok |
| kb-app `scripts/go-gate.sh` | rc=0（见提交位） |
| agentui `tsc --noEmit` / 受影响 jest（person-detail-u20、project-detail-u20、jobs-batch-retry、person-detail-reset） | rc=0 / 4 suites 17 passed |
| 文档 | 本报告 §6、manual（jti 重放/日志/直方图）、observability README/rules/dashboard、TC-PHASE4 二次整改补充、细化方案 §15、方案 v2.2、REPORT §8 |

### 6.2 第二轮提交位

- kb-app：`d69d936` → main=simon（第二轮整改）；go-gate rc=0 复跑
- agentui：`8318551e`（第二轮：拆分 + 文档）+ 后续提交位补录 → main=simon
- uid / rag：本轮无代码改动（沿用 `93bdaa8` / `83651a401`）
