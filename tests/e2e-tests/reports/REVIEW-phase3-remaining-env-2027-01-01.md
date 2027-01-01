# 代码评审：Phase 3 其余工作包 + 两轮环境变量收口（质量与安全，2027-01-01）

- 评审对象（复用上次评审边界，不重复覆盖并行 model-gateway 批：该批已有 `REPORT-model-gateway-followup-2027-01-02.md` 与独立评审）：
  - **kb-app**：`c171163`（Phase 3 其余 12 WP：`internal/adminsystem`、`internal/chatchannel`、`internal/connectors`、`internal/langfuse`、`internal/modelcenter`、`internal/offboard/status.go`、helm `env.yaml`）、`908d84d`（一轮收口：`KB_RAG_API_BASE` 退役 + `kbManagementPathRegex`）、`eb14a8b`（二轮收口：`KB_INTERNAL_BASE`/`KB_RAG_SHELL_URL` 退役 + `/kb/internal/rag/` 回环腿），及合并提交 `1497c28`/`a4925a7`/`64fb884`。
  - **agentui**：`a9032e9a`（P3-d3 删码 + 文档）、`adb56d83`（`RAG_GO_RULES` 退役：BFF / Vite / nginx / Docker / k8s）、`af3f4a17`（文档）。
  - **rag-go**：`87fe2555d`（P3-d2 插件工具退役补齐）。
- 评审视角：安全（鉴权/越权/注入/信息泄露/信任边界/SSRF/审计/可靠性）、质量（边界/错误处理/一致性/可维护性/测试覆盖）。
- 方法：逐文件 diff 阅读；**动态探针 1 个**（临时 Go 测试：plain 身份 PUT `/api/v1/system/storage/config` 可写 `local.service_config.yaml`，已删）；复跑门禁（kb-app `scripts/go-gate.sh`、agentui `bff` vitest 全量、helm 断言 4 套、agentui nginx `nginx -t`）。未做生产写操作。
- 结论：**有条件通过（P0=0；P1=0；P2=5；P3=8）**。无阻断级缺陷；P2 集中在「管理面权限门控（继承 rag-go parity）」「门面管理面 location 未挂 `_legacy_auth`」「出站 rag 回环腿缺自检回落」「nginx 分流无入库回归测试」，建议发版前择机修齐或明确登记。
- 整改后状态（同日，用户令「根据评审意见修复代码，完善文档」）：**13 项全部处置完成并复跑门禁全绿**，逐条见 §5；整改提交 kb-app `9b02d24`、agentui `3d8b2dc4`。

## 1. 安全评审

### 1.1 发现

