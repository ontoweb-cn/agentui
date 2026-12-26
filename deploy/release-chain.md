# 发版链路 Runbook — tag → Jenkins → Harbor → ArgoCD → 域名

拓扑：**ai.wust.edu.cn 根路径 `/`**（原 `/frontend` 门户下线）。

> ⚠️ **两个实例的品牌必须不同（2026-12-04 事故）**
>
> | 实例 | 形态 | 品牌 | 浏览器标题 |
> |---|---|---|---|
> | `ai.wust.edu.cn/` | 根路径（本 runbook） | **缺省，禁止传 `VITE_BRAND`** | `INTELLECT` |
> | `ai.wust.edu.cn/tgc` | 子路径 `SUBPATH=tgc`（§6） | **必须 `VITE_BRAND=tgc`** | `AI中台` |
>
> 品牌是**构建期**注入（`vite.config.ts` 的 `htmlInjectData` + `src/utils/brand.ts`），
> 运行时改不了。0.5.3 曾在根路径构建里误传 `VITE_BRAND=tgc`，导致两个实例渲染出
> 同一套 UI（标题/校徽/登录页大标题全同）。现在三重拦截：
> ① Jenkins `参数校验` 阶段直接 error（根路径+tgc、子路径缺 tgc 都拒）；
> ② `品牌形态校验` 阶段在推送前检查镜像内 `index.html`；
> ③ 手工构建后用 `scripts/verify-image-brand.sh <image> default|tgc` 自检。


## 1. 发版（Gitee tag，2026-11-22 起自动触发）

```bash
git tag v0.4.8
git push origin v0.4.8
```

触发机制（Gitee 公网无法回调内网 Jenkins，走轮询）：
- `intellect/agentui-release`（Multibranch）：跟踪 **main 分支 + v 语义化 tag**
  （`RegexSCMHeadFilterTrait ^(main|vX.Y.Z)$`），每 5 分钟扫描 Gitee；
  main 构建=纯验证；tag 条目存在但**不会因发现而自动构建**；
- `intellect/agentui-tag-watch`（Pipeline，cron H/2 每 2 分钟；2026-12-26 重建并实测 v0.8.12 自动触发）：
  用 `gitee-token` 凭据 `git ls-remote` 发现新的 `vX.Y.Z` tag → 触发对应 tag 子任务构建；
  已处理的 tag 记入工作区 `handled-tags.txt`（首次运行只建基线，不回溯构建）；
  tag 子任务尚未被 multibranch 索引时触发失败不标记、下轮自动重试（multibranch 每 5 分钟扫描）；
  安全阀：未显式传 `TRIGGER_TAGS` 且待触发 tag 数 >5 时按基线重置不回溯（防旧工作区残留引发积压构建）；
  手动补建：Build with Parameters `TRIGGER_TAGS=vX.Y.Z[,...]`；
- 端到端延迟 ≈ 轮询 + multibranch 扫描间隔之和（通常 2–7 分钟）。

tag 构建自动 `RELEASE=true`，`IMAGE_TAG` 取 tag 去掉 `v` 前缀（`TAG_NAME`）；
手动构建仍用参数 `RELEASE` + `IMAGE_TAG`；非 tag 且未勾 `RELEASE` 只跑验证。
原有的 dev 跟踪任务 `agentui-ci` 已停用（保留历史），如需 dev 分支验证再启用。

镜像：`hub.wust.edu.cn/intellect/agentui:<tag>`，推送凭据 `harbor-agentui-release`。
发版元数据 `deploy/release-metadata.json` 由 Jenkins 归档。

插件 bundle：需要应用页时填 `PLUGIN_BUNDLE_IMAGE` 或 `PLUGIN_BUNDLE_ARTIFACT_URL + SHA256`；
留空为纯宿主镜像。

## 2. 部署（ArgoCD）

一次性：

```bash
kubectl apply -f deploy/argocd/application.yaml
```

日常：镜像 tag 变更二选一：
- 手动：修改 `deploy/k8s/kustomization.yaml` 的 `images.newTag` 并提交；
- 自动：配置 ArgoCD Image Updater 监听 Harbor 仓库。

**顺序要求**：先让 Jenkins 把该 tag 推到 Harbor，再改 `newTag`；否则 ArgoCD 同步会 ImagePullBackOff。

清单包含：
- Deployment/Service（NodePort **31390**，与线上一致）；
- ConfigMap `agentui-config`（SSO/站点配置）；
- PVC `agentui-data`（挂载 `/app/data`，即生产 `dist/index.mjs` 运行时的数据目录）；
- `imagePullSecrets: agentui-pull-secret`；Deployment 使用 `Recreate` 策略避免 RWO 多挂载。

