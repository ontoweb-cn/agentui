# aidevops 用户级令牌透传 — 设计与评估

> 状态：实施中（2026-12-25 已在 AgentUI 分支 `feature/aidevops-plugin-path2-auth` 落地 `/aidevops/*` 与插件代理 `/plugins/ai-devops/proxy/*` 的用户 uid 断言注入；生产灰度/部署待变更窗口）
> 范围：AgentUI「开发 → 深度学习 → 模型微调 → 评估任务」及其它经 BFF 访问 aidevops 门户的能力
> 目标：把助手类任务从「共享服务账号」升级为「真实用户身份」，使任务归属、审计与项目权限与登录用户一致。

## 1. 背景

评估任务已从 aidevops 门户迁移到 AgentUI 原生页（`/data/ml/evaluation`），数据经
BFF `/api/bff/aidevops/api/v1/portal/*` 转发。当前 BFF 用 **M2M 服务账号**
（Casdoor `client_credentials`，`client_id=ia-ai-devops-service`）访问上游，带来两个问题：

1. **归属失真**：所有任务的 `creator` 恒为 `ai-devops-service`，无法按人审计；
2. **权限放大**：门户 `context.is_admin=true`，任何能进入页面的用户都以平台管理员身份操作，
   BFF 侧只能额外用「企业版 admin/owner/teamAdmin」兜底，粒度远粗于 aidevops 的项目成员模型。

## 2. 可复用资产（均已核实）

| 能力 | 位置 | 现状 |
|---|---|---|
| 每用户 IdP token 存储（AES-256-GCM，0600） | AgentUI `bff/src/services/idp-token-store.ts` | 已启用（`BFF_IDP_PASSTHROUGH_ENABLED`） |
| 按用户换取目标 aud 断言（RFC 8693 风格） | `bff/src/services/uid-assertion-exchange.ts`（`resolveUidAssertion(sessionKey, aud)`） | 已实现，含刷新、30s 提前过期、失败负缓存与 fail-closed |
| 会话键 | cookie `bff_idp_session`（`IDP_SESSION_COOKIE`） | 已下发 |
| uid-signer 交换服务 | 集群内 `uid-signer.intellect.svc:8080/api/token/exchange` | 已部署；`UID_SIGNER_ALLOWED_AUDIENCES` **已包含 `aidevops`** |
| 公钥集 | `https://ai.wust.edu.cn/uid-assertion/.well-known/jwks.json` | 公网可达，issuer `https://ai.wust.edu.cn/uid-assertion` |
| aidevops 断言校验 | `intellect-aidevops myapp/kernel/security/bearer_auth.py` | 已实现 EdDSA 通道：JWKS 验签 + iss/aud/exp，`sub` → `ab_user.uid_subject`，`scopes=None` 走 FAB RBAC + 项目成员门，由 `AIDEVOPS_UID_JWKS_URL` 开关启用 |

结论：**链路两端都已具备**，缺的是 AgentUI BFF 的调用切换与 aidevops 侧的开关/身份绑定。

## 3. 方案对比

| 方案 | 做法 | 结论 |
|---|---|---|
| A. M2M 服务账号（当前） | 全局 `client_credentials` | 保留为服务级兜底；无法满足用户归属 |
| B. 直传 IdP access_token | 复用用户登录 token | ✗ aidevops 按 `aud=OIDC_CLIENT_ID(ia-ai-devops)` 分流，AgentUI 令牌 aud 不符；且 ai-devops 应用 `enableSigninSession=false`，静默换取不可行 |
| C. uid 断言透传（推荐） | BFF 用会话 IdP token 换 `aud=aidevops` 短时断言，aidevops 映射真实用户 | ✓ 两端已实现、撤销与 TTL 语义完整、无需新增信任头 |
| D. 上游信任 `X-User` 头 | aidevops 直接采信 BFF 头 | ✗ 与现有 fail-closed 设计冲突，且会被绕过网关的攻击面放大 |

## 4. 方案 C 详细设计

### 4.1 时序

```
Browser → AgentUI BFF (/api/bff/aidevops/api/v1/portal/*)
  1. 读取 cookie bff_idp_session → sessionKey
  2. resolveUidAssertion(sessionKey, 'aidevops')
       ├─ 缓存命中（未过期 30s 缓冲）→ 直接复用
       ├─ IdP access_token 即将过期 → refresh（失败 fail-closed，不回退 M2M）
       └─ POST uid-signer /api/token/exchange {subject_token, aud=aidevops}
  3. Authorization: Bearer <uid 断言>
AgentUI BFF → aidevops /api/v1/portal/*
  4. aidevops EdDSA 验签（JWKS/iss/aud/exp）→ sub → ab_user.uid_subject
  5. FAB RBAC + 项目成员门；creator 取真实用户
```

