# 交接：系统服务认证与身份模型收口（集群部署）

- 日期：2026-12-07
- 交接对象：具备集群访问权限的机器/同学
- 上游方案：[system-services-auth-audit-and-plan-2026-12-07.md](./system-services-auth-audit-and-plan-2026-12-07.md)
- 九步交付报告：[REPORT-system-services-2026-12-07.md](../tests/e2e-tests/reports/REPORT-system-services-2026-12-07.md)
- 用户手册：[system-services-manual.md](./system-services-manual.md)

> 目标：把「kb 组统一为 kb-app 身份」「aidevops 接入 uid 断言」「BFF 注册表能力校验/健康语义」在现网完成部署与验收。
> 代码已完成并在本机验证，且已完成一轮质量与安全评审（CR1–CR6 全部修复）；**全部改动未提交、未推送、未部署**。

---

## 1. 当前进度

| 项 | 状态 | 证据 |
|---|---|---|
| kb 组注册表基线（仅 kb-app 启用） | 本地已落地，生产待应用 | 本机 `/applications/services` 数据文件 |
| BFF 能力校验（aud 白名单） | 已完成 | 路由单测 19/19 |
| 健康语义（healthy/reachable/unhealthy） | 已完成 | 单测 + 前端文案 |
| 配置变更审计 | 已完成 | update/enable/disable 结构化日志 |
| 安全评审修复（CR1–CR6） | 已完成 | BFF 1645 用例、aidevops 62/62 |
| signer `AUD_MAP` → kb-app | 补丁已写，未部署 | `intellect-uid/deploy/k8s/configmap.yaml` |
| signer 白名单 +aidevops | 补丁已写，未部署 | 同上 |
| aidevops uid 断言验签 | 代码完成，未部署 | `test_bearer_auth.py` 62/62 |
| `UID_SIGNER_EXCHANGE_SECRET` | 未注入 | 需运维 |
| 生产 BFF 白名单 | 已内置 aidevops，无需额外配置 | 代码默认值 |
| UI 回归与截图 | 受限 | 无登录测试账号/外部浏览器工具 |

---

## 2. 代码变更清单（未提交）

### agentui（`/Users/simon/workspace/agentui`）

已修改：

- `bff/src/routes/system-services.ts`：PUT/enable 增加 aud 白名单校验；健康三态；配置变更审计；本地覆盖仅限本地信号
- `bff/src/services/system-services-audit.ts`（新增）：审计事件类型与日志 sink
- `bff/src/routes/system-services.test.ts`：19 条用例（能力校验、生产防护、默认白名单、审计）
- `bff/src/routes/proxy.ts`：断言 aud 默认值 `rag` → `kb-app`
- `src/services/system-services.ts`：`SystemServiceHealthStatus` 增加 `reachable`
- `src/ee/features/applications/locales/zh.ts`、`en.ts`：新增 `health.reachable`
- `bff/.env.example`：新增 `UID_SIGNER_ALLOWED_AUDIENCES` 说明；`BFF_UID_ASSERTION_AUD_RAG=kb-app`
- `deploy/k8s/agentui-config.yaml`：`BFF_UID_ASSERTION_AUD_RAG` 改为 `kb-app`

未跟踪（新增）：

- `docs/system-services-auth-audit-and-plan-2026-12-07.md`
- `docs/system-services-manual.md`
- `tests/e2e-tests/outline/system-services-research.md`
- `tests/e2e-tests/outline/system-services-manual-code-diff.md`
- `tests/e2e-tests/outline/system-services.md`
- `tests/e2e-tests/cases/system-services/`（6 个用例文件）
- `tests/e2e-tests/results/system-services/2026-12-07/execution-record.md`
- `tests/e2e-tests/spec/system-services-spec.md`
- `tests/e2e-tests/reports/REPORT-system-services-2026-12-07.md`

本地配置（gitignored，不随仓库走）：