| 编号 | 级别 | 发现 | 证据 | 修复建议 |
|---|---|---|---|---|
| SEC-P3R-01 | **P2** | **系统运行配置面（P3-a4）无 admin/owner 门控：任意已登录成员可读部署拓扑、并可改写对象存储配置**。6 条路由仅挂 `userauth.RequireUser`；BFF `/proxy/v1/system/*` 无角色门（`MODEL_MANAGEMENT_PATH_RE` 只覆盖 providers/models）。`PUT /api/v1/system/storage/config` 会把 `body.s3` 合并进 `local.service_conf.yaml` 的 `minio` 块（`host`/`bucket`/`region`/凭据）→ 可写部署中任意成员可把对象存储端点指向外部、重启后引发凭据外发/服务 DoS；`GET` 暴露 storage endpoint/bucket/region；`GET /system/status` 暴露依赖探测错误详情（可能带内部主机名）。**继承 rag-go 旧口径（`withIdentity` only，非本批回归）**；探针实证：plain 用户头（无 `X-Intellect-Role`）PUT 返回 200 且 `local.service_conf.yaml` 被写入 `attacker.example`。 | `internal/adminsystem/handler.go:96-101`（6 路由仅 `auth`）、`:123-163`（PUT 逻辑）；`bff/src/routes/proxy.ts:113,218-234`（仅 providers/models 有角色门）；生产 k8s 下 `local.service_conf.yaml` 为 Secret subPath 只读挂载（写失败 500，缓解写面；`helm/templates/intellect.yaml:95-98`） | 写路由（PUT storage/config）与 status 至少要求租户 `admin`/`owner`（可复用 `modelcenter` 的 owner 判定或 BFF 角色头），或改要求 admin session；读 `/system/storage/config` 至少隐藏 endpoint/region 或同样加门 |
| SEC-P3R-02 | **P2** | **租户级集成/配置写面无角色门控（继承 rag-go parity）**：`langfuse` 凭据（成员可覆盖/删除租户 Langfuse 凭据 → 若改为其控制的公网 host，worker 上报数据外发到该 host；SSRF 守卫只挡私网/回环）、`connectors` CRUD（成员可改/删租户数据源配置及 OAuth 凭据）、`chat-channels` CRUD 都只按 `userauth.TenantID` 租户隔离、无 admin/owner 检查；`modelcenter` providers/instances CRUD 同样租户级（BFF 侧 admin 写门依赖 `forceServiceToken`，需 `BFF_MODEL_MGMT_SERVICE_TOKEN` 且 `ragAdminToken` 非空；生产 `BFF_MODEL_PROVIDER_SOURCE=gateway` 走 llm-proxy 自带门控，但 RAG 模式部署该门不生效） | `internal/langfuse/handler.go:54-62,108-145`；`internal/connectors/handler.go:67-86`；`internal/chatchannel/handler.go:59-64`；`internal/modelcenter/handler.go:82-105`；`bff/src/routes/proxy.ts:218-234`（`forceServiceToken` 仅当 `!!ragAdminToken`） | 租户级共享配置（langfuse/connectors/chat-channels/providers）写操作加租户 admin/owner 门；或按既有 BFF 模式把角色信息以可信头（经 userauth ctx）传递并由 kb-app 校验 |
| SEC-P3R-03 | **P2** | **门面新增管理面正则 location 不走 `_legacy_auth` 服务令牌门**（与既有 platform 正则直通 location 同姿态，4.4.1 的 `legacyAuth` 只覆盖两个默认 location）。安全完全依赖 kb-platform `userauth.headerTrustOK`（要求 `X-Intellect-Service-Token == HeaderTrustToken`）——生产 uid 模式已配（OK）；但 team/local 模式且未配 `KB_PLATFORM_HEADER_TRUST_TOKEN` 的部署中，能触达门面 `/intellect-kb/api/v1/{chat-channels,connectors,...}` 的客户端可自贴 `X-Intellect-User/Tenant` 通过身份头通道。本批把该未门禁面从 7 个平台前缀扩到 Phase 3 管理前缀（含 `system/*` 与模型写面） | `helm/templates/facade-configmap.yaml:450-461`（管理面 location 无 `auth_request`）；对照 `:464-468` 默认 location 的 `$authGate`；`internal/userauth/middleware.go:323-337`（`HeaderTrustToken == ""` 且 assertion 关闭时 header-trust 无条件为 true） | 给这两个 regex 直通 location 补 `auth_request {prefix}/_legacy_auth;`（前提：BFF 所带 `BFF_RAG_SERVICE_TOKEN` 与门面 `KB_PLATFORM_TRUST_TOKEN` 同值，需先核对），或至少在 helm 断言/部署检查单里钉住「kb-platform 必须配 HeaderTrustToken」前置 |
| SEC-P3R-04 | P3 | `connectors` 的对象归属管理员判定直接读未认证的 `X-Intellect-Role` 原始请求头（userauth 只认证 user/tenant，不校验 role；uid 断言通道的断言也不含 role）。BFF 路径已覆盖该头，门面 gkbt 腿清空该头；但持 HeaderTrustToken 的直接调用方可自声明 admin 查看租户全部连接器 | `internal/connectors/handler.go:97-100,131-140`；`internal/userauth/middleware.go:70-73`（ctx 只有 user/tenant/channel） | 角色从 identity store / membership 投影解析（或把 role 纳入 userauth 可信上下文由统一中间件产出）；至少加注释说明「role 头仅当 HeaderTrustToken 可信通道时可信」 |
| SEC-P3R-05 | P3 | BFF `forceServiceToken` 分支只带 `Authorization: Bearer <ragAdminToken>`，不带 `X-Intellect-User/Tenant`/`X-Intellect-Service-Token`；kb-app `userauth` 只认 uid 断言 / 头通道（需 user+tenant+service token）/ itsdangerous token，不认 api-token Bearer。若部署启用 `BFF_MODEL_MGMT_SERVICE_TOKEN=true` 且有 `ragAdminToken`、并让 providers/models 走 RAG 模式（非 gateway），切到 kb-app 门面后这些请求将 401（rag-go 原先经 api-token 回退可放行）。**生产现被两条件屏蔽**：`ragAdminToken` 未配（allowEmptyToken）+ `BFF_MODEL_PROVIDER_SOURCE=gateway`（llm-proxy 先命中） | `bff/src/services/intellect-rag-client.ts:133-170`（else if forceServiceToken → 仅 Authorization）；`internal/userauth/middleware.go:256-315`（三通道）；`deploy/k8s/agentui.yaml:111-112,236-237` | RAG 模式 + 服务令牌模式部署启用前，给 kb-app 补 api-token 通道或让 BFF 在该分支同时下发身份头/服务令牌；或在文档/feature flag 处标注不兼容 |

### 1.2 已验证的安全属性（无需改动）

