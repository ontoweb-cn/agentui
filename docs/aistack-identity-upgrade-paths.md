# AISTACK 身份与鉴权升级路径（A / B / C）

> 状态：方案 A 已落地（v0.6.4），B / C 为后续演进。
> 适用代码：`agentui`（BFF `bff/src/routes/aistack.ts`、`bff/src/services/aistack-config.ts`）。
> 关联文档：`docs/models-menu-migration-design.md`（§8 风险清单第 1 条、§10.3 环境阻断）、`docs/models-menu-frontend-design.md`。

## 1. 结论摘要

| 路径 | 一句话 | 身份粒度 | 权限粒度 | 跨仓改造 | 当前状态 |
|---|---|---|---|---|---|
| A 角色化 Key 池 | BFF 按调用者全局角色选服务账号 Key | 服务账号（两类） | 角色（admin / read） | 否 | **已落地 v0.6.4** |
| B 用户自助绑定 Key | 每个用户把自己的 AISTACK Key 绑定到 BFF | 真实用户 | 该用户在 AISTACK 的角色 | 否（BFF + 前端） | 待排期 |
| C 签名断言 + 上游校验 | BFF 签 Ed25519 断言，AISTACK 验签后按用户处理 | 真实用户 | AISTACK 内用户/组织权限 | **是**（aistack fork） | 目标态 |

核心判断：A 解决「不要把所有管理权限下放给所有人」，B 解决「个人级凭据与个人归因」，C 才是「上游真正认识登录者」。三者不互斥，是同一个方向上的三级台阶。

## 2. 现状与硬约束

### 2.1 当前实现（代码事实）

- 代理入口：`bff/src/routes/aistack.ts`，`createAistackRoutes()` 的 `handler`。
- 上游鉴权：`Authorization: Bearer <AISTACK_API_KEY>`，两处注入——凭证保留读（`/v2/model-providers|/v2/cache-services` 的 PUT 前置读）与主代理头。
- 浏览器 Cookie / `Authorization` 一律不透传；用户身份只写入 BFF 审计日志字段 `user`（`X-Aihub-User` 时代已收敛为日志字段）。
- 能力总闸：`features.aistack = AISTACK_ENABLED === 'true' && loadAistackConfig().ok`（`bff/src/services/features.ts`），关闭时 `aistackGate` 返回 404 `FEATURE_DISABLED`。
- 写操作：`AISTACK_ALLOW_WRITE=true` 才放行非 GET（推理 POST 除外），且企业版要求调用者角色在 `AISTACK_WRITE_ROLES` 内。
- 身份解析：`resolveMemberInfoFromContext()` → `intellect-team /api/members/me`，结果进 `memberIdCache`（TTL 60s，`bff/src/services/member-id-cache.ts`）。

### 2.2 上游（AISTACK / GPUStack fork）的鉴权事实

- 只认它自己的凭据：用户 API Key（`Authorization: Bearer sk-…`）或其会话 JWT，**不认外部 Cookie，也不默认信任 `X-User-Id` 之类的明文头**。
- 同一个 Key 的权限由「该 Key 所属用户在组织中的角色」决定；`/v2` 管理面（部署、提供商、实例、GPU）要求组织级管理角色。
- 实测（2026-12-08）：当前注入的 Key 对 `/v2/models`、`/v2/dashboard`、`/v2/gpu-instances` 均返回 200，属组织级管理权限；而历史服务账号 Key 对 `/v2` 全部 403（`API key does not have permission to access management features`，见迁移设计 §10.3）。
- 结论：**「按登录者身份」不可能靠透传宿主凭据实现**，必须在 BFF 侧做身份到 AISTACK 凭据的映射，或让上游信任 BFF 的签名断言。

### 2.3 部署事实

- Key 走 Secret `agentui-secrets`，不进 git；`AISTACK_ENABLED` / `AISTACK_BASE_URL` 走 ConfigMap `agentui-config`。
- 集群内地址：`http://aistack-server.aistack-system.svc.cluster.local/aistack`（含 `/aistack` 子路径）。
- 服务健康结论来自 uid `GET /api/system/services`，当前镜像 `intellect-uid:v0.6.7-hotfix1` 返回 404，健康快照恒为 `unknown`；因此模型入口的门控已改为「只认能力开关 + 页内健康提示」（v0.6.4）。
- 2026-12-08 起 `AISTACK_API_KEY` 与 `AISTACK_ADMIN_API_KEY` 暂为同一个组织级 Key，属于过渡状态，见 §3.6。

