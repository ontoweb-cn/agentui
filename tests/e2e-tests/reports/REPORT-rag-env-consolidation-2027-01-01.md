# 九步交付报告：RAG 路由与出站基址环境变量收口（`RAG_GO_RULES` + `KB_RAG_API_BASE` 退役，2027-01-01）

- 范围：agentui（BFF / Vite / nginx / Docker / k8s）、kb-app（config / server / helm facade / values）、文档。
- 触发：用户提问核实「统一由 kb-app 管理后，`RAG_GO_RULES` 与 `KB_RAG_API_BASE` 是否都没有存在必要、可通过 kb-app 现有环境变量导入」→ 代码/生产核实结论成立 → 用户指令「根据上面的分析，完善代码，删除这两个环境变量」。

## 1. 核实结论（代码 + 生产）

| 项 | 结论 | 证据 |
|---|---|---|
| `RAG_GO_RULES` | 生产 32 条规则 distinct upstream = 1 = `http://intellect-rag.intellect.svc.cluster.local/intellect-kb`（= `INTELLECT_RAG_URL` = 租户 rag endpoint = kb-app 门面 origin）→ 对路由结果 **no-op**；域级路由本就在 kb-app chart 门面 nginx（`kbPlatformPathRegex` 等 location）。BFF 只需「一个 origin」（租户 endpoint → `INTELLECT_RAG_URL`） | `deploy/k8s/agentui.yaml:154`（改前）；`bff/src/utils/rag-base-url.ts`；`helm/templates/facade-configmap.yaml`；`deploy/k8s/harness-backends.prod.reference.json:27` |
| `KB_RAG_API_BASE` | kb-app 出站 rag-go 直连基址（searchapp completion + Phase 3 connectors/modelcenter 代理腿），`server.go` 裸 `os.Getenv` 无回落链；值在 kb-app 已有语义等价来源（`KB_RAG_SHELL_URL` 等），但生产 pod 实测**只配了 `KB_RAG_API_BASE`**（`intellect-rag-secrets` / env-config 均无 `KB_RAG_SHELL_URL`）→ 需在 values 用既有 `KB_RAG_SHELL_URL` 承接 | `internal/server/server.go:602`（改前）；`helm/values-aiwust.yaml:79`（改前）；生产 pod env 只读核对（键名） |

## 2. 变更清单

### agentui（`/Users/simon/workspace/agentui`）

- `bff/src/utils/rag-base-url.ts`：删除 `RAG_GO_RULES` 解析/禁用前缀校验/最长前缀匹配；`resolveRagBaseUrl(pathname, fallbackBaseUrl)` 统一为 `fallbackBaseUrl || getRagBaseUrl()`（租户 endpoint 优先，否则 `INTELLECT_RAG_URL`；默认 9380）。
- `bff/src/utils/rag-base-url.test.ts`：重写为单上游契约 6 例（默认、INTELLECT_RAG_URL、fallback 优先、RULES 残留被忽略、旧双变量被忽略）。
- `bff/src/services/rag-token-provider.login-base.test.ts`：改为 `INTELLECT_RAG_URL` 基址断言（RULES 残留被忽略）。
- `bff/src/routes/proxy.test.ts`：两条 chats 用例改按租户 endpoint（`https://rag.test`）断言；`bff/src/routes/proxy-security.test.ts`：出站复核两例改用租户 endpoint（`createStores('http://10.0.0.9:9382')` / `'http://allowed.test:9382'`）。
- `vite.config.ts`：删除 `RAG_GO_RULES` 解析与动态 proxy 展开，dev 代理只认 `ragUrl`。
- `nginx/default.conf`、`nginx/source.conf`：删除 `include go-split.conf`，改为静态分流：
  - `location = /api/v1/system/version`、`location ^~ /api/v1/auth` → 直连 `${RAG_API_UPSTREAM}`（公开直通，登录前可用）；
  - `location ^~ /api/v1/` → `rewrite ^/api/v1/(.*)$ /proxy/v1/$1` → BFF（会话鉴权 + 身份注入回环）；`/api/v1/admin`（更长前缀）仍直转 BFF，`/api/v1/wargame/` 仍走 wargame。