| 项 | 结论 | 依据 |
|---|---|---|
| BFF 单上游解析 | `resolveRagBaseUrl = 租户 endpoint（fallback）优先，否则 INTELLECT_RAG_URL`；历史 `RAG_GO_RULES`/`RAG_GO_PREFIXES`/`RAG_GO_UPSTREAM` 残留一律忽略（回归单测钉住）；`pathname` 参数保留兼容（`void pathname`） | `bff/src/utils/rag-base-url.ts:1-28`；`bff/src/utils/rag-base-url.test.ts`（6 例）；`bff/src/services/rag-token-provider.login-base.test.ts`（2 例） |
| agentui nginx 静态分流 | `/api/v1/*`（除公开面）→ 回环 BFF `/proxy/v1/*`（BFF 会话门）；`= /api/v1/system/version`、`^~ /api/v1/auth` 直通 `RAG_API_UPSTREAM`（公开面）；`^~ /api/v1/admin` 仍直转 BFF；`^~ /api/v1/wargame/` 仍走 wargame；`nginx -t` 双配置通过；mock 上游功能路由 11/11（`/api/v1/*`→BFF `/proxy/v1/*`；auth/version→RAG；admin→BFF；wargame→wargame） | `nginx/default.conf:73-110`；`nginx/source.conf`；评审期临时功能测试（11/11） |
| kb-app 出站 rag 回环腿 | `location /intellect-kb/kb/internal/rag/`：`allow 127.0.0.1; deny all;` + `auth_request _legacy_auth`（服务令牌门）+ rewrite 剥内部前缀 → `facade.ragGoUpstream`；清 `X-Auth-Scopes`/`X-KB-Key|Tenant|User`，原样透传 kb-app 的 `X-Intellect-Service-Token/User/Tenant`；绕开全部 `/api/v1` 正则（防自环）；helm 断言 T7 钉住五要素 | `helm/templates/facade-configmap.yaml:356-373`；`tests/e2e-tests/scripts/kb-management-facade-helm-assert.sh` T7；渲染门面 nginx -t + functional 10/10 |
| 管理面门面对拍/边界 | `kbManagementPathRegex` 仅用于 `/api/v1/` 直通腿（`/kb/platform/` gkbt 腿仍 7 前缀不扩权）；OAuth callback 正则（公开）先于管理面 location（回调仍直连 rag-go）；`/api/v1/admin` 仍硬 404（nginx 先捕获）；`kbPlatformPathRegex` 未扩权 | `helm/values-aiwust.yaml:171`；`helm/templates/facade-configmap.yaml:450-461`；helm 断言 T1-T5b（11/11） |
| 出站基址链 | `RagAPIBase` 链：`KB_RAG_SHELL_URL` 覆盖 → internal 常量回环 `{127.0.0.1:9380+BasePath}/kb/internal/rag` → `KB_OFFBOARD_RAG_URL` → 空（catalog rag 兜底→503）；遗留 `KB_RAG_API_BASE`/`KB_INTERNAL_BASE` 均被忽略（单测钉住）；`InternalBaseURL` 固定常量不可 env 覆盖（S-6 反 SSRF 由结构保证） | `internal/config/config.go:415,503-509`；`TestRagAPIBaseResolutionChain`、`TestLoadInternalTransportValidation`、`TestInternalTransportIgnoresRetiredInternalBaseEnv` |
| Langfuse SSRF 守卫 | 默认 client：无代理、不跟随重定向、dial-time 私网/回环/链路本地/元数据拦截；只有显式 `KB_PLATFORM_LANGFUSE_ALLOW_PRIVATE` 才放开；`secret_key` 响应不回显（`"(set)"`）；校验失败不落库；transport 错误文案固定不泄露 | `internal/langfuse/client.go:24-108`、`handler.go:68-145`；`TestGuardedClientBlocksLoopbackByDefault`、`TestSetValidatesAndSaves`、`TestGetAndDelete` |
| 连接器对象级归属 + 脱敏 | 列表按 owner 过滤（admin 见全租户）；缺失/跨用户统一 404；config 中敏感键递归 `[REDACTED]` 且 PATCH 回写 `[REDACTED]` 时合并保留旧明文；删除事务取消未完成 sync_logs 后删行；代理腿新建出站请求（不复制客户端 Authorization/身份头，只带 Content-Type/Accept + 配置的 Bearer + svctoken） | `internal/connectors/handler.go:93-160,267-360`；`redact.go`；`proxy.go:31-77`；`TestVisibility`/`TestPatchAndMergeRedacted`/`TestProxyToRag` |
| 模型中心 SQL 安全 | 动态 SQL 仅白名单列（`modelTypeColumns` / `allowed` map 过滤）；值全部参数化；默认模型写与 `users/me/models` PATCH 有 owner 校验（`identity_membership ... role='owner'`）；`Provider`/`Instance` 全部带 tenant 链 JOIN | `internal/modelcenter/store.go`（`SetTenantDefaultModel`/`UpdateTenantModels`/`isTenantOwner`）；`handler.go:880-950`；`TestDefaultModelsAndOwnerGuard`/`TestListModelsAndUserModels` |
| 聊天渠道租户隔离 | 列表/详情/改/删全部按 tenant 过滤；跨租户与不存在同答 109（`data:false`）不泄露存在性；`config` 仅接受 JSON object（500 标量拒绝）；dialog 归属校验（missing→102/foreign→109） | `internal/chatchannel/{handler,store}.go`；`TestListGetTenantIsolation`/`TestUpdateAndChatIDValidation`/`TestCreateValidation` |
| offboard 队列状态端点 | 服务令牌比较常量时间（`svctoken.Equal`：sha256+subtle）；未配令牌 501 fail-closed；只读快照（counts/items），limit 钳制 ≤500，status 白名单；无 DB 不挂载 | `internal/offboard/status.go:139-215`；`TestQueueStatusRoute*`（3 例） |
| 退役清理 | P3-d2 `GET /api/v1/plugin/tools` 删码 + 回归改 404（`TestPluginToolsRetired`）；P3-d3 删 10 个无引用 legacy 页面 + 1 历史用例，无残留 import（type-check rc=0） | `intellect-rag/internal/httpapi/g3_remaining_small_routes_test.go`；agentui `adb56d83` |