首次接入 PVC 时旧临时盘数据不会迁移：需重跑 `/admin/wizard` 或从旧 Pod 拷贝数据目录（生产为 `/app/data`）。

## 3. 域名与网关

> 待执行的网关切换清单（含配置、验证、回滚、责任边界）见
> [ai-wust-gateway-cutover.md](./ai-wust-gateway-cutover.md)。

外部 nginx（ai.wust.edu.cn 所在网关）引用 [agentui-root.conf](../gateway/agentui-root.conf)：
- 在现有 `ai.wust.edu.cn` 443 server 中新增 `location /`，反代 `<cluster-node-ip>:31390`；
- **只删除**旧门户入口 `location = / { return 301 /frontend/; }` 及 `/frontend/` 相关 location；
- **必须保留并显式路由** `/portal`（hiedu-portal）、`/portal-api` 与 `/portal-oauth2`（hiedu-oauth2-proxy），
  建议交给 ingress-nginx；否则会被 `location /` 吞掉，Portal 表现为返回 AgentUI 的 index.html（2026-11-21 故障）；
- `/auth/`、`/intellect-gateway`、`/intellect-kb`、`/wargame/` 等更具体 location 保持不变；
- 关闭代理缓冲（SSE）、超时 3600s、`client_max_body_size 1024m`。

## 4. Secret（一次性）

```bash
kubectl -n intellect create secret docker-registry agentui-pull-secret \
  --docker-server=hub.wust.edu.cn \
  --docker-username="$HARBOR_USER" --docker-password="$HARBOR_SECRET"

kubectl -n intellect create secret generic agentui-plugin-admin \
  --from-literal=token="$(openssl rand -hex 32)"

# 启用 SSO 时：
kubectl -n intellect create secret generic agentui-sso \
  --from-literal=state-secret="$(openssl rand -base64 48 | tr -d '\n')"
```

## 5. 启用 SSO（v1.4：安装后管理页，不在向导/部署清单中开）

前置（网关侧）：provider `intellect-auth` 启用；IdP 侧 client 已注册，
`redirect_uris` 含 `https://ai.wust.edu.cn/api/bff/auth/oauth/callback`。

步骤：

1. 首装：向导选 **Intellect Enterprise**（网关地址/服务密钥/租户 ID 入库；v1.4 起无 SSO 卡）；
2. 部署配置预置 `BFF_SSO_STATE_SECRET`（≥32 字符静态值；本变量仍是部署级，不走管理页/运行时存储）；
3. 管理员以成员密码登录（SSO 未启用的破窗路径）；
4. 「系统管理 → 统一认证设置」：查看前置状态（四项检测）→ 启用 + 公开来源 `https://ai.wust.edu.cn` + 渠道白名单 → 保存**即时生效**（运行时配置 sso-config.json，逐字段覆盖 env）；
5. 跑冒烟 + 登录页验证（应见 SSO 渠道按钮 + 密码框）。

注意：
- **不要 kubectl edit**：本页是运行时配置（sso-config.json），部署 env 里无需 `BFF_SSO_ENABLED`；
- 启用时后端未绑定会返回非阻断警示，按提示补齐；
- 回滚：关闭开关（即时）或「回落环境变量」。

## 6. 冒烟

```bash
bash scripts/smoke-deploy.sh https://ai.wust.edu.cn
```

Jenkins 发版参数 `SMOKE_URL` 非空时自动执行同一脚本。

## 7. 回滚

- 镜像：把 `kustomization.yaml` 的 `newTag` 改回上一版本（或 ArgoCD 回滚历史版本）；
- SSO：管理页关闭开关（即时生效）；或删除 `sso-config.json` 回落环境变量；
- 数据：PVC 保留，回滚镜像不丢配置。

## 8. 已知受限

- Jenkins/ArgoCD/外部网关均无法从仓库验证，配置项需平台侧核对；
- 首次 ArgoCD 同步建议先关闭 `automated`，确认 PVC/NodePort/镜像拉取无误后再开启；
- Harbor 机器人证书 365 天轮换，轮换后更新 Jenkins 凭据与 `agentui-pull-secret`。

---

## 6. tgc 子路径实例（ai.wust.edu.cn/tgc）

**与根路径实例并存的第二套部署**，完整手册见
`tgc-aihub-backend/deploy/k8s/README.md`。

### 6.1 关键约束：BFF 基址