## 3. 方案 A：角色化 Key 池（已落地）

### 3.1 设计

BFF 按调用者的**全局角色**选择上游 Key，上游始终只看到一个服务账号身份：

| 调用者角色 | 使用的 Key | tier | 效果 |
|---|---|---|---|
| `owner` / `admin` / `administrator` / `super_admin` / `superadmin` | `AISTACK_ADMIN_API_KEY` | `admin` | 可读管理面（写操作仍受 `AISTACK_ALLOW_WRITE` 与角色校验） |
| 其他角色 / 无角色 / 匿名 | `AISTACK_API_KEY` | `read` | 仅只读面可用 |
| 未配置 `AISTACK_ADMIN_API_KEY` | `AISTACK_API_KEY` | `read` | 等价于旧单 Key 行为 |

只认全局角色，**不含 Team 级 `teamAdmin`**：模型部署、提供商、GPU 属组织级资源，团队管理员不应借团队身份拿到组织级 Key。

### 3.2 代码落点

- `bff/src/services/aistack-config.ts`
  - `AistackConfig` 增加可选 `adminApiKey`；
  - `loadAistackConfig()` 读取 `AISTACK_ADMIN_API_KEY`（可缺省，空串视为未配置）；
  - `AISTACK_ADMIN_KEY_ROLES` + `selectAistackApiKey(config, role)` 纯函数，返回 `{ apiKey, tier }`。
- `bff/src/routes/aistack.ts`
  - 单次解析 `memberInfo`（id + role），替代原先写操作时的二次解析；
  - 配置解析成功后选 Key，两处注入点统一使用；
  - 审计 `aistack.proxy` 增加 `role`、`keyTier` 字段。
- 依赖：`AistackRouteDeps.resolveMemberId` 已移除，统一用 `resolveMemberInfo`（测试同步更新）。

### 3.3 配置

```yaml
# ConfigMap agentui-config
AISTACK_ENABLED: "true"
AISTACK_BASE_URL: "http://aistack-server.aistack-system.svc.cluster.local/aistack"
# AISTACK_ALLOW_WRITE / AISTACK_ALLOW_SENSITIVE 维持 "false"
```

```bash
# Secret agentui-secrets（不进 git）
kubectl -n intellect patch secret agentui-secrets --type merge -p \
  '{"stringData":{"AISTACK_API_KEY":"sk-...","AISTACK_ADMIN_API_KEY":"sk-..."}}'
```

### 3.4 安全属性

- 优点：管理权限只给管理员角色；普通用户读管理面会被上游 403（预期的最小权限）；审计可区分 `keyTier`。
- 局限：
  - 上游仍无法区分具体用户，`/v2/usage` 的「按用户」维度是 Key 所属账号，不是门户用户；
  - 同一 tier 的用户共享同一上游身份，无法做个人级配额/审计；
  - 只能做到「两档」，无法表达更细的角色矩阵。
- 风险控制：`AISTACK_ALLOW_WRITE=false` 期间所有写操作关闭；即使管理员拿到 admin Key，也只能读。

### 3.5 验收与回滚

- 验收：管理员会话请求 `/api/bff/aistack/v2/dashboard` 200；普通成员会话同请求 403；审计行含 `role` / `keyTier`。
- 回滚：删除 `AISTACK_ADMIN_API_KEY`（Secret）即可回到单 Key，无需回滚镜像。

### 3.6 过渡状态（必须登记）

2026-12-08 启用模型域时只拿到了组织级 Key，`AISTACK_API_KEY` 暂与其同值，意味着**非管理员角色也能读到管理面数据**（写仍关闭）。只读 Key 到位后只需替换 Secret 中的 `AISTACK_API_KEY`，无需改配置或发版。

后续小步优化（按需）：

1. 只读 Key 替换（最高优先，恢复 A 的设计语义）。
2. 路径级分档：仅 `/v2/model-providers`、`/v2/gpu-instances` 等管理面用 admin Key，推理面固定 read Key（进一步收窄 admin Key 暴露面）。
3. 角色来源扩展：若企业版存在多级管理员，可在 `AISTACK_ADMIN_KEY_ROLES` 中增减，或改为配置化。

## 4. 方案 B：用户自助绑定 AISTACK Key

### 4.1 目标与适用面

让每个用户在门户里绑定自己的 AISTACK API Key，BFF 用「该用户的 Key」访问上游。适合：

- 需要个人级配额、个人模型、个人 GPU 实例；
- 需要上游审计能区分到人；
- 不希望管理员 Key 被多人共用。