## 2. 质量与可靠性评审

| 编号 | 级别 | 发现 | 证据 | 建议 |
|---|---|---|---|---|
| QA-P3R-01 | **P2** | **rag 出站回环腿缺启动自检/回落（与 memory/dsl 不一致）**：`config.Load` 在 `KB_INTERNAL_TRANSPORT=internal` 时直接把 `RagAPIBase` 定为 `{InternalBaseURL}/kb/internal/rag`；但 `server.go` 的 `internalChannelReady(cfg.InternalBaseURL)`（探测门面 `/kb/_meta` 的 `internal:true`）只用于 memory 与 DSL 的直连回退，未用于 rag base。若门面缺失/未声明 internal（非门面部署误配 internal 等），searchapp completion、connectors 执行腿、modelcenter 验证腿全部连接失败（503），而 memory/dsl 有 direct 回落 | `internal/config/config.go:503-509`；`internal/server/server.go:466-471`（mem）、`:750-757`（dsl）、`:599-617`（rag 无自检） | 与 memory/dsl 同款：`internal` 模式下先 `internalChannelReady`，失败则回落 `KB_RAG_SHELL_URL`/`KB_OFFBOARD_RAG_URL`/catalog，并把结果写日志；补单测 |
| QA-P3R-02 | **P2（测试）** | **agentui nginx 静态分流无入库回归测试**：删除 `tests/nginx-split.test.sh`（185 行）与 `docker/gen-go-split.sh` 后，`tests/` 下只剩 `e2e-tests`；新的静态分流（`= /api/v1/system/version`、`^~ /api/v1/auth` 直通；`^~ /api/v1/` 回环 BFF；admin/wargame 优先）没有自动化断言（仅评审期一次性临时测试）。F-UI-01 事故（go-split 空文件 → 全部落 catch-all 直连无身份头 → 40101）正是这类回归 | `adb56d83` 删 `tests/nginx-split.test.sh`；`nginx/default.conf:87-110`；`nginx/source.conf:61-78` | 新增 `tests/nginx-routes.test.sh`（对 `nginx/default.conf`+`source.conf` 做结构断言：四个 location 次序/目标、无 `go-split.conf` 残留；可选用 `nginx -t` 做语法门），纳入 CI |
| QA-P3R-03 | P3 | `adminsystem.putStorageConfig` 为 read-modify-write（全量读 minio 块 → 合并 → 原子写 `local.service_conf.yaml`），无进程内互斥：两个并发 PUT 可能互相覆盖字段；也不做可写性预检（只读挂载时失败延迟到写阶段，返回通用 500） | `internal/adminsystem/handler.go:123-163`；`storage.go:64-96` | 加 `sync.Mutex`（或文件锁）；启动/首次写入前探测可写并给出明确日志（仍保持通用对外文案） |
| QA-P3R-04 | P3 | 小口径偏差：`/api/v1/system/stats` 无成员时回 `apierr.Write(200, 102, "Tenant not found!", nil)` → `{code:102,message,data:{}}`；rag-go 原 `pyDataError` 为 `{code:102,message}`（**无 data 键**）；`from_date`/`to_date` 未校验格式/范围，非法值直落 SQL 后 500 | `internal/adminsystem/handler.go:165-200`；对照 rag-go `internal/httpapi/system_stats.go`（`pyDataError`） | 如需严格对拍可手写 102 信封（无 data）；对日期做 `2006-01-02` 白名单校验（非法 400） |
| QA-P3R-05 | P3 | 退役遗留：①`internal/memory/client.go` 结构体注释仍写 `BaseURL = {KB_INTERNAL_BASE}/kb/internal/mem`（env 已退役）；②`internalTransportBase()` 改常量后，`NewClientFromEnv` 中 `if !isLoopbackBase(base)` 分支恒真/恒假（死检查）；③`internal_transport_test.go` 以「构造后覆写 `c.BaseURL`」方式走 httptest 桩（可用但略脆） | `internal/memory/client.go:108-110,159-163`；`internal/memory/internal_transport_test.go:46,163` | 更新注释、去掉恒真检查（保留 `isLoopbackBase` 给别处或删）；测试可注入 base 参数更稳 |
| QA-P3R-06 | P3 | 值域校验缺口（继承 rag-go parity）：`connectors` create 的 `refresh_freq/prune_freq/timeout_secs` 无范围校验（负值/0 可入库）；`modelcenter.patchUserModels` 对 `llm_id/embd_id/...` 不校验字符串类型（数值会写库，后续扫描 `NullString` 可能报错）；`deleteProvider` 级联（models→instances→provider）非事务，中途失败留半删态 | `internal/connectors/handler.go:220-265`；`internal/modelcenter/handler.go:222-260,921-950`；`internal/modelcenter/store.go`（DeleteModelsByInstance/DeleteInstances/DeleteTenantProvider） | 加边界校验（频率 >0 且上限；模型 id 必须是 string）；`deleteProvider` 用事务或先删叶子再删父行+失败重试日志 |
| QA-P3R-07 | P3 | nginx 前缀边界小项：`location ^~ /api/v1/auth` 无段边界（会匹配 `/api/v1/authenticate…` 等形近路径，与旧 gen-go-split 生成块同形）；`/api/v1/wargame`（无尾斜杠）不命中 `^~ /api/v1/wargame/` 而落入 `^~ /api/v1/` → BFF（旧行为为 `^~ /api/` catch-all → RAG 上游，属行为微变） | `nginx/default.conf:82,97,101` | 精确化：`location = /api/v1/auth` + `location ^~ /api/v1/auth/`（或 regex `^/api/v1/auth(/|$)`）；wargame 同上补无斜杠精确项 |
| QA-P3R-08 | P3 | 可维护性：`internal/modelcenter/handler.go` 1024 行 / `store.go` 800 行单包（未触 1500 行棘轮但偏大）；`adminsystem` 的 `storage.go`、`handler.go` 注释为英文而 `connectors`/`chatchannel` 包注释为英文+pyJSON 中文混排，风格不一致 | `wc -l internal/modelcenter/{handler,store}.go` | 后续按 `catalog.go / store_*.go / handlers_*.go` 拆分；注释语言统一 |

