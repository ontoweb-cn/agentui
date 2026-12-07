# 系统服务认证与身份模型审计及完善方案

> 日期：2026-12-07  
> 范围：AgentUI BFF 系统服务注册表（`/applications/services`）、uid-signer 断言分发、intellect-kb-app（含 rag/dsl/mem）、intellect-aidevops、intellect-team 角色模型  
> 结论摘要：当前问题不是单一白名单漏配，而是**服务身份模型与消费端能力两层错位**。核心修正：kb 组对外只保留 `kb-app` 一个身份（`audience=kb-app`），`rag/dsl/mem` 不再单独注册与启用；aidevops 不消费 uid 断言，需单独接入或走 M2M 过渡。

---

## 1. 术语与身份模型

### 1.1 两个身份平面

| 平面 | 令牌 | 签发方 | 校验方 | 用途 |
|---|---|---|---|---|
| 用户会话平面 | `imt_*` member token | intellect-team 网关（SSO 回调换取） | AgentUI BFF | 前端登录态、BFF 鉴权、成员角色 |
| 服务调用平面 | uid assertion（EdDSA/RS256，短 TTL） | uid-signer（`/api/token/exchange` 或 `/assertion`） | 各下游服务（rag / kb-app / team / aistack …） | BFF → 下游服务，携带用户身份 |

### 1.2 kb 组的目标身份模型（本次修正的核心）

```
浏览器 → AgentUI BFF → (uid assertion, aud=kb-app) → https://ai.wust.edu.cn/intellect-kb
                                                       └─ intellect-kb-app（统一入口/身份）
                                                            ├─ rag（检索）
                                                            ├─ dsl（数据/编排）
                                                            └─ mem（记忆）
```

- **对外只有一个身份**：`kb-app`，入口 `/intellect-kb`。
- `rag / dsl / mem` 是 kb-app 的内部组成，不再作为独立系统服务注册/启用。
- 因此：`kb-app` 的 `audience` 必须是 **`kb-app`**，不是 `rag`。

> 历史偏差：早期 `/intellect-kb` 后端只有 rag，所以 signer 的 `UID_ASSERT_AUD_MAP` 配成 `/intellect-kb=rag`，kb-app 也被迫设 `KB_UID_ASSERT_AUD=rag`。这是阶段性遗留，不是目标态。

---

## 2. 现状取证

### 2.1 AgentUI 系统服务注册表

