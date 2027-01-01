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