## 3. 测试与门禁（评审时复跑）

| 门禁 | 结果 |
|---|---|
| kb-app `scripts/go-gate.sh`（含合并后 64fb884 状态） | **rc=0 全绿**：gofmt / go mod tidy / build / vet / `go test ./...` / admin-v2+platform-v2 契约对拍 / 分层与结构 / 存量计数（os_getenv 114/77 未增长）/ golangci-lint 0 issues / race 9 包 |
| 新增/改动单测 | `adminsystem` 7 例、`chatchannel` 4 例、`connectors` 5 例、`langfuse` 3 例、`modelcenter` 6 例、`offboard/status` 3 例、`config`（`TestRagAPIBaseResolutionChain`/`TestLoadInternalTransportValidation`）、`memory`（internal transport 改常量断言）全绿 |
| agentui BFF vitest 全量 | **115 files / 1861 tests PASS**（rc=0，评审时复跑） |
| agentui `npm run type-check` | rc=0（先前实现批已跑，含 color-token/locale/tsc） |
| kb-app helm 断言 | `kb-management-facade-helm-assert.sh` **11/11**（T1-T8：管理面覆盖/location→9381/无 auth_request/OAuth 顺序/kbPlatform 未扩权/三键退役/回环腿五要素/地址唯一）；`rag-auth-contract` 7/7；`model-gateway` 27/27；`kb-legs` ALL；`mem-env` 6/6 |
| agentui nginx | 两配置模板 envsubst 后 `nginx -t` syntax ok；mock 上游功能路由 11/11（评审期临时脚本，未入库 → QA-P3R-02） |
| 动态探针（临时，已删除） | plain 身份（只有 `X-Intellect-User/Tenant`，无角色头）`PUT /api/v1/system/storage/config` → 200，`local.service_conf.yaml` 被写入攻击者 host（SEC-P3R-01 实证） |

## 4. 结论与整改建议

- **P0 = 0**（无未授权直通/越权数据面/SQL 注入/凭据回显）。
- **P1 = 0**。
- **P2 × 5**：SEC-P3R-01（系统运行配置面缺 admin/owner 门控，继承 parity，k8s 只读挂载缓解写）；SEC-P3R-02（langfuse/connectors/chat-channels/providers 租户级写面无角色门控，继承 parity）；SEC-P3R-03（门面管理面 regex location 不在 `_legacy_auth` 门内，依赖 kb-platform HeaderTrustToken）；QA-P3R-01（rag internal 回环腿缺 `internalChannelReady` 自检/回落）；QA-P3R-02（agentui nginx 分流无入库回归测试）。
- **P3 × 8**：SEC-P3R-04/05；QA-P3R-03..08。
- 建议：
  1. **发版前可修（低风险）**：QA-P3R-01（代码与 memory/dsl 对齐）、QA-P3R-05（注释/死代码）、QA-P3R-04（stats 信封/日期校验）、QA-P3R-07（nginx 边界）。
  2. **发版前建议补**：QA-P3R-02（nginx 分流回归测试脚本，防 F-UI-01 类回归）。
  3. **安全整改（下一批，需产品/权限口径确认）**：SEC-P3R-01/02 统一租户 admin/owner 门控（与 Phase 4 U18-b 权限点接线合并做更顺）；SEC-P3R-03 给门面 regex 直通 location 补 `_legacy_auth` 或钉住 kb-platform trust token 前置；SEC-P3R-04 role 解析归拢；SEC-P3R-05 记录为 RAG 模式部署注意事项。
  4. 其余 P3 在下一批一并清理；本评审不阻断发版（P2 安全项均已登记为继承 parity，非本批回归）。