- `bff/data/system-services.json`：目标基线（仅 kb-app 启用）
- `bff/.env`：本地 SSO/服务配置，**不要复制到集群**

### intellect-uid（`/Users/simon/workspace/intellect-uid`）

- `deploy/k8s/configmap.yaml`
  - `UID_ASSERT_AUD_MAP: "/intellect-kb=kb-app,/dev-intellect-kb=kb-app"`
  - `UID_SIGNER_ALLOWED_AUDIENCES: "uid,rag,team,kb-app,dsl,mem,aistack,aidevops"`
- 注意：工作区另有他人改动 `tests/e2e-tests/unified-app-access/reports/HANDOVER-2026-12-07.md` 与 `.DS_Store`，**不要一起提交**。

### intellect-kb-app（`/Users/simon/workspace/intellect-kb-app`）

- `helm/values-aiwust.yaml`：仅注释修正（aud 由 rag → kb-app）。
- 运行参数无需修改：kb-app 代码默认 `uidAssertionAudience = "kb-app"`，且 aiwust 的 `uidAssertion` 仍为注释态（关闭覆盖）。

### intellect-aidevops（`/Users/simon/workspace/intellect-aidevops`）

- `myapp/kernel/security/bearer_auth.py`：新增 EdDSA/JWKS uid 断言分支；未知 kid 负缓存 + 刷新限频
- `myapp/tests/test_bearer_auth.py`：新增 13 个用例
- `install/docker/config.py`、`install/kubernetes/cube/overlays/config/config.py`：新增 4 个 env 键；leeway 改为容错解析（非法值回落 60s）
- 新增环境变量：
  - `AIDEVOPS_UID_JWKS_URL`（空=关闭）
  - `AIDEVOPS_UID_ASSERT_ISS`（默认 `https://ai.wust.edu.cn/uid-assertion`）
  - `AIDEVOPS_UID_ASSERT_AUD`（默认 `aidevops`）
  - `AIDEVOPS_UID_ASSERT_LEEWAY_SECONDS`（默认 60）

回归基线（2026-12-07）：BFF **95 文件 / 1645 用例**、前端 Jest **6/6**、aidevops **62/62**；`tsc --noEmit`、`py_compile`、生产构建均通过。

---

## 3. 代码转移方式（二选一）

### 方式 A：补丁 + 新增文件打包（不改远端历史）

```bash
# 每仓导出 diff（新增文件先 git add -N，否则 patch 不含新文件）
cd /Users/simon/workspace/agentui
git add -N bff/src/services/system-services-audit.ts
git diff > /tmp/agentui-system-services.patch
cd /Users/simon/workspace/intellect-uid && git diff -- deploy/k8s/configmap.yaml > /tmp/uid-aud-map.patch
cd /Users/simon/workspace/intellect-kb-app && git diff -- helm/values-aiwust.yaml > /tmp/kb-app-values.patch
cd /Users/simon/workspace/intellect-aidevops && git diff > /tmp/aidevops-uid-assertion.patch

# agentui 未跟踪文档/用例单独打包
cd /Users/simon/workspace/agentui && tar -czf /tmp/agentui-system-services-docs.tgz \
  docs/system-services-auth-audit-and-plan-2026-12-07.md \
  docs/system-services-manual.md \
  docs/HANDOVER-system-services-cluster-2026-12-07.md \
  tests/e2e-tests/outline/system-services-*.md \
  tests/e2e-tests/cases/system-services \
  tests/e2e-tests/spec/system-services-spec.md \
  tests/e2e-tests/results/system-services/2026-12-07 \
  tests/e2e-tests/reports/REPORT-system-services-2026-12-07.md
```

目标机：`git apply` 补丁、解包文档；先跑各仓测试再构建。
> `git add -N` 仅标记 intent-to-add 以便 diff 包含新文件；不想改索引时，可直接把 `bff/src/services/system-services-audit.ts` 单独拷到目标机。

### 方式 B：提交并推送（需用户授权）