- 服务清单：`team / kb-app / rag / dsl / mem / aistack / aidevops`（[system-services-store.ts](file:///Users/simon/workspace/agentui/bff/src/services/system-services-store.ts)）。
- 认证方式枚举：`uid_assertion | casdoor_oidc | service_token`。
- 注册表**只存配置**，当前仓库内没有其他业务模块消费（`bff/src` 中仅 store 与路由自身使用）。
- 本地 `bff/data/system-services.json` 当前为 7 项全部 `enabled=true`，其中：
  - `kb-app / dsl / mem` 都指向 `https://ai.wust.edu.cn/intellect-kb`；
  - `kb-app` 的 audience 为 `kb-app`，`rag/dsl/mem` 各自为同名 audience（与目标模型不一致）。

### 2.2 uid-signer 断言分发（现网 ConfigMap）

- 允许换取 audience：`uid,rag,team,kb-app,dsl,mem,aistack`（无 `aidevops`）。
- 路径映射：`UID_ASSERT_AUD_MAP="/intellect-kb=rag,/dev-intellect-kb=rag"`。
- exchange 未配置密钥时返回 404；aud 不在白名单返回 `400 invalid_audience`。
- 相关位置：[configmap.yaml](file:///Users/simon/workspace/intellect-uid/deploy/k8s/configmap.yaml)、[handler.go](file:///Users/simon/workspace/intellect-uid/cmd/signer/handler.go)。

### 2.3 intellect-kb-app（kb 组）

- `KB_UID_ASSERT_AUD` 被设为 `rag`，要求与 signer 的 `UID_ASSERT_AUD_MAP` 对本入口的分发值一致，否则断言全部 401。
- 依据：[values-aiwust.yaml](file:///Users/simon/workspace/intellect-kb-app/helm/values-aiwust.yaml)、[env.yaml](file:///Users/simon/workspace/intellect-kb-app/helm/templates/env.yaml)。
- 结论：`rag` 是“入口 = rag 后端”时代的取值，kb 组统一后应切换为 `kb-app`。

### 2.4 intellect-aidevops

- 只校验 **IdP（intellect-auth）签发的 RS256 JWT**：
  - `iss = OIDC_ISSUER`、`aud ∈ {OIDC_CLIENT_ID=ia-ai-devops, OIDC_SERVICE_CLIENT_IDS}`；
  - JWKS 验签 + introspection，`sub` 映射用户或服务账号；
  - HS256 模板 token 为内部通道。
- **没有 uid assertion 分支**：全仓无 `UID_ASSERT` / `uid-assertion` 相关实现。
- 依据：[bearer_auth.py](file:///Users/simon/workspace/intellect-aidevops/myapp/kernel/security/bearer_auth.py)。

### 2.5 AgentUI BFF 的调用面

- 本仓库无 `aidevops` 路由实现（仅注册表条目与测试）。
- 早期设计用“固定管理员账号登录 + 缓存会话”，被文档标注为仅适合本地联调，目标态是按用户 IdP 透传。
- 依据：[data-menu-migration-design.md](file:///Users/simon/workspace/agentui/docs/data-menu-migration-design.md)。

### 2.6 健康探测语义

- 页面“健康”只对 `baseUrl` 发一次 GET，`status < 500` 即 healthy（301/302/401/404 都算绿）。
- 因此 kb-app 未部署（`/api/v1/platform/healthz` 404）也会显示健康，**探测结果不代表能力可用**。

---

## 3. 缺陷清单

| 编号 | 级别 | 缺陷 | 证据 | 影响 |
|---|---|---|---|---|
| B1 | P0 | kb 组身份模型错位：`rag/dsl/mem` 作为独立系统服务注册并被启用，`kb-app` 的 audience 又与入口分发值（rag）纠缠 | 注册表 + `UID_ASSERT_AUD_MAP` + `KB_UID_ASSERT_AUD` | 多个“服务”共享同一入口，配置语义重复、断言 aud 与实际消费方不一致，排障困难 |
| B2 | P0 | signer 的 `/intellect-kb=rag` 为历史遗留，未随 kb 组收口改为 `kb-app` | `configmap.yaml` | 与目标身份模型冲突；改 kb-app aud 时会 401 |
| B3 | P0 | aidevops 只认 IdP JWT，却被注册为可 `uid_assertion` | `bearer_auth.py` | 配置永远无法生效；即便加白名单也 401 |
| B4 | P1 | signer 白名单缺 `aidevops` | `configmap.yaml` | 目标态链路缺环；当前不影响，因为 B3 未解决 |
| B5 | P0 | `UID_SIGNER_EXCHANGE_SECRET` 未注入，exchange 404 | 统一接入报告 | 所有 `uid_assertion` 服务都不可真实调用（team/rag/kb-app 同样） |
| B6 | P1 | 注册表保存/启用时无“消费端能力校验” | `system-services.ts` | 允许存出永远失败的组合，页面无提示 |
| B7 | P2 | 健康探测与能力语义脱钩 | `defaultProbe` | 绿灯误导；kb-app 未部署仍显示健康 |

补充：本地为解锁 UI 写权限启用了 `BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1`（仅非 production 生效），属于开发临时手段，不是权限模型的一部分，**不应进入共享/生产环境**。

---

## 4. 目标配置基线

### 4.1 系统服务注册表（本地/现网一致）

| 服务 | 启用 | baseUrl | authMode | audience | 超时 | secretEnv |
|---|---|---|---|---|---|---|
| team | ✅ | `https://ai.wust.edu.cn/intellect-gateway` | `uid_assertion` | `team` | 30000 | 空 |
| kb-app | ✅ | `https://ai.wust.edu.cn/intellect-kb` | `uid_assertion` | **`kb-app`** | 30000 | 空 |
| rag | ❌ | 同上（仅供内部） | `uid_assertion` | `kb-app` | 30000 | 空 |
| dsl | ❌ | 同上（仅供内部） | `uid_assertion` | `kb-app` | 30000 | 空 |
| mem | ❌ | 同上（仅供内部） | `uid_assertion` | `kb-app` | 30000 | 空 |
| aistack | ✅ | `https://ai.wust.edu.cn/aistack` | `uid_assertion` | `aistack` | 30000 | 空 |
| aidevops | 过渡期 ❌ / 目标态 ✅ | `https://ai.wust.edu.cn/devops` | 过渡 `casdoor_oidc` / 目标 `uid_assertion` | 过渡 `ia-ai-devops-service` / 目标 `aidevops` | 30000 | 过渡 `AIDEVOPS_SERVICE_CLIENT_SECRET` / 目标空 |

要点：

1. **kb 组只有 `kb-app` 一条有效记录**；`rag/dsl/mem` 保留条目但 `enabled=false`，避免误配与重复探测。
2. 被禁用条目也要把 `audience` 改成 `kb-app`，防止后续误启用时带着旧 aud 上线。
3. `aidevops` 在未接线前必须关闭，不能靠“加白名单”冒充可用。

### 4.2 signer 配置基线

| 配置 | 现状 | 目标 |
|---|---|---|
| `UID_SIGNER_ALLOWED_AUDIENCES` | `uid,rag,team,kb-app,dsl,mem,aistack` | `uid,team,kb-app,aistack`（kb 组只留 kb-app；`rag/dsl/mem` 保留与否取决于是否有独立调用方，默认移除） |
| `UID_ASSERT_AUD_MAP` | `/intellect-kb=rag` | `/intellect-kb=kb-app` |
| `UID_SIGNER_EXCHANGE_SECRET` | 未注入 | 由运维注入并滚动重启 |
| aidevops | 无 | 目标态追加 `aidevops`，并映射 `/devops=aidevops`（前缀以实际 API 入口为准） |

> **必须同窗口切换**：signer 的 `AUD_MAP` 与 kb-app 的 `KB_UID_ASSERT_AUD` 同时改为 `kb-app`，并在切换窗口内完成 BFF 注册表更新；否则断言 401。

### 4.3 kb-app 配置基线

| 环境变量 | 现状 | 目标 |
|---|---|---|
| `KB_UID_ASSERT_ISS` | `https://ai.wust.edu.cn/uid-assertion` | 不变 |
| `KB_UID_ASSERT_AUD` | `rag` | `kb-app` |
| JWKS URL | signer discovery | 不变 |

---

## 5. 统一完善方案

### 5.1 原则

1. **一个入口一个身份**：对外服务身份唯一，内部组件不重复注册。
2. **能力可验证**：注册表只允许“消费端已支持”的认证方式；保存即校验。
3. **健康 ≠ 能力**：健康探测只回答“地址可达”，能力需单独校验（如产品健康端点）。
4. **用户身份优先**：跨服务调用尽量透传用户身份；服务账号仅作过渡，必须收敛权限。
5. **变更同窗口**：签名方与验签方的 `iss/aud` 必须原子切换。

### 5.2 P0 止血（不依赖 aidevops 改造）

1. **注册表收口（AgentUI）**
   - `kb-app` 启用、audience=`kb-app`；
   - `rag/dsl/mem` 改为 `enabled=false`，audience 统一写 `kb-app`；
   - `aidevops` 改为 `enabled=false`，或 `authMode=service_token` 并标注“待接入”。
2. **注入 exchange 密钥（运维）**
   - Secret 增加 `UID_SIGNER_EXCHANGE_SECRET` → 滚动重启 uid-signer；
   - 验收：合法 aud 200；错误 aud 400 `invalid_audience`；未带密钥 404。
3. **注册表能力校验（AgentUI BFF）**
   - 保存/启用时：`authMode=uid_assertion` 的 `audience` 必须命中 signer 白名单（可配置为本地常量或从发现文档拉取）；
   - 不命中直接 400，并在页面提示“目标服务不支持该 audience”。
4. **健康语义修正（AgentUI BFF/前端）**
   - 探测结果拆成 `reachable`（HTTP < 500）与 `capability`（可选产品健康端点）；
   - 页面对“仅可达”显示黄色“可达（能力未验证）”，不再使用绿色“健康”。

### 5.3 P1 kb 组收口（本次修正的核心）

1. **signer**：`UID_ASSERT_AUD_MAP` 的 `/intellect-kb` 值改为 `kb-app`；白名单保留 `kb-app`。
2. **kb-app**：`KB_UID_ASSERT_AUD=kb-app`（`required`，缺失启动失败）。
3. **BFF 注册表**：`kb-app` 启用、aud=`kb-app`；`rag/dsl/mem` 禁用，aud 同步为 `kb-app`。
4. **验收**：
   - BFF 以 aud=kb-app 换断言 → 调 `/intellect-kb` 200；
   - 以 aud=rag 换断言 → signer 400（若已从白名单移除）或 kb-app 401；
   - 回滚：signer `AUD_MAP` 与 `KB_UID_ASSERT_AUD` 同时回退 `rag`（同一窗口）。

### 5.4 P2 aidevops 接入（两种路线）

#### 路线 A：uid 断言（目标态，推荐）

1. **aidevops 增加 uid 验签分支**（参照 kb-app 实现）：
   - JWKS：`https://ai.wust.edu.cn/uid-assertion/.well-known/jwks.json`
   - `iss=https://ai.wust.edu.cn/uid-assertion`、`aud=aidevops`、leeway 60s、TTL 上限 60s
   - `sub`（uid principal uuid）→ 复用现有 JIT 建号与角色同步；禁用用户拒绝
   - 新增 `AIDEVOPS_UID_JWKS_URL / AIDEVOPS_UID_ASSERT_ISS / AIDEVOPS_UID_ASSERT_AUD`，配置后 fail-closed
2. **signer**：白名单追加 `aidevops`；如走 `auth_request` 注入，`AUD_MAP` 追加 `/devops=aidevops`（先确认 API 前缀）。
3. **BFF**：
   - 注册表 `aidevops: authMode=uid_assertion, audience=aidevops`
   - 新增 `bff/src/routes/aidevops.ts`：取断言 → 透传 → 401/403 归一化；禁止固定账号登录
4. **测试**：aud 正确 200；aud=uid 401；iss 篡改 401；白名单缺失 400；禁用用户 403；审计可见 uid principal。

#### 路线 B：M2M 服务账号（过渡，aidevops 零改动）

- 利用 aidevops 已支持的 client-credentials：`OIDC_SERVICE_CLIENT_ID=ia-ai-devops-service`。
- BFF 注册表：`authMode=casdoor_oidc`、`audience=ia-ai-devops-service`、`secretEnv=AIDEVOPS_SERVICE_CLIENT_SECRET`。
- BFF 增加 client_credentials 客户端（缓存 token，到期前 60s 刷新）。
- 必须收敛 `SERVICE_ACCOUNT_ROLE` 与 scope clamp。
- 代价：操作归因到服务账号，无法按用户做数据 owner 隔离/审计 —— 仅作过渡，不作为长期方案。
- 明确不采用 HS256 模板 token（共享对称密钥、默认 Admin、权限面过大）。

### 5.5 各仓库改动清单

| 仓库 | 文件/位置 | 改动 | 阶段 |
|---|---|---|---|
| agentui | `bff/data/system-services.json` | kb 组收口：仅 kb-app 启用、aud=kb-app；rag/dsl/mem 禁用；aidevops 关闭 | P0/P1 |
| agentui | `bff/src/routes/system-services.ts` | 保存/启用时校验 aud 能力；健康结果区分 reachable/capability | P0 |
| agentui | `bff/src/routes/aidevops.ts`（新增） | 断言透传与错误归一化，移除固定账号 | P2-A |
| agentui | `src/ee/features/applications/pages/system-services.tsx` | 展示“能力未验证”状态与不可用原因 | P0 |
| intellect-uid | `deploy/k8s/configmap.yaml` | `AUD_MAP` 改 `/intellect-kb=kb-app`；白名单按目标调整；追加 aidevops | P1/P2 |
| intellect-kb-app | `helm/values-aiwust.yaml`、`helm/templates/env.yaml` | `KB_UID_ASSERT_AUD=kb-app` | P1 |
| intellect-aidevops | `myapp/kernel/security/`（新增 uid verifier） | uid 断言验签 + JIT/角色映射 | P2-A |
| 运维 | Secret / 滚动重启 | 注入 `UID_SIGNER_EXCHANGE_SECRET`；同窗口切换 aud | P0/P1 |

---

## 6. 迁移顺序与时序

```
T0  P0-1 注册表收口（AgentUI 本地/现网配置）
T0  P0-2 注入 UID_SIGNER_EXCHANGE_SECRET，重启 signer，验证 exchange
T1  P0-3 注册表能力校验 + 健康语义修正（AgentUI 发布）
T2  P1   kb 组同窗口切换：
        signer AUD_MAP=/intellect-kb=kb-app
        kb-app KB_UID_ASSERT_AUD=kb-app
        BFF 注册表 kb-app aud=kb-app
        验证 → 观察 30min → 确认无 401
T3  P2   aidevops：优先路线 A（uid 验签），排期不允许则先上路线 B 过渡
```

关键约束：

- T2 的 signer 与 kb-app 变更必须同一发布窗口；任一侧单独变更都会造成 401。
- T0 的 exchange 密钥是所有 `uid_assertion` 调用的前置条件，未完成前不要宣称任何服务“已接入”。

---

## 7. 测试与验收矩阵

| 编号 | 场景 | 期望 |
|---|---|---|
| A1 | signer exchange，aud=kb-app，合法密钥 | 200，返回 assertion |
| A2 | signer exchange，aud=kb-app，错误/缺失密钥 | 404 或 401 |
| A3 | signer exchange，aud=rag（白名单移除后） | 400 `invalid_audience` |
| B1 | kb-app 收到 aud=kb-app 断言 | 200 |
| B2 | kb-app 收到 aud=rag 断言（切换后） | 401 |
| B3 | kb-app 收到错误 iss 的断言 | 401 |
| C1 | BFF 保存 `aidevops + uid_assertion`（未接入前） | 400，提示不支持 |
| C2 | BFF 启用 kb-app（aud=kb-app） | 允许 |
| C3 | BFF 启用 rag/dsl/mem | 拒绝或提示“由 kb-app 统一管理” |
| D1 | 健康探测：baseUrl 可达但能力端点 404 | 显示“可达（能力未验证）”，非绿 |
| E1 | aidevops 路线 A：aud=aidevops | 200，JIT 用户正确 |
| E2 | aidevops 路线 A：aud=uid | 401 |
| E3 | aidevops 路线 A：禁用用户 | 403 |
| E4 | aidevops 路线 B：client_credentials 换取 token | 200，调用归因服务账号（记录审计降级） |

---

## 8. 回滚方案

| 变更 | 回滚动作 | 影响 |
|---|---|---|
| signer `AUD_MAP` → kb-app | 与 kb-app `KB_UID_ASSERT_AUD` 同时回退 `rag` | 回到当前状态，仍可用 |
| 注册表 kb 组收口 | 恢复 `rag/dsl/mem` 启用与旧 aud | 仅配置回退，无数据影响 |
| 注册表能力校验 | 关闭校验开关（环境变量） | 允许旧配置继续保存 |
| aidevops 路线 A | 关闭 uid verifier，切回路线 B 或固定账号（仅本地） | 数据功能回到过渡态 |
| `UID_SIGNER_EXCHANGE_SECRET` | 移除 Secret 并重启 | exchange 恢复 404（所有断言调用不可用） |

---

## 9. 风险与待确认项

1. **kb 组 aud 切换窗口**：需确认 kb-app 与 signer 的发布通道可同窗口操作；否则需要双 aud 兼容期（kb-app 同时接受 rag/kb-app）。
2. **aidevops API 公网前缀**：`/devops` 目前对应 Kubeflow Dashboard 入口，API 是否同前缀需确认后再定 `AUD_MAP` 键。
3. **rag 独立调用方**：确认是否仍有服务绕过 kb-app 直接调用 rag；若有，白名单不能移除 `rag`。
4. **服务账号权限面**（路线 B）：`SERVICE_ACCOUNT_ROLE` 与 scope clamp 必须收敛，否则等价于平台管理员。
5. **本地开发开关**：`BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1` 仅限本机非 production；进入共享环境前必须移除。

---

## 10. 实施状态（2026-12-07）

| 项 | 状态 | 说明 |
|---|---|---|
| 本地注册表基线（§4.1） | ✅ 已落地 | `bff/data/system-services.json`：`kb-app` 启用且 aud=`kb-app`；`rag/dsl/mem` 禁用，aud 统一 `kb-app`；`aidevops` 禁用（`casdoor_oidc` 过渡配置） |
| B6 注册表能力校验 | ✅ 已落地 | 保存/启用时校验 `uid_assertion` 的 audience 是否在 signer 白名单；不在则 400。白名单默认内置，可用 `UID_SIGNER_ALLOWED_AUDIENCES` 覆盖（已写入 `.env.example`） |
| B7 健康语义 | ✅ 已落地 | 探测状态拆分为 `healthy`（2xx）/ `reachable`（3xx/4xx，能力未验证）/ `unhealthy`（5xx/异常）；前端新增“可达（能力未验证）”文案 |
| B1/B2 kb 组收口（signer + kb-app） | ✅ 补丁已提交 / ⏳ 待部署 | signer `AUD_MAP=/intellect-kb=kb-app`；kb-app 默认 aud 即 `kb-app`，只需 signer 单侧切换；需同窗口发布 |
| B3/B4 aidevops 接入 | ✅ 代码已落地 / ⏳ 待部署 | aidevops 新增 EdDSA/JWKS 验签分支（60/60 测试通过）；signer 白名单已追加 `aidevops` |
| B5 exchange 密钥 | ⏳ 待运维 | Secret 注入 `UID_SIGNER_EXCHANGE_SECRET` 并滚动重启 signer |

验证记录：BFF `system-services` 单测 15/15、`tsc --noEmit` 通过；前端该页面 Jest 6/6 通过；BFF 重启后加载新注册表基线成功。

---

## 11. 附录

### 11.1 复现命令

```bash
# signer 发现文档（iss / jwks）
curl -s https://ai.wust.edu.cn/uid-assertion/.well-known/openid-configuration | jq '{issuer,jwks_uri}'

# exchange（示例：aud=kb-app）
curl -s -o /dev/null -w "%{http_code}\n" \
  -X POST https://ai.wust.edu.cn/uid-assertion/api/token/exchange \
  -H "Authorization: Bearer $UID_SIGNER_EXCHANGE_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"aud":"kb-app"}'

# kb-app 平台健康（未部署时 404）
curl -s -o /dev/null -w "%{http_code}\n" \
  https://ai.wust.edu.cn/intellect-kb/api/v1/platform/healthz

# aidevops 健康
curl -s -o /dev/null -w "%{http_code}\n" https://ai.wust.edu.cn/devops/health
```

### 11.2 目标态注册表片段（节选）

```json
{
  "kb-app": {
    "enabled": true,
    "baseUrl": "https://ai.wust.edu.cn/intellect-kb",
    "authMode": "uid_assertion",
    "audience": "kb-app"
  },
  "rag":  { "enabled": false, "baseUrl": "https://ai.wust.edu.cn/intellect-kb", "authMode": "uid_assertion", "audience": "kb-app" },
  "dsl":  { "enabled": false, "baseUrl": "https://ai.wust.edu.cn/intellect-kb", "authMode": "uid_assertion", "audience": "kb-app" },
  "mem":  { "enabled": false, "baseUrl": "https://ai.wust.edu.cn/intellect-kb", "authMode": "uid_assertion", "audience": "kb-app" }
}
```

### 11.3 相关文档

- [models-menu-migration-design.md](./models-menu-migration-design.md)：服务注册表与健康探测设计（§5.8–5.10）
- [data-menu-migration-design.md](./data-menu-migration-design.md)：aidevops 身份与数据域接入约束
- [local-dev-ai-wust.md](./local-dev-ai-wust.md)：本地连接现网的环境配置手册