> 评审边界说明：并行 `model-gateway` 后续批（`93a5d57`/`5482185` 等）由另一会话交付并已有自己的 `REPORT-model-gateway-followup-2027-01-02.md` 资产与评审，本次未重复审计其 `internal/modelgateway/*` 代码（仅确认合并后 kb-app go-gate / helm 断言全绿）。

## 5. 整改记录（2027-01-01，按本评审意见修复）

用户令「根据评审意见修复代码，完善文档」。**SEC-P3R-01..05 + QA-P3R-01..08 共 13 项全部处置**（无「维持登记」项）。整改提交：kb-app `9b02d24`（main=simon，基于 `64fb884`）；agentui `3d8b2dc4`（代码，main=simon）+ 本文档随批提交。

### 5.1 安全项

| 编号 | 级别 | 处置 | 代码位置 | 验证证据 |
|---|---|---|---|---|
| SEC-P3R-01 | P2 | 系统运行配置面加租户 admin/owner 门控：`GET/PUT /system/storage/config`、`GET /system/status` 挂 `tenantrole.RequireAdmin`（403 `{code:40301,message:"forbidden"}`）；`GET /system/stats`、`/system/oceanbase/status`、`/system/app/permissions` 保持登录可读（只读探针）。非管理成员读 storage/status 被拒 | `internal/adminsystem/handler.go:106`（`admin := tenantrole.RequireAdmin(...)`，路由组 `:108-115`） | `TestSystemAdminGate`：member GET/PUT storage config、GET status → 403/40301；oceanbase 仍 200；admin 全 200 |
| SEC-P3R-02 | P2 | 新增 `internal/tenantrole`：从 `identity_membership`（`scope='tenant' AND enabled=1 AND role IN (owner,admin)`，`EXISTS identity_user.enabled_upstream=1`）判定租户管理员；精确租户 role 存在时以它为准（防跨租户提权），无行回退任一租户 owner/admin；uid 断言通道 `tenant==user` 走回退。五个域写面挂 `RequireAdmin`：`adminsystem`（上项）；`chatchannel` POST/PATCH/DELETE；`langfuse` POST/PUT/DELETE；`connectors` POST/PATCH/DELETE + 8 条代理腿；`modelcenter` providers PUT/DELETE、instances POST/DELETE、models PUT/POST/PATCH、models/default PATCH、chat probe POST（GET 与 `users/me/models` 自有 owner 校验保持原样）。拒绝信封 `{code:40303,message:"No authorization.",data:false}`（chatchannel/langfuse/connectors/modelcenter），adminsystem 用 `apierr 403/40301` | `internal/tenantrole/role.go`（`Checker`/`SQLChecker`/`Enrich`/`RequireAdmin`/`IsAdmin`）；`internal/chatchannel/handler.go:64`；`internal/langfuse/handler.go:64`；`internal/connectors/handler.go:77-78`；`internal/modelcenter/handler.go:88`；`internal/server/server.go` 五域 Options 注入 `tenantrole.NewChecker(db, dialect)` | `tenantrole/role_test.go` 3 例（owner/admin/member/disabled/tenant==user/ghost、跨租户不提升、中间件+fail-closed）；五域各新增 admin 门禁测试（member 写 403、读 200、admin 写 200）全绿 |
| SEC-P3R-03 | P2 | 门面两个「正则直通」location（`kbPlatformPathRegex` 平台腿 + `kbManagementPathRegex` 管理面腿）补 `{{ $authGate }}`（`auth_request {prefix}/_legacy_auth;`，仅当 legacyAuth 开启），与默认 location 同门；BFF/kb-app 出站均带 `X-Intellect-Service-Token`，核对同值后启用 | `helm/templates/facade-configmap.yaml:452-453`（平台正则）、`:456-465`（管理面正则） | `kb-management-facade-helm-assert.sh` 改 T3 口径（管理面 location 必须含 `_legacy_auth`）+ 新增 T3b（平台直通正则同样挂门），**12 pass / 0 fail**；渲染门面 `nginx -t` syntax ok + 功能路由 10/10 PASS |
| SEC-P3R-04 | P3 | `connectors` 不再读 `X-Intellect-Role` 原始头：`Enrich` 中间件把 `tenantrole` 判定写入 gin ctx，`callerIsAdmin(c)` 仅读该标志；列表可见性（admin 全租户 / 成员仅自己）与写门共用同一判定。`X-Intellect-Role` 头不再被任何域用于授权 | `internal/connectors/handler.go:77`（`enrich := tenantrole.Enrich(...)`）、`callerIsAdmin` 调 `tenantrole.IsAdmin(c)` | `TestVisibility` 改由 fake RoleChecker 驱动角色（不再设 `X-Intellect-Role` 头），owner/member 可见性断言通过；`TestConnectorAdminGateAndFreqValidation` |
| SEC-P3R-05 | P3 | BFF `forceServiceToken` 分支（`BFF_MODEL_MGMT_SERVICE_TOKEN=true` + `ragAdminToken`）在 `Authorization: Bearer <ragAdminToken>` 之外补发身份头 `X-Intellect-User/Role/Team/Project/Tenant`（取自请求上下文/会话）与 `X-Intellect-Service-Token: process.env.BFF_RAG_SERVICE_TOKEN`（非空才发）；保留原 `else if (ragAdminToken)` 兜底。RAG 模式 + 服务令牌模式走 kb-app 门面时 kb-app `userauth` 头通道/服务令牌可放行 | `bff/src/services/intellect-rag-client.ts`（`forceServiceToken` 分支） | `bff/src/routes/proxy.test.ts` 两例改名并断言 `X-Intellect-User=mem-1`、`X-Intellect-Role=admin` 随服务令牌下发；BFF vitest 115 files / **1861 passed** rc=0 |