按仓库分别提交（**排除** `.DS_Store`、`bff/.env`、`bff/data/`、`token-vault*`），推送后走 Jenkins/ArgoCD。

---

## 4. 部署步骤（目标机）

### 4.0 前置检查

```bash
kubectl config current-context
kubectl -n intellect get deploy uid-signer agentui aihub 2>/dev/null
helm version
```

凭据位置（只读，不要把值写入仓库）：

- ArgoCD：`~/.config/argocd/config`（`cs2.wust.edu.cn`，admin token；无 CLI 时用 REST）
- Jenkins：`~/.jenkins-cli.conf`
- Harbor：`~/.docker/config.json`、`~/.config/agentui/harbor-robots/robot-wargame.env`
- Gitee：`~/.gitee-cli.conf`

### 4.1 注入 signer exchange 密钥（P0）

1. 找到 uid-signer 读取 `UID_SIGNER_EXCHANGE_SECRET` 的 Secret/Deployment（`kubectl -n intellect get deploy uid-signer -o yaml`）。
2. 在对应 Secret 中新增键（值与 AgentUI 侧一致），滚动重启：

```bash
kubectl -n intellect rollout restart deploy/uid-signer
kubectl -n intellect rollout status deploy/uid-signer
```

验收：

```bash
# 合法 aud → 200
curl -s -o /dev/null -w "%{http_code}\n" -X POST \
  https://ai.wust.edu.cn/uid-assertion/api/token/exchange \
  -H "Authorization: Bearer $UID_SIGNER_EXCHANGE_SECRET" \
  -H 'Content-Type: application/json' -d '{"aud":"kb-app"}'
# 未带密钥 → 404；非法 aud → 400
```

> AgentUI 侧 `deploy/k8s/agentui-config.yaml` 已声明 `UID_SIGNER_EXCHANGE_URL`；Secret 需另注入，ConfigMap 中不写值。

### 4.2 部署 signer 配置（P0，与 4.3 同窗口）

```bash
cd intellect-uid
kubectl -n intellect apply -f deploy/k8s/configmap.yaml   # 或走 ArgoCD 应用
kubectl -n intellect rollout restart deploy/uid-signer
kubectl -n intellect rollout status deploy/uid-signer
```

确认生效值：

```bash
kubectl -n intellect get cm <signer-configmap> -o jsonpath='{.data.UID_ASSERT_AUD_MAP}'
# 期望 /intellect-kb=kb-app,/dev-intellect-kb=kb-app
kubectl -n intellect get cm <signer-configmap> -o jsonpath='{.data.UID_SIGNER_ALLOWED_AUDIENCES}'
# 期望含 aidevops
```

### 4.3 部署 aidevops 新版本（P0）

构建并发布镜像后，在 Deployment 注入：

```ini
AIDEVOPS_UID_JWKS_URL=https://ai.wust.edu.cn/uid-assertion/.well-known/jwks.json
AIDEVOPS_UID_ASSERT_ISS=https://ai.wust.edu.cn/uid-assertion
AIDEVOPS_UID_ASSERT_AUD=aidevops
AIDEVOPS_UID_ASSERT_LEEWAY_SECONDS=60
```

```bash
kubectl -n intellect rollout status deploy/<aidevops-deploy>
```

验收：

- 用 signer 换取 aud=aidevops 断言 → 调 aidevops API → 200
- aud=uid 的断言 → 401
- 已停用用户 → 403

前置：用户需预开通绑定（`ab_user.uid_subject = sub` 或 `username = sub`），否则一律 401。

### 4.4 部署 BFF / AgentUI（P0）

1. `UID_SIGNER_ALLOWED_AUDIENCES` 可不配置：BFF 默认白名单已包含 `aidevops`（2026-12-07 评审修复）。如需覆盖，再在 `deploy/k8s/agentui-config.yaml` 显式设置。
2. 已无需额外配置 `BFF_UID_ASSERTION_AUD_RAG`：代码默认值与部署清单均为 `kb-app`，与 signer 的 kb 收口一致。
3. 构建镜像 → 推送 Harbor → 更新 `deploy/k8s/kustomization.yaml newTag` → ArgoCD 同步或 `kubectl apply -k`。
4. 验收：`GET /health` 200；登录后 `GET /api/bff/features` 正常；`/applications/services` 可见。