不适合：组织级管理面（普通用户本来就没有组织管理权限，用个人 Key 只会 403）。

### 4.2 架构与时序

1. 绑定：用户在「系统 → 账号/模型凭据」页面粘贴自己的 AISTACK Key（只提交一次）。
2. 存储：BFF 用 `EncryptedFileTokenVault`（AES-256-GCM，`bff/src/services/token-vault.ts`）以 `aistack:<memberId>` 为键加密落盘；**不写日志、不回显明文**，GET 只返回 `configured: true/false` 与 Key 尾号。
3. 使用：`aistack` 代理在 `selectAistackApiKey` 之后增加一级优先判定——有个人 Key 用个人 Key，没有则回落 A 的池。
4. 失效：上游 401 → BFF 清除该用户缓存并返回 409/401 引导重新绑定；403 → 原样透出并提示权限不足。
5. 解绑：删除条目即可，不触碰其他用户。

### 4.3 代码落点建议

- 新模块 `bff/src/services/aistack-user-credentials.ts`：按 `memberId` 读写 `ITokenVault`，带进程内 LRU（避免每请求解密）。
- `bff/src/routes/aistack.ts`：Key 选择改为异步 `resolveAistackKey(memberInfo)`，优先级「个人 Key → 角色池 → 只读 Key」。
- 新路由 `bff/src/routes/aistack-credentials.ts`：`GET/PUT/DELETE /api/bff/aistack/credentials`，仅本人可读写；写操作要求重新输入会话密码或管理员令牌（社区版参考 `BFF_SYSTEM_SERVICES_ADMIN_TOKEN` 机制）。
- 前端：`src/ee/features/system` 下新增凭据页（或在模型中心「设置」），展示已绑定/未绑定、尾号、解绑按钮。
- 审计：`aistack.proxy` 增加 `credentialSource: 'user' | 'role'`。

### 4.4 安全要求

- 密钥只进不出；接口响应禁止包含明文；日志统一打码（仅保留尾 4 位）。
- 绑定接口必须防 CSRF（同源 + 会话 Cookie）并限流；不建议改成「前端直传上游」。
- 落盘密钥与 `vault-key.txt` 分离存放（沿用现有约定），备份策略需覆盖丢失后可重新绑定。
- 管理员不应能读取他人 Key；如需「代管」，仅允许删除。

### 4.5 验收

- 未绑定用户：走 A 的只读 Key，行为不变。
- 绑定后：`/v2/my-models` 只返回该用户可见资源；`/v2/usage` 能对应到人。
- 解绑后：立即回落只读 Key；旧 Key 缓存失效。
- 安全用例：响应/日志/审计中无明文 Key；越权读取他人凭据返回 403。

## 5. 方案 C：BFF 签名断言 + AISTACK 校验（目标态）

### 5.1 前置条件

- AISTACK（GPUStack fork）新增中间件：校验 `X-BFF-Assertion`（Ed25519 compact JWS），验签通过后把请求映射为该 `sub` 对应的用户，或至少映射为「BFF 声明的主体 + 角色」。
- 双方约定 `kid` 与公钥分发（ConfigMap/Secret 挂载），支持双 `kid` 轮换窗口。
- 网络策略：管理面只允许来自 agentui BFF 的流量，避免绕过 BFF 直接带伪造头访问。
- 跨仓发版节奏：aistack 先支持「校验可选」，再切「强制」。

### 5.2 断言设计

复用 `bff/src/services/ed25519-jws.ts`（`signEd25519Jws`，`alg=EdDSA`）：

```json
{
  "iss": "agentui-bff",
  "aud": "aistack",
  "sub": "<memberId>",
  "role": "owner",
  "tenant": "<backendId>",
  "iat": 1730000000,
  "exp": 1730000060,
  "jti": "<uuid>"
}
```

- 头：`X-BFF-Assertion: <compact JWS>`；`X-Request-Id` 继续透传。
- `exp` 建议 60s；BFF 侧缓存断言到过期前 5s（与 `uid-assertion-exchange.ts` 的缓存策略一致）。
- 重放防护：上游记录 `jti`（短 TTL），拒绝重复。

### 5.3 上游校验侧

- 验签（公钥按 `kid` 取）→ 校验 `aud/iss/exp/nbf`（允许 ±30s 时钟偏移）→ 解析 `sub` 为本地用户（首次可自动建号，需产品确认）→ 以该用户身份执行。
- 失败一律 401，且不回落服务账号 Key（fail-closed），避免降级成越权。
- 审计：上游日志记录 `sub`、`jti`、`iss`。