### 5.2 质量/测试项

| 编号 | 级别 | 处置 | 代码位置 | 验证证据 |
|---|---|---|---|---|
| QA-P3R-01 | P2 | `config.Load` 增 `RagAPIBaseFromInternal`（`RagAPIBase` 来自 internal 回环腿时为 true）；`server` 启动在 internal 解析后先 `internalChannelReady(cfg.InternalBaseURL)`（探测门面 `/kb/_meta` 的 `internal:true`），不可用则日志并回落 `KB_RAG_SHELL_URL` → `KB_OFFBOARD_RAG_URL`（与 memory/dsl 同款自检）；`internal` 模式不误配时行为不变 | `internal/config/config.go:282-284,509`；`internal/server/server.go:607` | `TestRagAPIBaseResolutionChain` 断言 flag true/false；`TestLoadInternalTransportValidation`；定向包 `go test ./internal/config ./internal/server` ok |
| QA-P3R-02 | P2 | 新增 `tests/nginx-routes.test.sh`（POSIX sh，无外部依赖）：对 `nginx/default.conf` 与 `nginx/source.conf` 逐项断言（无 `go-split.conf` 残留；`= /api/v1/system/version` 精确直通；`= /api/v1/auth` + `^~ /api/v1/auth/` 段边界且禁止裸 `^~ /api/v1/auth {`；`^~ /api/v1/` 回环 rewrite→`/proxy/v1/`→`BFF_PORT`；admin 直转 BFF；wargame 两形；`/api/`、`/v1/` 兜底走 `RAG_API_UPSTREAM$request_uri`；宿主有 nginx 时模板代入跑 `nginx -t`），接入 CI `.github/workflows/bff.yml`（`bff` job `Nginx route assertions` step） | `tests/nginx-routes.test.sh`（90 行，可执行）；`.github/workflows/bff.yml` | 实跑 **28 passed, 0 failed**（含 `nginx -t` 项） |
| QA-P3R-03 | P3 | `adminsystem.Handler` 增 `confMu sync.Mutex`：`putStorageConfig` 全程持锁（读-改-写串行）；写前 `checkWritable(localOverridePath(...))` 预检（`MkdirAll` + `CreateTemp` 探针后删），失败返回 500 `storage config is not writable`（不回显路径）；`saveLocalBlock` 仍 write-then-rename | `internal/adminsystem/handler.go:106`+`putStorageConfig`；`internal/adminsystem/storage.go:98-114`（`checkWritable`） | `TestSystemAdminGate` 走 PUT 路径通过；定向 `go test ./internal/adminsystem` ok |
| QA-P3R-04 | P3 | `/system/stats` 无成员改手写 `{code:102,message:"Tenant not found!"}`（**无 data 键**，对齐 rag-go `pyDataError`）；`from_date`/`to_date` 增 `validDateParam`（接受 `2006-01-02` / `2006-01-02 15:04:05`，否则 400 `{code:40001}`） | `internal/adminsystem/handler.go`（stats 信封 + `validDateParam`） | `TestStatsEnvelopeAndDateValidation`：无成员响应无 `data` 键；坏 `from_date`/`to_date` → 400/40001 |
| QA-P3R-05 | P3 | `memory/client.go`：删除恒真/恒假死检查 `isLoopbackBase` 及 `NewClientFromEnv` 中的调用（`internalTransportBase()` 现为常量推导）；结构体注释改为常量回环语义；删未用 `log` 导入；`internal_transport_test.go` 用注入 base/httptest 桩 | `internal/memory/client.go`；`internal/memory/internal_transport_test.go` | `go test ./internal/memory` ok（含 `TestInternalTransportIgnoresRetiredInternalBaseEnv`） |
| QA-P3R-06 | P3 | ①`connectors` create 边界：`refresh_freq`/`prune_freq` ∈ [1,525600]、`timeout_secs` ∈ [1,604800]（越界 `pyDataError` 400）；②`modelcenter.patchUserModels` 8 个模型 id 键必须为 string（非 string → 101）；③`deleteProvider` 改调用新 `Store.DeleteProviderCascade(ctx, tenantID, providerName)`：事务内查 providerID→删 `tenant_model`→`tenant_model_instance`→`tenant_model_provider`，失败回滚 | `internal/connectors/handler.go`（create 校验）；`internal/modelcenter/handlers_models.go`（patchUserModels）；`internal/modelcenter/store_tenant.go`（`DeleteProviderCascade`） | `TestConnectorAdminGateAndFreqValidation`（越界 freq 拒绝、合法通过）；`TestPatchUserModelsRejectsNonString`（`llm_id:123`→101、正常→0）；`go test ./internal/modelcenter` ok |
| QA-P3R-07 | P3 | `nginx/default.conf` + `nginx/source.conf`：`location ^~ /api/v1/auth` 拆为 `location = /api/v1/auth` + `location ^~ /api/v1/auth/`（段边界，不再吃 `/api/v1/authenticate…`）；新增 `location = /api/v1/wargame`（与 `^~ /api/v1/wargame/` 并存，无斜杠形不再落回环 BFF） | `nginx/default.conf`、`nginx/source.conf`（`= /api/v1/auth`、`^~ /api/v1/auth/`、`= /api/v1/wargame`、`^~ /api/v1/wargame/`） | `tests/nginx-routes.test.sh` 28/0（含「禁止裸 `^~ /api/v1/auth {`」断言与 wargame 两形断言）；`nginx -t` ok |
| QA-P3R-08 | P3 | `modelcenter` 拆包内文件：`handler.go` 1024→878 行（拆出 `handlers_models.go` 168 行：models/default/users-me 相关 handler）；`store.go` 800→636 行（拆出 `store_tenant.go` 211 行：租户/模型查询与 `DeleteProviderCascade`）。注释语言保持包内现状（不改公开行为） | `internal/modelcenter/{handler.go,store.go,handlers_models.go,store_tenant.go}` | go-gate「大文件未增长」+ build/vet/lint 全绿 |