### 4.5 应用生产注册表基线（P0）

生产数据文件在 PVC：`agentui-data` → 容器内 `/app/data/system-services.json`（[agentui.yaml](../deploy/k8s/agentui.yaml) L144-147）。

**推荐**：用管理员账号在 `/applications/services` 页面按基线调整：

- team：启用，aud=team
- kb-app：启用，base=`https://ai.wust.edu.cn/intellect-kb`，aud=kb-app
- rag / dsl / mem：停用，aud=kb-app
- aistack：启用，aud=aistack
- aidevops：接入完成后启用，authMode=uid_assertion，aud=aidevops（未完成前保持停用）

备选（需谨慎并备份）：

```bash
kubectl -n intellect exec deploy/agentui -- cat /app/data/system-services.json > /tmp/system-services.bak.json
kubectl -n intellect cp /tmp/system-services.json <pod>:/app/data/system-services.json
kubectl -n intellect rollout restart deploy/agentui
```

> 文件写入后必须重启 BFF；`tsx watch` 只监听 `src/`，生产为编译产物，重启才会重新加载。

---

## 5. 回归验收清单

| # | 检查 | 期望 |
|---|---|---|
| 1 | signer exchange aud=kb-app | 200 |
| 2 | signer exchange aud=rag（保留白名单时） | 200；若后续移除则 400 |
| 3 | signer exchange 无密钥 | 404 |
| 4 | kb-app 收 aud=kb-app 断言 | 200 |
| 5 | kb-app 收 aud=rag 断言 | 401 |
| 6 | aidevops aud=aidevops | 200 |
| 7 | aidevops aud=uid | 401 |
| 8 | BFF 保存 aidevops + uid_assertion | 允许（白名单已含） |
| 9 | BFF 保存非法 aud | 400 |
| 10 | 健康徽章 3xx/4xx | 「可达（能力未验证）」 |
| 11 | 生产注册表 | 仅 kb-app 启用（kb 组） |
| 12 | 修改任一服务配置后 | BFF 输出 `[system-services][audit]` 单行 JSON，含 action/serviceId/actor/fields |

UI 用例（16 例）见 `tests/e2e-tests/cases/system-services/`；当前无登录测试账号，需人工或具备登录态的外部浏览器执行并截图到 `results/system-services/2026-12-07/`。

---

## 6. 回滚

| 变更 | 回滚 | 影响 |
|---|---|---|
| signer `AUD_MAP` → kb-app | 改回 `rag`（与 kb-app 同窗口） | 回到现状 |
| signer 白名单 +aidevops | 移除该值 | aidevops 接入失效，其余不变 |
| BFF `UID_SIGNER_ALLOWED_AUDIENCES` | 若曾显式配置覆盖，移除该 env 并重启 | 恢复默认白名单（已含 aidevops） |
| BFF 断言 aud | `BFF_UID_ASSERTION_AUD_RAG` 改回 `rag` | 仅影响 passthrough 场景 |
| 配置审计 | 无需回滚 | 仅新增日志 |
| BFF 注册表 | 恢复备份 `/tmp/system-services.bak.json` 并重启 | 配置回退 |
| aidevops 新版 | 回滚镜像 tag，移除 `AIDEVOPS_UID_*` | 回到仅 IdP 认证 |
| exchange 密钥 | 移除 Secret 并重启 signer | exchange 恢复 404 |

---

## 7. 风险与注意事项