- `docker-entrypoint.sh`、`docker-entrypoint.source.sh`：删除 `gen-go-split.sh` 生成步骤；`Dockerfile`：删除 COPY 生成器；删除 `docker/gen-go-split.sh` 与陈旧自检 `tests/nginx-split.test.sh`。
- `deploy/k8s/agentui.yaml`：删除 `RAG_GO_RULES` env 与 D10 注释块（env 39→38）；`deploy/k8s/agentui-config.yaml`、`deploy/k8s/README.md`、`bff/.env.example` 及源码注释同步更新。
- 其余 `bff/src` 注释（auth/proxy/intellect-rag-client/adapter/rag-token-provider/aistack-sync）去掉 RULES 口径。

### kb-app（`/tmp/kbapp-profile-wt`，branch profile-merge）

- `internal/config/config.go`：
  - 新增 `RagAPIBase`：`KB_RAG_SHELL_URL` → `KB_OFFBOARD_RAG_URL`（**不再读取 `KB_RAG_API_BASE`**）；
  - 修正读取顺序：`RagShellURL/RagShellToken` 先于 offboard 派生赋值（历史上 offboard 回落 `KB_RAG_SHELL_URL` 读到的还是零值）。
- `internal/server/server.go`：`ragAPIBase := cfg.RagAPIBase`；为空时回落 catalog `kind=rag` 在线实例（3s 超时；`firstOnlineEndpoint`），仍为空启动告警；`issuance` 的 ragShell 客户端要求 `RagShellURL` 与 `RagShellToken` **同时非空**（仅配 URL 时不再创建避免每次换票软失败日志）。
- `internal/searchapp/handler.go`、`internal/connectors/{handler,proxy}.go`、`internal/modelcenter/{handler,proxy}.go`：503 文案/注释改指 `KB_RAG_SHELL_URL`。
- `internal/config/config_test.go`：新增 `TestRagAPIBaseDerivedFromExistingEnv`（遗留 `KB_RAG_API_BASE` 被忽略、`KB_RAG_SHELL_URL` 优先、尾斜杠归一、`KB_OFFBOARD_RAG_URL` 次选、offboard 回落修复）。
- `helm/values-aiwust.yaml`：`KB_RAG_API_BASE` → `KB_RAG_SHELL_URL: http://intellect-rag-rag-go.intellect.svc.cluster.local:9382`（同值替换）；facade 新增 `kbManagementPathRegex: "(chat-channels|connectors|langfuse|providers|models|users/me/models|system/(stats|status|storage/config|oceanbase/status|app/permissions))"`。
- `helm/templates/facade-configmap.yaml`：新增管理面 regex location → `kbPlatformUpstream`（保前缀直入；位于 OAuth callback 正则之后，回调仍先命中→直连 rag-go；与 `kbPlatformPathRegex` 分开，`/kb/platform/` gkbt 腿不扩权）。
- `tests/e2e-tests/scripts/kb-management-facade-helm-assert.sh`（新增）：8 断言（regex 覆盖、location→9381、无 auth_request、OAuth 回调顺序、kbPlatformPathRegex 未扩权、/kb/platform/ 未扩权、KB_RAG_API_BASE 退役、KB_RAG_SHELL_URL 在场）。
- `docs/env-vars-inventory-2026-12-27.md`：`KB_RAG_API_BASE` 标退役；`KB_RAG_SHELL_URL` 行注新增用途。

## 3. 验证记录

