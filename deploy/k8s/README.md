# k8s 部署(agentui + 运行时插件)

镜像:内网制品库 `hub.wust.edu.cn`(Harbor)。镜像内含 nginx + Node BFF
同容器(`docker-entrypoint.sh`),插件 bundle 烤入镜像并在启动时自动安装
(#2b 方案 B)。

> **网关化拓扑部署**(三后端经 ai.wust.edu.cn,2026-10-14 决策)的执行手册、
> egress/前缀预检与验收清单:见 [cluster-rollout.md](./cluster-rollout.md) §2;
> manifest env 已更新为全 URL 上游(`RAG_*_UPSTREAM`/`WARGAME_UPSTREAM`)。

## 前置

1. 构建含插件的镜像(发版机,手动):

   ```bash
   # 1) 在 cognitive-wargame 仓发布插件 bundle 镜像(职责归 wargame 仓,2026-10-15):
   #    cd ../cognitive-wargame && scripts/build-plugin-bundle-image.sh --tag <ref> --push
   # 2) 构建并推送 agentui(解包 bundle 进构建上下文,机制不变):
   #    或直接触发 agentui-ci 参数化发版(PLUGIN_BUNDLE_IMAGE=<上一步镜像>)
   docker pull hub.wust.edu.cn/intellect/wargame-plugin-bundle:<ref>
   cid=$(docker create hub.wust.edu.cn/intellect/wargame-plugin-bundle:<ref>) \
     && mkdir -p deploy/plugin-bundles \
     && docker cp "$cid":/opt/bundled-plugins/. deploy/plugin-bundles/ && docker rm "$cid"
   docker build -t hub.wust.edu.cn/intellect/agentui:0.4.3 .
   docker push hub.wust.edu.cn/intellect/agentui:0.4.3
   ```

   不跑第 1 步则构建出「纯宿主」镜像(无插件,应用页为空)。

2. 准备 Secret(一次性;token 须强随机,与镜像内 entrypoint 使用的相同):

   ```bash
   kubectl -n <ns> create secret generic agentui-plugin-admin \
     --from-literal=token="$(openssl rand -hex 32)"
   ```

2b. 门户（intellect-uid）断言密钥 Secret（能力开启前必须完成；清单中为 `optional: true`，缺失时能力保持 false）：

   ```bash
   # 必须在宿主与服务所在命名空间同时写入一对密钥：
   #   agentui-uid-assertion（kid + 私钥） ↔ uid-bff-assertion（UID_AUTH_PUBLIC_KEYS）
   # 用 intellect-uid 仓脚本一次性生成并滚动重启（幂等；已存在时复用）：
   bash ../intellect-uid/deploy/k8s/provision-agentui-assertion.sh
   # 等价手工命令：
   #   openssl genpkey -algorithm ED25519 -out /tmp/bff.pem
   #   PUB=$(openssl pkey -in /tmp/bff.pem -pubout -outform DER | tail -c 32 | base64 | tr -d '\n')
   #   kubectl -n <ns> create secret generic agentui-uid-assertion \
   #     --from-literal=kid='bff-1' --from-file=private-key-pem=/tmp/bff.pem
   #   kubectl -n <ns> create secret generic uid-bff-assertion \
   #     --from-literal=UID_AUTH_PUBLIC_KEYS="bff-1:$PUB"
   ```

   开启能力：`INTELLECT_UID_ENABLED` 缺省即为 `'true'`，确认其未被改为 `'false'`
   并完成上述两处 Secret；同时确认 `UID_BASE_URL` 指向集群内 intellect-uid Service
   （清单使用 uid 仓实际 Service 名 `http://uid.intellect.svc.cluster.local:8099`）。
   断言 `iss/aud` 已显式对齐 uid 的 `UID_AUTH_ISSUER` / `UID_AUTH_AUDIENCE`
   （`https://ai.wust.edu.cn/uid-assertion` / `uid`）；不一致时 uid 以
   `invalid assertion` 拒绝，门户全部 401。改完 Secret/env 后必须重启 Pod
   （BFF 对 features 与 PEM 做进程内缓存）。

   **密钥独立（4.4.11 整改）**：BFF 只自签 aud=uid 的断言（`/uid` 代理与
   `uid-inject` 在位探测），必须使用独立密钥对（kid 形如 `bff-*`），**严禁**
   拷贝 `uid-signer` 的 `UID_ASSERT_PRIVATE_KEY_PEM` 到 `agentui-uid-assertion`；
   kb-app 等面由 BFF 经 `uid-signer /api/token/exchange` 换取，不走这把私钥。
   轮换 uid-signer（`rotate-signer-key.sh`）不会更新本密钥，二者独立管理。
   若 uid 的 `UID_AUTH_PUBLIC_KEYS` 缺 BFF 当前 kid，uid 审计日志
   `auth.reject ... unknown assertion key`、BFF `/uid/*` 透传 401，门户页报
   「未登录或会话已失效」（实际会话有效）。补配/轮换：
   `KID=bff-2 ROTATE=1 bash ../intellect-uid/deploy/k8s/provision-agentui-assertion.sh`
   （脚本会合并写入新公钥并滚动重启 agentui 与 uid）。

2c. AI DevOps 服务账号 Secret（评估任务 / 数据标注能力开启前必须完成；`agentui.yaml` 中为 `optional: true`）：

   生产 aidevops 已关闭本地口令登录（`/devops/login/` POST 会 302 到 IdP），BFF 必须用
   Casdoor `ai-devops-service` 应用的 `client_credentials` 换 Bearer。**密钥只写 Secret**，
   不入库、不入镜像、不写 ConfigMap：

   ```bash
   kubectl -n <ns> patch secret agentui-secrets --type merge \
     -p "{\"data\":{\"AIDEVOPS_CLIENT_SECRET\":\"$(printf '%s' '<casdoor-client-secret>' | base64 -w0)\"}}"
   ```

   非敏感项已在 `agentui-config.yaml` 声明：`AIDEVOPS_ENABLED`、`AIDEVOPS_BASE_URL`
   （生产 `https://ai.wust.edu.cn/devops`，必须带 `/devops` 前缀）、`AIDEVOPS_CLIENT_ID`
   （`ia-ai-devops-service`）、`AIDEVOPS_ALLOW_WRITE`。
   Secret/ConfigMap 通过 `envFrom` 注入，改完必须重启 Pod 才生效。
   未配置时评估页展示「评估服务暂不可用」并给出 aidevops 外链兜底。

3. 镜像拉取凭证（**必需**，清单已启用 `imagePullSecrets`）：已建最小权限机器人
   `robot$intellect+agentui-pull`(仅 pull,密钥在发版机
   `~/.config/agentui/harbor-robots/agentui-pull.env`,600 权限):

   ```bash
   source ~/.config/agentui/harbor-robots/agentui-pull.env
   kubectl -n <ns> create secret docker-registry agentui-pull-secret \
     --docker-server=hub.wust.edu.cn \
     --docker-username="$HARBOR_USER" --docker-password="$HARBOR_SECRET"
   ```

   发版/CI 用 `robot$intellect+agentui-release`(push+pull,365 天需轮换),
   密钥同目录 agentui-release.env;**机器人密钥不入仓库**。
   注意:机器人用户名含 `$`,env 文件里**必须加单引号**
   (`HARBOR_USER='robot$intellect+agentui-release'`),否则 source 时
   `$intellect` 被当作 shell 变量展开吞掉 → 认证降级 401
   (2026-10-13 发版实测踩坑,两个 env 文件已修正)。
   发版推送遇本机 Docker daemon EOF 时,用 skopeo 通道:
   `skopeo copy --dest-creds "$HARBOR_USER:$HARBOR_SECRET" docker-daemon:<img> docker://<img>`。

## 部署/更新

**主路径：ArgoCD**（见 `deploy/argocd/application.yaml` 与 `deploy/release-chain.md`）：

```bash
kubectl apply -f deploy/argocd/application.yaml
# 镜像升级：改 deploy/k8s/kustomization.yaml 的 images.newTag 并提交
```

手动兜底（不推荐用于日常）：

```bash
# 按环境修改 deployment.yaml 中的镜像 tag 与 WARGAME_HOST 后:
kubectl apply -f deploy/k8s/
```

更新发版 = 换镜像 tag 重新 apply;插件版本随镜像 tag 锁定,回滚即回滚镜像。
数据目录已通过 PVC `agentui-data` 挂载到 `/app/data`（生产 `dist/index.mjs` 运行时路径），
首次接入需重跑 `/admin/wizard` 或从旧 Pod 拷贝数据。

## 变量说明

| 变量 | 说明 |
|---|---|
| `WARGAME_HOST/WARGAME_PORT` | wargamesrv 地址(k8s 内为 Service 名/跨集群为 LB 地址),nginx REST 通道与 BFF 插件代理共用 |
| `BFF_PLUGIN_BACKEND_OVERRIDES` | 插件代理 target 覆盖,install 时应用并重过 SSRF 白名单 |
| `BFF_PLUGIN_INSTALL_TOKEN` | 插件安装 token(Secret 注入);BFF 本身绑定容器内回环 |
| `BFF_PLUGIN_INSTALL_SOURCES` | 安装来源开关(默认 `local,zip`,zip 上传通道 2026-10-21 起默认启用;设 `local` 收回) |
| `INTELLECT_UID_ENABLED` | 门户（intellect-uid）能力总闸，默认 `true`（未设置亦视为开启，清单已显式写出）；开关开启且 uid 断言配置完整时，一级菜单「门户」出现，`/api/bff/uid/*` 可用；置 `false` 可临时下线 |
| `UID_AUTH_MODE` / `UID_BASE_URL` | 断言代理模式（仅 `gateway`）与 uid API 基址（清单使用 uid 仓实际 Service 名 `http://uid.intellect.svc.cluster.local:8099`） |
| `UID_SERVICE_TOKEN` | `/api/bff/service-health` 调 uid `/api/system/services` 的 `X-UID-Service-Token`（Secret `uid-service-token` 的 `token` 键，与 intellect-uid 共用）；缺失时健康源降级为 `source_available=false`（仅监控缺口，不阻塞页面） |
| `UID_BFF_ASSERT_ISS` / `UID_BFF_ASSERT_AUD` | 自签断言的 iss/aud，必须等于 uid 的 `UID_AUTH_ISSUER` / `UID_AUTH_AUDIENCE`（清单：`https://ai.wust.edu.cn/uid-assertion` / `uid`） |
| `UID_ASSERT_ORG_CODE` | 断言组织编码，默认 `wust`，须与 uid 侧组织一致 |
| `UID_TIMEOUT_MS` | 上游请求超时（毫秒，1000-120000，默认 15000） |
| `UID_TENANT_ORG_MAP` | 租户（`X-Backend-Id`）→ 组织编码映射，格式 `tenant=org[,tenant=org]`；为空时仅允许默认租户（空/`0`），多租户部署必须配置 |
| `UID_BFF_ASSERT_KID` / `UID_BFF_ASSERT_PRIVATE_KEY_PEM` | 断言 kid 与 Ed25519 私钥（PKCS#8 PEM），须与 uid 的 `uid-bff-assertion`/`UID_AUTH_PUBLIC_KEYS` 配对；必须是独立 `bff-*` 密钥对，不得复用 uid-signer 私钥（4.4.11） |
| `agentui-uid-assertion` Secret | `kid` + `private-key-pem`；私钥不得入库/入镜像/入日志。公钥侧由 uid 的 `uid-bff-assertion` 承载 |
| `AIDEVOPS_ENABLED` / `AIDEVOPS_BASE_URL` | aidevops 能力总闸与门户基址；生产 `https://ai.wust.edu.cn/devops`（必须带 `/devops` 前缀）。关闭时 `/api/bff/aidevops/*` 返回 503 `AIDEVOPS_DISABLED` |
| `AIDEVOPS_CLIENT_ID` / `agentui-secrets.AIDEVOPS_CLIENT_SECRET` | Casdoor `ai-devops-service` 应用（`client_credentials`）的服务账号；BFF 换 Bearer 后访问上游，令牌缓存 2h。用户名口令仅联调兜底（生产 aidevops 已关闭本地登录） |
| `AIDEVOPS_ALLOW_WRITE` | 写操作（创建/启停评估任务、数据集写）fail-closed 开关；开启后仍需企业版 admin/owner/teamAdmin 角色校验 |
| `AIDEVOPS_AUTH_MODE` | 身份模式：`service`（缺省，共享服务账号）/`auto`/`user`（uid 断言透传，未实现）。见 `docs/aidevops-user-token-passthrough-design.md` |

- BFF → uid 建议使用 https/mTLS；若沿用集群内 `http://`，必须用 NetworkPolicy 限制仅 BFF Pod 可访问 uid Service，避免断言与 PII 明文暴露。

## BFF 数据目录（PVC）运行时配置：harness-backends.json

BFF 的后端注册表 `/app/data/harness-backends.json` 是 **PVC 运行时文件**：镜像不携带默认副本，
`JSONFileHarnessStore.load()` 在文件缺失时空列表启动（bff/src/services/harness-store.ts），生产首次配置由
运维写入（2026-12-05 起，`bff-tenants.json` 把默认租户 0 绑到 backend `endpoint` → `ragBackendId: endpoint-rag`）。
**不在 Git ≠ 不需要版本管理**——本目录的 `harness-backends.prod.reference.json` 是生产注册表的权威参考副本。

- `/proxy/v1/*` 中未被 `RAG_GO_RULES` 命中的前缀（tenants/providers/chat-channels/mcp/servers/files 等）
  以上表中 `ragBackendId` 指向的 RAG 后端 `endpoint` 为上游；命中规则的前缀（system/models/datasets/chats/
  connectors/users）直连 rag-go，与该文件无关。endpoint 指向不可达地址时表现为 BFF 日志
  `[proxy] ERROR … - fetch failed (Xms)` + 对外 502。
- **事故记录（2026-12-11）**：kb-suite ns 迁移（intellect-rag → intellect，旧 ns 删除）后，该文件仍指
  `http://intellect-rag.intellect-rag.svc.cluster.local/intellect-kb`（旧 ns FQDN，NXDOMAIN），全日
  tenants/providers 等路由 502。当日晚修复为
  `http://intellect-rag.intellect.svc.cluster.local/intellect-kb`（参考文件即修复后内容，revision 已 +1）。
- **PVC 重建 / 换盘 / 新环境部署时**，必须按参考文件重放该文件（`kubectl exec <agentui-pod> -- sh -c
  'cat > /app/data/harness-backends.json'` 后重启 Pod 加载），并核对 `endpoint` 的 ns 与当前部署一致。
  管理界面（/admin/harness-backends）的后续修改仍以 PVC 文件为准，参考文件仅作灾备基线——所以不采用
  initContainer 自动播种（会覆盖运维通过管理界面写入的后续变更）。
- 修改该文件后需重启 agentui Pod 才会加载（store 仅启动时 load 一次）。

## 注意

- BFF 默认绑定 127.0.0.1(容器内 nginx 可达),**不要**在 k8s 中设置
  `BFF_HOST=0.0.0.0` 除非同时给 BFF 端口加上 NetworkPolicy/鉴权;
- 插件安装数据在容器临时目录,镜像版本即插件版本(无状态,滚动更新安全);
- intellect-rag / wargamesrv / PG / Redis 由各自部署提供,本 manifests
  仅覆盖 agentui 本体。