### 5.3 整改复跑门禁

| 门禁 | 结果 |
|---|---|
| kb-app `scripts/go-gate.sh`（整改后） | **rc=0 全绿**（首跑曾报 identity schema guard allowlist 缺 `tenantrole/role_test.go` 与 staticcheck QF1003 两处 → 已修：`internal/identity/schema_guard_test.go` 追加 allowlist 说明、`connectors/handler_test.go` 改 tagged switch；复跑全绿：gofmt/build/vet/`go test ./...`/契约/分层/存量基线 os_getenv 117/79（≤118/80）/golangci-lint 0 issues/race 9 包） |
| kb-app 定向单测（整改项） | `tenantrole`、`adminsystem`、`chatchannel`、`langfuse`、`connectors`、`modelcenter`、`config`、`memory` 全 ok |
| kb-app helm 断言 | `kb-management-facade-helm-assert.sh` **12/12**（T1/T2/T3 管理面 `_legacy_auth`/T3b 平台直通正则 `_legacy_auth`/T4/T5/T5b/T6 三键退役/T7 回环腿五要素/T8 地址唯一）；`rag-auth-contract` 7/7、`model-gateway` 27/27、`kb-legs` ALL、`mem-env` 6/6 |
| 门面 nginx | 渲染门面 `nginx -t` syntax ok；mock 上游功能路由 10/10 PASS |
| agentui BFF vitest 全量 | **115 files / 1861 tests PASS**（rc=0，整改后复跑） |
| agentui `npm run type-check` | rc=0（整改后复跑） |
| agentui nginx 路由回归 | `sh tests/nginx-routes.test.sh` → **28 passed, 0 failed** |
| 提交位 | kb-app `9b02d24`（main=simon）；agentui `3d8b2dc4`（代码，main=simon）+ 文档提交 |

### 5.4 剩余注记（不阻断，登记）

- SEC-P3R-01/02 的**权限口径**为「租户 owner/admin」：与 Python/tenants API 既有角色集一致；更细粒度权限点（如 ops-read）留给 Phase 4 U18-b。
- 部署注意：门面 `_legacy_auth` 依赖 BFF 的 `BFF_RAG_SERVICE_TOKEN` 与门面 `KB_PLATFORM_TRUST_TOKEN` 同值（既有 rag-auth 契约，未改）；kb-app 出站带 `KB_RAG_SERVICE_TOKEN` 同值。
- `tenantrole` 查询依赖 `identity_membership`/`identity_user` 投影：uid 模式下由同步器维护；无成员行时非管理员一律 403（fail-closed）。
- 本整改**未发版/未切流**，随下一列车生效（R6 沿用 `REPORT-rag-env-consolidation-2027-01-01.md`）。