| 组 | 命令 | 结果 |
|---|---|---|
| agentui BFF 单测 | `cd bff && npx vitest run` | **115 files / 1861 tests PASS**（含改写后的 4 个用例文件 50 例） |
| agentui 类型检查 | `npm run type-check` | **rc=0**（含 color-token/skins/locale/tsc） |
| agentui nginx 语法 | `nginx -t`（`default.conf` 与 `source.conf` 模板替换 envsubst 后） | 两配置 syntax ok |
| agentui nginx 功能路由 | mock BFF(:19390)/RAG(:19380)/wargame(:19385) + nginx(:18080) 11 条探测 | 11/11 PASS（`/api/v1/*`→BFF `/proxy/v1/*`；`/api/v1/auth/*`、`/api/v1/system/version`→RAG 直通；`/api/v1/admin`→BFF；wargame→wargame） |
| kb-app 全量门禁 | `bash scripts/go-gate.sh` | **rc=0**（gofmt/build/vet/全量 test/契约/分层/存量基线/lint 0/race 9 包） |
| kb-app helm 断言 | `rag-auth-contract-helm-assert.sh`、`kb-management-facade-helm-assert.sh`、`model-gateway-helm-assert.sh`、`kb-legs-recovery-helm-assert.sh` | 7/7、8/8、22+4、ALL PASS |

## 4. 部署顺序与回滚

- 兼容性：两者可任意先发——① 新 kb-app 门面（含 `kbManagementPathRegex`）上线后，即便 agentui 仍带 RULES（同指门面 origin）管理面也立即按新 location 切 kb-platform；② agentui 先去 RULES 时若 kb-app 门面还是旧版，管理前缀落门面默认 location → rag-go（与改前一致，无回归）。
- 推荐顺序：kb-app（combined/helm）→ agentui；发版后确认 `/intellect-kb/api/v1/chat-channels` 等命中 kb-platform（200/业务信封）且 OAuth callback 仍 200。
- 回滚：
  - agentui：回滚镜像（旧 bundle 含 RULES 读取）；或热改回退无（模板静态化，镜像回滚即可）。
  - kb-app：从 `values-aiwust.yaml` 移除 `kbManagementPathRegex`（管理面回门面默认 → rag-go）或回滚镜像；`KB_RAG_SHELL_URL` 保留（值同原 `KB_RAG_API_BASE`）。

## 5. 受限注记（R6）