同域共存时，浏览器请求根 `/api/bff/*` 会打到**根路径实例**的 BFF。
tgc 实例必须把基址换到自己的前缀：

| 层 | 值 |
|---|---|
| 构建参数 | `SUBPATH=tgc`、`VITE_BFF_BASE=/tgc/api/bff` |
| 镜像 | `hub.wust.edu.cn/intellect/agentui-tgc:<tag>`（带 `-tgc` 后缀，不覆盖根路径镜像） |
| 容器内 nginx | `deploy/subpath/default.conf` 的 `location ^~ /${SUBPATH}/api/bff/` |
| 前端代码 | `src/utils/bff-base.ts`（`VITE_BFF_BASE` 缺省 `/api/bff`，现有构建不变） |

### 6.2 构建

Jenkins 任务勾 `RELEASE`，并填：

```
SUBPATH=tgc
VITE_BFF_BASE=/tgc/api/bff
VITE_BRAND=tgc
IMAGE_TAG=<与后端同批次的版本>
```

**品牌**（`VITE_BRAND=tgc`）：

| 项 | 缺省（agentui） | tgc |
|---|---|---|
| logo | `logo-96.png` | `brand/tgc/logo.png`（三峡职大校徽） |
| favicon | `favicon-*.png` | `brand/tgc/favicon-*.png` |
| 登录页大标题（中文） | INTELLECT AGENT HARNESS | 三峡职大AI中台 |
| 登录页大标题（其余语言） | INTELLECT AGENT HARNESS | Sanxia Vocational AI Platform |
| logo 旁文字 | Intellect | AI中台 |
| 浏览器标题 | INTELLECT | AI中台 |

不填 `VITE_BRAND` 时产物与改动前逐字节一致（`brand.test.ts` 与生产构建均已验证）。
品牌资源位于 `public/brand/tgc/`，可被 `public/` 覆盖层替换而不改代码。

子路径形态下 Jenkinsfile 自动：
- 用 `deploy/subpath/Dockerfile`
- 透传三个 build-arg（`SUBPATH`/`VITE_BFF_BASE`/`VITE_BRAND=tgc`，缺一会校验失败）
- 推送到 `${IMAGE_REPO}-${SUBPATH}:${TAG}`

### 品牌形态自检

```bash
# 根路径镜像：必须是缺省品牌
scripts/verify-image-brand.sh hub.wust.edu.cn/intellect/agentui:0.5.4 default
# 子路径镜像：必须是 tgc 品牌
scripts/verify-image-brand.sh hub.wust.edu.cn/intellect/agentui-tgc:0.2.0 tgc
```

判定依据是镜像内 `/usr/share/nginx/html/index.html` 的 `<title>` 与是否引用
`brand/tgc/` 资源——这两项正是本次事故的表现面。Jenkins 的 `品牌形态校验`
阶段在**推送前**跑同一脚本，失败即中断发版（不会产生「镜像已进 Harbor 才发现品牌错」）。

> ⚠️ **两条镜像线共用同一个 `package.json` 版本**（自 v0.2.4 起）。
> `package.json` 的 `version` 跟随 **tgc 产线**（与 tgc-aihub 产品对齐），
> 而根路径门户线仍在 `0.5.x`（镜像 `intellect/agentui:0.5.x`）。
> 因此**发布根路径镜像时必须显式填 `IMAGE_TAG`**（不填会取 `package.json`，
> 打出 `intellect/agentui:0.2.4` 这种串线的 tag）。
> 历史上 `v0.2.0-tgc` 曾 Revert 过「把 0.5.2 改成 0.2.0」——那次是只改版本号、
> 两线又都靠 `package.json` 取 tag 导致串线；现在 tag 触发时 `TAG_NAME` 优先，
> 风险已收敛到「手工构建不填 IMAGE_TAG」。

### 6.3 本地验证（无 Harbor）

```bash
docker build -f deploy/subpath/Dockerfile \
  --build-arg SUBPATH=tgc --build-arg VITE_BFF_BASE=/tgc/api/bff \
  -t agentui-tgc:local .
docker run -d --name tgc-web-test -p 18080:80 agentui-tgc:local
# 前端
curl -sI http://127.0.0.1:18080/tgc/ | head -1          # 期望 200
# 子路径 BFF（未配后端时应非 404）
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:18080/tgc/api/bff/features
```

### 6.4 回滚

`tgc-web` 与 `tgc-aihub-backend` 独立回滚，互不影响：

```bash
# 在 tgc-aihub-backend 仓
bash deploy/scripts/rollback.sh --to-web <上一版 tag>
```