### 4.2 AgentUI BFF 改动

1. `bff/src/routes/aidevops.ts` 的 `authHeader()` 增加第三种模式：
   - `AIDEVOPS_AUTH_MODE=service`（缺省，保持现状）→ M2M 令牌；
   - `user` → 仅用 uid 断言，取不到直接 401（严格 fail-closed）；
   - `auto` → 优先 uid 断言；仅同时无用户 cookie、无 Authorization 凭据的服务级调用取不到断言时回落 M2M 并输出 `[aidevops] user-assertion fallback` 告警；已登录用户（含仅带 Authorization 的社区用户）缺断言 fail-closed 401（防止删除 cookie 或切换凭据形式降级到共享服务账号）。
2. 会话键来源：`getCookie(c, IDP_SESSION_COOKIE)`；断言作用域键 `sessionKey:aidevops`，与
   `proxy.ts`（`resolveUidAssertion` 现有调用点）保持一致。
3. 401 重试：`invalidateUidAssertions(sessionKey, 'aidevops')` 后重新换取一次；
   仍失败则不重试，返回 401 让前端回登录页。
4. 审计：请求头透传 `X-Request-Id`；用户身份只写 BFF 日志，**不落 token、不新增上游信任头**。
5. 写权限门保留：`AIDEVOPS_ALLOW_WRITE` + 企业版角色校验继续生效；切到 user 模式后可评估
   放宽为「项目成员即可」，但需 aidevops 侧先有对应的项目成员判定。
6. 插件代理 `bff/src/routes/plugins.ts` 的 `ai-devops` 代理同样遵守 `AIDEVOPS_AUTH_MODE`
   （service/auto/user）：有断言时剥离浏览器 `cookie/authorization` 并注入 `Authorization: Bearer <断言>`；
   已登录用户缺断言直接 401（auto/user 一致，不降级共享账号）；仅同时无用户 cookie、无 Authorization
   的服务级 auto 调用回落旧透传并告警；上游 401 时失效缓存，GET/HEAD 重试一次。audience 取
   `BFF_UID_ASSERTION_AUD_AIDEVOPS`（缺省 `aidevops`，与后端 `AIDEVOPS_UID_ASSERT_AUD` 对齐）。
7. 会话 cookie 加固：`bff_idp_session` 改用随机不透明 `idpSessionKey`（`<tenant>:<256-bit 随机>`），
   token store 拒绝旧的 `<tenant>:<subject>` 确定键；读写时自动清理旧格式会话、超过闲置保留期
   （8h）的会话以及断言/退避缓存。**部署后旧 IdP 会话失效，用户重新登录时 SSO 回调会自动清除
   旧/失效 cookie 并重新串接 IdP**，避免伪造 cookie 命中他人令牌（含 `proxy.ts` 等既有断言链路同步受益）。

### 4.3 aidevops 侧改动（断言通道已于 2026-12-08 配置）

1. 断言通道已开启（aidevops `infra/app-config`，随 `kubeflow-dashboard` / `-worker` / `-schedule` 滚动生效）：

| 变量 | 已配置值 |
|---|---|
| `AIDEVOPS_UID_JWKS_URL` | `https://ai.wust.edu.cn/uid-assertion/.well-known/jwks.json` |
| `AIDEVOPS_UID_ASSERT_ISS` | `https://ai.wust.edu.cn/uid-assertion` |
| `AIDEVOPS_UID_ASSERT_AUD` | `aidevops` |
| `AIDEVOPS_UID_ASSERT_LEEWAY_SECONDS` | 缺省 `60`（未显式配置） |
| `INTELLECT_UID_ENABLED` | `true` |
| `AIDEVOPS_UID_JIT_FALLBACK` | `true`（仅浏览器登录保留旧 JIT；断言通道只查不建） |

已核实：Pod 内可访问 JWKS（200）、`/devops/health` 200、启动日志无验签初始化告警。
源清单同步在 `intellect-aidevops install/kubernetes/cube/overlays/kustomization.yml`。

2. 身份绑定：`ab_user.uid_subject` 必须等于 uid principal uuid。由 uid 预开通/同步通道写入
   （`myapp/modules/auth_team/views/view_uid_api.py`），**不做 JIT 猜测**；
   未绑定的用户断言返回 401，AgentUI 侧提示「尚未开通训练门户账号」。