### 5.4 迁移顺序

1. Shadow：BFF 在现有服务账号 Key 之外附加断言头，上游只记录不生效，观察 1 周映射命中率。
2. 灰度：按租户/角色开启「断言优先」，失败时回落服务账号（临时）。
3. 强制：关闭回落，撤销共享高权 Key，只保留引导用只读 Key。

### 5.5 风险

- 跨仓版本耦合：agentui 与 aistack 必须约定 claims 只增不减。
- 密钥轮换：`kid` 双值窗口，顺序必须「上游先加新 kid → BFF 切换 → 上游下线旧 kid」。
- 用户映射：门户 `memberId` 与 AISTACK `user.id` 的对应关系需要持久化（不能靠姓名/邮箱模糊匹配）。
- 回滚：保留「服务账号 Key」作为最后手段，但必须显式开关（`AISTACK_ASSERTION_MODE=off|shadow|prefer|strict`）。

### 5.6 验收

- 断言模式下，上游 `sub` 与门户 `memberId` 一一对应；篡改断言/过期断言返回 401。
- 无断言请求在 `strict` 模式被拒；`shadow` 模式行为与现状一致。
- 审计可回答「某次请求是哪个门户用户、用哪种凭据、落在上游哪个身份」。

## 6. 对比矩阵

| 维度 | A 角色化 Key 池 | B 用户绑定 Key | C 签名断言 |
|---|---|---|---|
| 上游身份 | 服务账号（2 个） | 服务账号 + 个人账号 | 真实用户 |
| 个人级审计 | 否（仅 BFF 日志） | 是（上游可见个人） | 是 |
| 最小权限 | 角色两档 | 按个人实际权限 | 按个人实际权限 |
| 管理面可用性 | 管理员可用 | 普通用户仍 403 | 取决于上游角色映射 |
| 用户操作成本 | 无 | 每人需生成并粘贴 Key | 无 |
| 密钥管理 | 2 个 Secret | 每人 1 个，需加密存储与轮换 | 1 对签名密钥 + kid 轮换 |
| 跨仓改造 | 无 | 无 | 有（aistack fork） |
| 上线风险 | 低 | 中（凭据存储/泄露面） | 高（跨仓、网络策略） |
| 建议阶段 | 现在 | 出现个人级需求时 | 目标态 |

## 7. 分阶段路线

1. **P0（已完成）**：A 落地 + 模型域启用；`AISTACK_ALLOW_WRITE=false`、敏感域关闭。
2. **P0.5**：用只读 Key 替换 `AISTACK_API_KEY`，恢复 A 的设计语义（非管理员只读）。
3. **P1**：路径级分档（管理面才用 admin Key），并补 `AISTACK_ALLOW_WRITE` 的角色矩阵与审计留存。
4. **P2**：B 在「个人模型 / 个人 GPU / 用量」等个人域试点，管理面继续走 A。
5. **P3**：C 的 shadow 联调，跑通 `sub ↔ memberId` 映射与断言验签。
6. **P4**：C 强制，撤销共享高权 Key；A 的 admin Key 降级为引导/兜底。

## 8. 测试与验收清单

- 单元：`selectAistackApiKey` 角色分档、缺省回落；BFF 全量 `vitest run`。
- 集成（B）：绑定/解绑/越权/失效 Key 四条用例；日志与响应无明文。
- 集成（C）：断言验签、过期、重放、错误 `kid`、`aud` 不匹配。
- 运维：确认 Secret 不含明文日志；确认 `keyTier` / `credentialSource` 可检索。
- 回归：模型中心各页在「管理员 / 普通成员 / 未绑定」三种会话下的读行为。

## 9. 未决问题

1. 只读 Key 的签发方与轮换周期（当前 `AISTACK_API_KEY` 与 admin 同值，属临时方案）。
2. uid 健康源 `/api/system/services` 在现网 404，是否升级 uid 或改为 BFF 直探。
3. `AISTACK_ALLOW_WRITE` 开启前需要明确的写权限矩阵（哪些角色可改部署/提供商）。
4. Team 级 `teamAdmin` 是否应映射到 AISTACK 的团队级资源（当前明确不映射）。
5. C 方案中「首次登录自动建号」是否可接受，以及 `memberId` 与 AISTACK 用户表的权威源。
6. 审计留存周期与脱敏要求（含 `jti`、`role`、`keyTier`）。