| # | 注记 |
|---|---|
| R6-ENV-01 | **未发版**：本批代码未发版，随下一列车（kb-app/agentui）。生产当前仍运行旧配置。 |
| R6-ENV-02 | **本地开发多上游分流退役**：`bff/.env`（未入库）里 `RAG_GO_RULES` 指向 9382/9381 的本地多上游已失效；本地 dev 统一单 origin（`INTELLECT_RAG_URL`）。需本地拆分 kb-platform/rag-go 时请指向本地门面或单目标。 |
| R6-ENV-03 | **agentui nginx 回环范围扩大**：由 32 个前缀回环扩为全部 `/api/v1/*`（除 auth/version 直通）。原先未列前缀直连 `RAG_API_UPSTREAM`（生产门面 `legacyAuth` 开启下无服务令牌本会 401），现统一经 BFF 会话闸，行为更一致；若存在依赖「直连 /api/v1/* 免会话」的机调客户端需改走 `/intellect-kb/kb/*` 门面或 `/api/bff`。 |
| R6-ENV-04 | **catalog 兜底实际空转于当前生产**：生产 `kb_platform_instance` 0 行，`KB_RAG_API_BASE` 退役后实际依赖 `KB_RAG_SHELL_URL`（values 已补，值=原 rag-go 9382）；catalog 兜底仅对未来注册了 `kind=rag` 在线实例的部署生效。 |
| R6-ENV-05 | **ensure-shell 不再因仅配 URL 而创建客户端**：`KB_RAG_SHELL_URL` 现被 values 设为 rag-go 基址但 `KB_RAG_SHELL_TOKEN` 未配；`issuance` 侧改为 URL+Token 双非空才创建（原语义=创建后每次换票打一条软失败日志）。生产 `KB_ISSUER_URL` 未配，issuance 面未启用，无行为变化。 |
| R6-ENV-06 | **offboard URL 回落顺序修复**：此前 `OffboardRagURL` 回落 `RagShellURL` 因赋值顺序恒空；已修（`KB_OFFBOARD_RAG_URL` 空时取 `KB_RAG_SHELL_URL`）。 |
| R6-ENV-07 | **单测口径变更**：`rag-base-url.test.ts` 原 RULES 语义用例（最长前缀/禁用前缀/非法规则等）按退役删除；新增「RULES 残留被忽略」回归钉住退役语义。 |
| R6-ENV-08 | **rag-go `/api/v1/admin/*` full 实现与 Phase 3 旧端点**：本次未触及（P3-d1 前置未达成，R6-P3R-04 维持）。 |

## 6. 关键代码位置

- agentui：`bff/src/utils/rag-base-url.ts:1-30`；`nginx/default.conf:87-110`；`nginx/source.conf:61-78`；`deploy/k8s/agentui.yaml:98-102`；`vite.config.ts:52-63`。
- kb-app：`internal/config/config.go:274-279,476-505`；`internal/server/server.go:599-617,1092-1105`；`helm/templates/facade-configmap.yaml:424-440`；`helm/values-aiwust.yaml:77-82,166-175`。

---

## 7. 二轮收口（2027-01-01，`KB_RAG_SHELL_URL` + `KB_INTERNAL_BASE` 退役）

- 触发：用户追问「`INTELLECT_RAG_URL` / `KB_RAG_SHELL_URL` / `KB_INTERNAL_BASE_URL` 三变量作用」→ 分析结论 → 用户指令「按推荐方式来」：
  1. `KB_INTERNAL_BASE`：生产从未配置、纯默认推导 → 删除 env 读取，固定为 `http://127.0.0.1:9380` + `INTELLECT_BASE_PATH`。
  2. `KB_RAG_SHELL_URL`：kb-app 出站 rag-go 默认改走**同 pod 门面回环内部腿** `/kb/internal/rag/`；helm 删除该 env；rag-go 地址只存在于 chart 的 `facade.ragGoUpstream` 一处。
  3. `INTELLECT_RAG_URL`：保留（BFF 唯一全局上游 / 无租户上下文兜底），不改。

### 7.1 关键设计修正（必须记的坑）

- 原拟「internal 模式 `RagAPIBase = {InternalBaseURL}`（门面默认 location → ragGoUpstream）」**不可行**：门面本轮新增的 `kbManagementPathRegex` 等正则会先命中 `/api/v1/connectors|providers|models|...`，kb-app 出站请求经默认 location 会绕回 kb-platform → 自环。因此新增**独立 `/kb/internal/rag/` 回环腿**（与 `/kb/internal/mem|dsl/` 同构：`allow 127.0.0.1; deny all; auth_request _legacy_auth; rewrite 剥前缀→ragGoUpstream`），kb-app 出站 base = `{InternalBaseURL}/kb/internal/rag`，路径天然绕开全部 `/api/v1` 正则。
- 内部 rag 腿**原样透传** kb-app 的 `X-Intellect-Service-Token` + `X-Intellect-User/Tenant` + `X-UID-Assertion`（gatewayKeyOK 双通道 + 与直连时逐字相同）；只清 `X-Auth-Scopes`/`X-KB-Key|Tenant|User`。
- `KB_INTERNAL_BASE` 退役后 `internalTransportBase()` 常量推导；单测不再依赖该 env（构造后把 `c.BaseURL` 指到 httptest 桩）。

### 7.2 变更

**kb-app**（`/tmp/kbapp-profile-wt`）
- `internal/config/config.go`：`InternalBaseURL` 固定 `http://127.0.0.1:9380 + BasePath`（删 `KB_INTERNAL_BASE` 读取与 `loopbackBaseURL`，去 `net/url` 依赖）；`RagAPIBase` 链 = `KB_RAG_SHELL_URL` 显式覆盖 → `internal` 模式 `{InternalBaseURL}/kb/internal/rag` → `KB_OFFBOARD_RAG_URL` → 空（server 侧 catalog `kind=rag` → 503）。
- `internal/memory/client.go`：`internalTransportBase()` 常量推导；`isLoopbackBase` 保留（构造期兜底判断）。
- `internal/config/config_test.go`：`TestLoadInternalTransportValidation` 更新（`KB_INTERNAL_BASE` 被忽略）；`TestRagAPIBaseResolutionChain`（direct 空、internal 回环腿、`KB_RAG_SHELL_URL` 覆盖、`KB_OFFBOARD_RAG_URL` 次选）。
- `internal/memory/internal_transport_test.go`：常量 base 断言 + 传输层用 httptest 桩；`KB_INTERNAL_BASE` 忽略回归。
- `internal/server/server.go` / `searchapp` / `connectors` / `modelcenter`：注释与 503 文案（`set KB_INTERNAL_TRANSPORT=internal or KB_RAG_SHELL_URL`）同步。
- `helm/templates/facade-configmap.yaml`：新增 `location {prefix}/kb/internal/rag/` 回环腿。
- `helm/values-aiwust.yaml`：删除 `KB_RAG_SHELL_URL`（env 现无任何 kb-app 出站 rag-go 键；注释说明回环腿）。
- `tests/e2e-tests/scripts/kb-management-facade-helm-assert.sh`：T6 扩为三键退役断言；T7 回环腿五要素（loopback/门禁/rewrite/ragGoUpstream）；T8 rag-go 地址仅在 `facade.ragGoUpstream`（11 断言全 PASS）。
- `docs/env-vars-inventory-2026-12-27.md`：`KB_RAG_SHELL_URL` 改「可选覆盖（生产不配）」，新增 `KB_INTERNAL_BASE` 退役行。

**agentui**：无代码改动（`INTELLECT_RAG_URL` 保留；本报告追加本节 + 方案/细化方案同步）。

### 7.3 验证

| 组 | 命令 | 结果 |
|---|---|---|
| kb-app 定向单测 | `go test ./internal/config ./internal/memory ./internal/server ./internal/searchapp ./internal/connectors ./internal/modelcenter ./internal/agentflow` | 全绿 |
| kb-app 全量门禁 | `bash scripts/go-gate.sh`（merge origin/main 后复跑） | **rc=0 全绿**（gofmt/build/vet/全量 test/契约/分层/存量基线/lint 0/race 9 包） |
| helm 断言 | `kb-management-facade-helm-assert.sh`（11/11）、`rag-auth-contract` 7/7、`kb-legs` ALL、`model-gateway` 27/27、`mem-env` 6/6 | 全 PASS |
| 门面 nginx 语法 | 渲染 `nginx.conf` 替换 envsubst + 主机名后 `nginx -t` | syntax ok |
| 门面功能路由（mock 上游） | nginx(:19380) + mock kb/rag/mem/dsl 上游 10 条探测 | 10/10 PASS（`/kb/internal/rag/api/v1/*` → rag-go 且剥前缀+透传 svc/user/tenant；管理面 `/api/v1/connectors|chat-channels` → kb-platform；`/api/v1/datasets`→rag-go；OAuth callback→rag-go；`/api/v1/system/version`→rag-go；`/api/v1/admin` 404） |

### 7.4 提交位与 R6 追加

- 提交位：kb-app `64fb884`（main=simon；功能提交 `eb14a8b`，merge 5482185）；agentui 本批为文档提交（见下列表）。
- R6-ENV-09：**未发版**（并入下一列车）。
- R6-ENV-10：`KB_RAG_SHELL_URL` 仍作为 `config.RagShellURL`（ensure-shell）与 `RagAPIBase` 的**可选显式覆盖**键保留在代码中（非门面部署/dev 用）；生产 helm 不再配置。
- R6-ENV-11：二轮后生产 kb-app 出站 rag-go 链路多一跳同 pod 门面回环（127.0.0.1:9380 → rewrite → 9382）；依赖门面 sidecar 在 Pod 内可用（与 memory/dsl 内部通道同前置），`_legacy_auth` 比对值=RagServiceToken（kb-app 出站已带）。
- R6-ENV-12：`kbManagementPathRegex` 管理面 location 与内部 rag 腿顺序：`/kb/internal/rag/` 为前缀 location，不受 `/api/v1` 正则影响（nginx 正则只在前缀之外按序匹配，但 `/intellect-kb/kb/internal/rag/...` 不匹配任何 `^/intellect-kb/api/v1/...` 正则）。

## 8. 评审整改（2027-01-01，REVIEW-phase3-remaining-env-2027-01-01 全闭环）

用户令「根据评审意见修复代码，完善文档」。评审报告 `REVIEW-phase3-remaining-env-2027-01-01.md` §5 逐条记录 13 项（SEC-P3R-01..05、QA-P3R-01..08）处置；本批涉及的环境/门面/基址链相关改动摘要：

- **门面 authGate（SEC-P3R-03）**：`helm/templates/facade-configmap.yaml` 两个正则直通 location（`kbPlatformPathRegex` 平台腿、`kbManagementPathRegex` 管理面腿）补 `{{ $authGate }}`（`_legacy_auth`）；helm 断言脚本 T3 改新口径 + 新增 T3b，现 12/12。
- **租户角色门控（SEC-P3R-01/02/04）**：新增 `internal/tenantrole`（identity_membership 投影，owner/admin；精确租户优先、enabled_upstream 过滤、fail-closed），五个 Phase 3 管理域写面挂 `RequireAdmin`；`connectors` 可见性改用 `tenantrole.IsAdmin`，不再读 `X-Intellect-Role` 头。
- **出站 rag 回环腿自检回落（QA-P3R-01）**：`config.RagAPIBaseFromInternal` + `server` 启动 `internalChannelReady` 自检，失败回落 `KB_RAG_SHELL_URL` → `KB_OFFBOARD_RAG_URL`（与 memory/dsl 同款），日志可见。
- **BFF forceServiceToken 身份头（SEC-P3R-05）**：`intellect-rag-client.ts` `forceServiceToken` 分支除 `Authorization` 外补 `X-Intellect-User/Role/Team/Project/Tenant` + `X-Intellect-Service-Token`（`BFF_RAG_SERVICE_TOKEN` 非空才发）；`proxy.test.ts` 两例断言。
- **nginx 段边界 + 入库回归（QA-P3R-02/07）**：`/api/v1/auth` 改精确+斜杠前缀、补 `= /api/v1/wargame`；新增 `tests/nginx-routes.test.sh`（28 断言，含可选 `nginx -t`）接入 `.github/workflows/bff.yml`。
- **其余 P3（QA-P3R-03/04/05/06/08）**：adminsystem `confMu`+`checkWritable`+stats 102 无 data+日期校验；memory 死检查/注释清理；connectors 频率/超时边界；modelcenter 类型校验 + `DeleteProviderCascade` 事务 + 拆分 `handlers_models.go`/`store_tenant.go`。
- 门禁复跑：kb-app go-gate **rc=0**（首跑两处整改后复跑：identity allowlist + staticcheck）；BFF vitest 1861 PASS rc=0；type-check rc=0；helm 5 套全 PASS；nginx-routes 28/0；门面 nginx -t + 功能路由 10/10。
- 提交位：kb-app `9b02d24`（main=simon）；agentui `3d8b2dc4`（main=simon）+ 文档提交。
- R6 追加：R6-ENV-13 本整改未发版，随下一列车生效；R6-ENV-14 `tenantrole` 依赖 identity 投影（uid 同步器维护），无成员行=403 fail-closed；R6-ENV-15 门面 `_legacy_auth` 与 BFF/kb-app 服务令牌同值前置沿用既有 rag-auth 契约。