1. **同窗口**：signer AUD_MAP 与 kb-app 验签 aud 必须同时生效；kb-app 当前默认就是 `kb-app`，所以只需切 signer，但发布瞬间仍可能出现短暂 401，需观察 30 分钟。
2. **BFF 白名单**：默认值已含 `aidevops`，只需确认未用环境变量覆盖成旧列表。
3. **aidevops JWKS**：未知 kid 走 30s 负缓存且每 URL 60s 最多强制刷新一次，不再逐请求打 JWKS；signer 换钥后新 kid 最迟 60s 生效。JWKS 本身不可用时首次拉取最多阻塞 5s 后 401。
4. **用户绑定**：uid sub 未预开通 → 401，不是缺陷。
5. **rag/dsl/mem 白名单**：当前保留以兼容潜在内部调用方；确认无调用后再移除。
6. **AIHub/门户**：不属于本次部署范围。`AIHUB_BFF_ASSERT_PRIVATE_KEY_PEM` 为空时「资源」菜单不会出现；门户需 uid 私钥与 IdP 回调登记。
7. **不要提交**：`bff/.env`、`bff/data/`、`token-vault*`、`vault-key.txt`、`.DS_Store`。
8. **本地覆盖开关**：`BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1` 仅在本机且 `NODE_ENV=development` 或 `BFF_PUBLIC_ORIGIN` 为 localhost/127.0.0.1 时生效；仍绝不能进集群。

---

## 8. 产物索引

| 类型 | 路径 |
|---|---|
| 方案/审计 | `agentui/docs/system-services-auth-audit-and-plan-2026-12-07.md` |
| 用户手册 | `agentui/docs/system-services-manual.md` |
| 调研/差异 | `agentui/tests/e2e-tests/outline/system-services-{research,manual-code-diff}.md` |
| 大纲/用例 | `agentui/tests/e2e-tests/outline/system-services.md`、`cases/system-services/` |
| Spec | `agentui/tests/e2e-tests/spec/system-services-spec.md` |
| 执行记录 | `agentui/tests/e2e-tests/results/system-services/2026-12-07/execution-record.md` |
| 报告 | `agentui/tests/e2e-tests/reports/REPORT-system-services-2026-12-07.md` |
| 本地手册（连现网） | `agentui/docs/local-dev-ai-wust.md` |

---

## 9. 交接后第一件事

按 §4.0 确认集群上下文，然后依次执行 §4.1 → §4.2+§4.3（同窗口）→ §4.4 → §4.5，最后按 §5 全量验收并回填执行记录。

---

## 10. 代码评审修复记录（2026-12-07）

| 编号 | 问题 | 修复 | 影响面 |
|---|---|---|---|
| CR-1 | 本地管理员覆盖仅靠 `NODE_ENV !== 'production'`，生产镜像未设该变量 | 增加本地信号：`NODE_ENV=development` 或 `BFF_PUBLIC_ORIGIN` 为 localhost/127.0.0.1 | BFF 路由；新增 2 条测试 |
| CR-2 | uid 断言未知 kid 每次强制刷新 JWKS，可被伪造 token 放大 | 缓存键查找 + 30s kid 负缓存 + 每 URL 60s 最多一次刷新；日志降级 | aidevops 鉴权；新增 2 条测试 |
| CR-3 | BFF 默认 aud 白名单缺 `aidevops`，与 signer 不一致 | 默认白名单补齐 | BFF 路由；新增 1 条测试 |
| CR-4 | `AIDEVOPS_UID_ASSERT_LEEWAY_SECONDS` 非法值导致启动失败 | 两个 config.py 容错解析，回落 60s | aidevops 启动 |
| CR-5 | `BFF_UID_ASSERTION_AUD_RAG` 仍为 `rag` | 代码默认值、部署清单、`.env.example` 统一 `kb-app` | BFF passthrough |
| CR-6 | 配置变更无审计 | 新增审计 sink，记录 update/enable/disable、操作者、字段名（不含值） | BFF 路由；新增 1 条测试 |

回归：BFF **1645** 用例、aidevops **62/62**、`tsc --noEmit`、`py_compile` 全部通过。评审详情见报告 §7。