3. 项目成员：`portal-gpu` 等项目需把 AgentUI 用户加入；否则门户返回空列表/403。
   项目成员来源建议直接复用 uid 团队（避免第二套成员体系）。

### 4.4 配置矩阵（本次已补齐 / 待补）

| 配置 | 位置 | 值 | 状态 |
|---|---|---|---|
| `AIDEVOPS_ENABLED` | `agentui-config` | `true` | ✅ 本次已配 |
| `AIDEVOPS_BASE_URL` | `agentui-config` | `https://ai.wust.edu.cn/devops` | ✅ 本次已配 |
| `AIDEVOPS_CLIENT_ID` | `agentui-config` | `ia-ai-devops-service` | ✅ 本次已配 |
| `AIDEVOPS_CLIENT_SECRET` | `agentui-secrets` | Casdoor 应用密钥 | ✅ 本次已配 |
| `AIDEVOPS_ALLOW_WRITE` | `agentui-config` | `true` | ✅ 本次已配（仍叠加角色校验） |
| `AIDEVOPS_AUTH_MODE` | `agentui-config` | `service` → 灰度 `auto` → `user` | ⏳ 待实现 |
| `AIDEVOPS_UID_JWKS_URL` 等 | aidevops `infra/app-config` | 见 4.3 | ✅ 2026-12-08 已配 |

### 4.5 灰度与回滚

1. 阶段一（现在）：`AIDEVOPS_AUTH_MODE=service`，先保证功能可用（creator 为服务账号）。
2. 阶段二：`auto` + aidevops 打开 JWKS 通道；观察 `fallback` 告警比例，逐批补齐用户绑定。
3. 阶段三：`user` 严格模式；未绑定用户看到明确引导而非静默降级。
4. 回滚：改回 `service` 并重启 Pod 即可，无需数据迁移；断言缓存 30s 内自然失效。

### 4.6 安全与运维要点

- 断言短 TTL（uid-signer 决定），BFF 提前 30s 刷新；撤销依赖 IdP refresh 失败 → fail-closed。
- JWKS 公网可达是 aidevops 跨集群验签的前提；源站如有出口限制需加白名单。
- 多副本：`idp-token-store` 目前是单节点文件，BFF 多副本前需迁 Redis（既有升级路径）。
- 日志：token/断言禁止落日志；失败只记录错误码。
- 时钟：aidevops leeway 60s，节点需 NTP 同步。
- aidevops 侧 `OIDC_INTROSPECTION_ENABLED` 只作用于 IdP RS256 分支，EdDSA 断言是本地验签 + 短 TTL。

### 4.7 验收清单

1. 用户 A 新建评估任务，aidevops 列表与详情 `creator=A`（非 `ai-devops-service`）。
2. 用户 B（非项目成员）进入页面：列表为空、新建按钮禁用，无 403 报错条。
3. A 登出后再次调用：BFF 401，前端回登录页（不静默回退 M2M）。
4. `auto` 模式下用户无 IdP 会话（如服务级调用）：回落 M2M 且产生告警日志。
5. 断言过期：连续请求跨过 TTL 后自动刷新，无用户可感知失败。

## 5. 任务拆分

| # | 任务 | 仓库 |
|---|---|---|
| 1 | `authHeader` 增加 `AIDEVOPS_AUTH_MODE` 与 uid 断言分支 + 单测 | agentui |
| 2 | 401 重试与断言失效处理 + 单测 | agentui |
| 3 | 未开通账号的前端提示（401 特化文案） | agentui |
| 4 | aidevops 开启 JWKS 通道与 `INTELLECT_UID_ENABLED` | intellect-aidevops（部署） |
| 5 | `ab_user.uid_subject` 绑定与项目成员同步 | intellect-aidevops / uid |
| 6 | 灰度观测：fallback 计数、401 分类 | agentui |
| 7 | 文档与手册更新（运维/回滚） | 两仓 docs |

## 6. 未决问题

1. 项目成员来源：复用 uid 团队同步，还是 aidevops 侧手工维护 `portal-gpu` 成员？
2. 服务级场景（定时任务、跨租户批处理）是否长期保留 M2M，以及如何与用户身份区分审计。
3. 写权限口径：切到 user 模式后，是否将「可创建任务」从平台管理员放宽到项目成员。
4. 多租户：一个租户一个 aidevops 实例时，issuer/audience 是否按租户隔离（现状单实例）。
