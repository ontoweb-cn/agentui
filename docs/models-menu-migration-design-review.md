# 《AgentUI「模型」一级菜单设计方案》评审报告

- 评审对象：[models-menu-migration-design.md](./models-menu-migration-design.md)
- 评审方式：逐条对照 `agentui` 与 `intellect-aistack-ui` 源码核实事实、评估可实施性与风险
- 日期：2026-12-05
- 结论：**有条件通过（需修订后进入 P0）**。方案的信息架构、分期与组件重建路线成立；但安全模型、代理能力边界、能力关闭语义三处存在阻断性问题，须在实施前定论。
- 第二轮：针对 v0.5（多服务健康探测 + 前端检测）的评审见 **§七**，结论为「需修 7 项阻断后进入 P0a」。

---

## 一、总体评价

**成立的部分**

1. 「只能功能级重建」的判断正确，且有源码依据：aistack-ui 依赖 `@gpustack/core-ui@^1.1.29`（SealTable/FilterBar/PageTools/GaugeChart/IconFont）与 antd 6、echarts 5，AgentUI 侧为 shadcn + Tailwind + TanStack Table + `@antv/g2`，无可行适配层。
2. 复用 `HubLayout` 承载二/三级菜单，与既有 `/portal`（横向 pill）、`/hub`（左侧栏）范式一致，改动面最小。
3. 一级菜单接入方式（`manifest.nav` + `feature: 'aistack'` + `pathMap`）与仓库既有机制完全对齐，`/models` 经检索无路径冲突。
4. 分期以「只读先行 → 生命周期 → 复杂表单」推进，符合接口风险与工作量分布。

**不成立或需修正的部分**

1. 方案第 5.1 节把 `/v2/usage` 列为「新增」，实际已在白名单（`bff/src/routes/aistack.ts:60`）。
2. 方案把 `/v2/clusters` 直接加入白名单，与代理自身的**既有安全决策**冲突（见 §3.2）。
3. 方案只设计了 `AISTACK_ALLOW_WRITE` 一个开关，未覆盖**读敏感面**（SSH 公钥、集群、K8s proxy），授权模型不完整。
4. 方案未考虑代理的 **60s 硬读超时**，会导致日志下载与流式跟随在 1 分钟后必然中断。
5. 方案未设计**页面级能力关闭语义**：`aistackGate` 在能力关闭时返回的是 404 而非 403（`bff/src/middleware/aistack-gate.ts:42-49`），页面需专门识别。
6. 方案声称「写操作按宿主角色门控」，但 AgentUI 的 BFF 明确不维护权限模型（`bff/src/types/domain.ts:126`），角色来源未定义，该条当前不可实施。

---

## 二、事实核对

| # | 方案断言 | 源码核对结果 | 结论 |
|---|---|---|---|
| 1 | BFF 已有 aistack 同源代理 | `bff/src/index.ts:197-207` 已挂载 gate → auth → authSession → `aistackRoutes` | ✅ 成立 |
| 2 | 白名单仅覆盖模型域 | `aistack.ts:45-61` 共 15 条，含 `/v2/usage` | ✅ 成立（但方案误列 usage） |
| 3 | 代理用服务账号 Key | `aistack.ts:412` `Authorization: Bearer ${apiKey}`，宿主 Cookie/Authorization 不透传 | ✅ 成立 |
| 4 | `features.aistack` 已存在 | `bff/src/services/features.ts:71-77`：`AISTACK_ENABLED` 且配置校验通过才为 true | ✅ 成立 |
| 5 | `/models` 无路由冲突 | `constants/routes.ts` 与各 manifest 均无 `/models`；`Routes.Model='/model'` 为设置页 | ✅ 成立 |
| 6 | HubLayout 不支持分组 | `layouts/components/hub-layout.tsx:11-21` 仅扁平 `items` | ✅ 成立（需增量扩展） |
| 7 | aistack 词条约 1500+ | `locales/zh-CN/*.ts` 合计 3840 行 | ⚠️ 低估，i18n 成本应上调 |
| 8 | 概览页使用 `/dashboard/usage`、`/dashboard/usage/stats` | `pages/dashboard/apis/index.ts:6-7`；实际路径为 `/v2/dashboard/usage*` | ✅ 成立 |
| 9 | GPU 实例日志/事件/指标走 K8s proxy | `pages/gpu-service/instances/apis/index.ts:22-48` | ✅ 成立（风险见 §3.2） |
| 10 | 前端会带租户头 | 仅登录/能力探测使用 `X-Backend-Id`（`hooks/use-login-request.ts`），业务请求不带 | ❌ 成立度不足：代理租户将固定取会话 backendId 或 `'0'` |

---

## 三、阻断性问题（实施前必须定论）

### 3.1 B1｜授权模型不完整（最高优先级）

**问题**：方案只设 `AISTACK_ALLOW_WRITE` 控写，但**读**同样越权——SSH 公钥（`/v2/gpu-instance-ssh-public-keys`）、集群拓扑（`/v2/clusters`）、K8s proxy（可读 Pod 事件/日志）对普通用户开放并不合理；服务账号 Key 使所有请求都具备管理员视角。

**建议**：改为「域 × 方法 × 角色」三维策略，写入 `bff/src/routes/aistack.ts` 的白名单结构：

```ts
type DomainPolicy = {
  prefix: string;
  methods: 'read' | 'readwrite';
  /** 需要宿主管理员；缺省 false 表示登录即可（仅限非敏感域） */
  adminOnly?: boolean;
};
```

分级建议：
- `model-service`：read + write（write 受 `AISTACK_ALLOW_WRITE`）
- `gpu-service`：read；write 受开关 + adminOnly
- `ssh-keys` / `clusters` / `k8s-proxy`：adminOnly + read
- `dashboard/usage`：read，登录即可

**同时必须定义「管理员」来源**（见 B6）。

### 3.2 B2｜`/v2/clusters` 与既有安全决策冲突

**问题**：代理头部注释明确写着「资源面（clusters/workers/gpu-devices/cloud-credentials）、身份面（users/organizations/auth）与 API Key 管理一律不在白名单——服务账号 Key 不暴露给前端」（`aistack.ts:11-14`）。方案第 5.1 节把 `/v2/clusters` 与 `/v2/workers` 加入白名单，等于推翻该决策，但方案未给出决策记录与收敛手段。

**建议**（三选一，需评审确认）：
1. **最小化**：只放行 `/v2/clusters` 的 GET，且 BFF 侧字段裁剪（仅 `id/name/provider/k8s_options.gpu_instance_options`），不暴露 token、证书、provider 配置；
2. **替代**：概览的集群下拉改用 `/v2/dashboard?cluster_id=` 的既有能力 + 在概览页去掉集群切换（P0 降级）；
3. **延后**：GPU 实例页的集群过滤在 P1 落地，P0 只展示实例列表（后端默认全量）。

无论哪种，`/v2/workers`、`/v2/gpu-devices` 均**不建议**加入——概览计数已由 `/v2/dashboard` 的 `resource_counts` 提供。

### 3.3 B3｜K8s proxy 透传是全新的高危面

**问题**：`/v2/clusters/{id}/proxy/apis/worker.gpustack.ai/...` 本质是把 K8s API 读能力透传给浏览器。方案仅写了「仅 GET」，不足以约束：路径中 `{namespace}/{name}` 可被构造，且 proxy 之后是任意 K8s 路径。

**建议**：
- 白名单用**结构化规则**而非前缀：正则 `^/v2/clusters/\d+/proxy/apis/worker\.gpustack\.ai/v1/namespaces/[\w.-]+/instances/[\w.-]+/(log|events|metrics)$`；
- 只读 + 响应体上限（例如 5MB，日志改为分页 tail）；
- 失败静默（页面保持上次值，不弹全局 toast）；
- 若 P0 不做实例详情，则**整条 K8s proxy 延后到 P1**，P0 只做列表。

### 3.4 B4｜60s 硬读超时会掐断长任务

**问题**：`aistack.ts:422-429` 用 `setTimeout(..., READ_TIMEOUT_MS=60_000)` 在**请求开始后固定 60s** 中断上游，不是空闲超时。方案中的「日志下载（blob）」「日志流式跟随」「大 YAML 导出」都会在第 61 秒被 abort。

**建议**：
- 把读超时改为**空闲超时**（每收到一个 chunk 重置定时器），或按路径分级：普通 API 60s / 下载与流 600s；
- 下载类请求在 BFF 关闭整段缓冲（现为 `readBodyWithLimit` 只影响请求体，响应已流式）；
- 在方案 §5.3 明确「长任务通道」的独立约束，避免 P1 返工。

### 3.5 B5｜白名单是裸前缀匹配，扩展后风险放大

**问题**：`isAistackUpstreamAllowed` 判定为 `upstreamPath === root || upstreamPath.startsWith(prefix)`（`aistack.ts:75-80`），因此 `/v2/models-evil`、`/v2/clusters-anything` 都会被放行。当前 15 条窄前缀下危害有限（上游 404），但加入 `/v2/clusters`、`/v2/dashboard` 后暴露面变大。

**建议**：改为段边界匹配 `upstreamPath === root || upstreamPath.startsWith(root + '/')`，并补单测覆盖 `-evil`、`/../`、编码后的 `%2e%2e`。

### 3.6 B6｜「按宿主角色门控」缺少可落地的角色来源

**问题**：方案 D2 建议「写操作另加角色门控」，但 BFF 侧 `AuthSession` 只有 `{ token, backendId, authMode }`（`bff/src/middleware/auth-session.ts:44-53`），且 `bff/src/types/domain.ts:126` 明确「BFF 不维护权限模型，只透传，由企业版 Member role 执行」。前端 `/admin` 走独立鉴权，与业务会话不同源。

**建议**（需拍板）：
- **短期（P0/P1）**：不做角色门控，一律 `AISTACK_ALLOW_WRITE=false`，前端隐藏全部写按钮；用「能力开关 + 部署级开关」双闸，不引入伪权限；
- **中期**：若已接入 intellect-uid，用 `/api/me` 的 permissions（`role:admin`）在前端与 BFF 双重判定（BFF 可调 uid 校验接口，代价是一次额外请求或缓存）；
- **长期**：aistack 支持 OIDC/成员映射，按宿主用户换会话，彻底消除共享 Key。

### 3.7 B7｜能力关闭时返回 404，页面必须专门处理

**问题**：`aistackGate` 在关闭时返回 `404 FEATURE_DISABLED`（`aistack-gate.ts:42-49`），不是 403/503。方案只写了「features.aistack=false 时菜单不可见且零请求」，漏了「用户直接输入 URL / 收藏夹进入」的路径。

**建议**：
- 新增 `ModelsGate` 页面级守卫：`features.aistack !== true` → 渲染 `FeatureDisabledState`（可复用 `pages/portal/index.tsx:105-121` 的样式），且不发起任何请求；
- `api/client.ts` 对 `404 + error='FEATURE_DISABLED'` 不弹全局错误，转为页面态；
- 对 `503 AISTACK_UNAVAILABLE`（熔断）展示带 `Retry-After` 的重试态。

### 3.8 B8｜请求/响应体上限与下载策略缺失

**问题**：BFF 请求体上限默认 10MB（`aistack.ts:39`、`350-360`），而 P2 的 YAML 导入、模型文件相关操作可能超限；同时响应侧无上限（日志/文件下载）。

**建议**：在方案里补「大对象通道」：`AISTACK_MAX_BODY_BYTES` 调优建议值、下载类走独立路径并限制并发、超限返回可读错误文案。

---

## 四、建议修改的问题（非阻断）

| # | 问题 | 建议 |
|---|---|---|
| P1-1 | 概览「活跃部署表」与「模型服务 → 部署」信息重复 | 概览只保留 Top N 摘要 + 「查看全部」跳转，减少一套列定义 |
| P1-2 | 一级菜单名「模型」实际含概览/GPU/存储，语义偏窄 | 保留「模型」（需求指定），侧栏分组标题用「概览 / 模型服务 / GPU 服务」，页头加一句范围说明 |
| P1-3 | P0 一次铺 12 个只读页，验证面过大 | 拆为 P0a（骨架 + 概览 + 模型部署列表 + GPU 实例列表）与 P0b（其余只读页） |
| P1-4 | 未定义类型文件位置与分页形态归一 | 新增 `types.ts`；`client.ts` 统一把 `{items,total}` / `{items,pagination}` 归一为 `{items,total,page,perPage}` |
| P1-5 | 轮询缺少并发治理（aistack 有并发闸门 + 页面不可见暂停） | 仅对**当前页可见行**取指标；`refetchIntervalInBackground:false`；弹窗/批量态 `enabled:false`；并发上限 5 |
| P1-6 | 图表色未建令牌，`check-color-tokens.mjs` 会拦 | 先在 `tailwind.css` 增 `--chart-1..6` 语义变量并登记白名单脚本，再落组件 |
| P1-7 | i18n 工作量低估（实际 3840 行词条） | P0 只做页面级 ~80 条；字段级随 P1/P2 补；en 严格 sentence case |
| P1-8 | 测试口径只写了「跑既有回归」 | 补三类：`feature-registry` 断言（nav 门控 + pathMap）、代理白名单单测（含 B5 绕过用例）、页面级 fixture（分页/空/错误/403/404/503 五态） |
| P1-9 | 多租户未说明 | 明确 aistack 代理租户来源：会话 `backendId`，P0 不开放 `X-Backend-Id` 覆盖；企业版需验证 `isTenantRegistered` 行为 |
| P1-10 | 与 tgc 子路径部署的兼容未验证 | `resolveAistackUpstreamPath` 仅识别 `/api/bff/aistack` 与 `/aistack`（`aistack.ts:31`），`/tgc/api/bff/aistack/*` 会 404；需确认 `features.tgcAihub=true` 实例是否显示「模型」菜单，若显示则须补前缀 |

---

## 五、需产品/架构拍板的决策（更新版）

| # | 决策 | 评审建议 |
|---|---|---|
| D1 | 代码归属 | 维持 **ee**（私有集成） |
| D2 | 菜单可见性 | feature 门控即可；**不引入伪角色**，写权限走部署开关 |
| D3 | 写权限 | P0/P1 全局只读；权限细化推迟到 uid 权限可用之后 |
| D4 | 视觉密度 | 维持「按 AgentUI 放宽」 |
| D5 | 图表库 | 维持 `@antv/g2` |
| D6 | 双入口 | 维持并存，`/models` 为 AgentUI 内入口 |
| D7 | 模型库/广场与 `/hub/models` | 维持不合并 |
| **D8（新增）** | `/v2/clusters` 是否开放、开放到什么粒度 | 建议「只读 + 字段裁剪」，否则 P0 去掉集群筛选 |
| **D9（新增）** | K8s proxy（日志/事件/指标）何时开放 | 建议 P1，且结构化白名单 + 只读 + 大小上限 |
| **D10（新增）** | 长任务通道超时策略 | 建议空闲超时 600s，独立于普通 API |

---

## 六、评审结论与下一步

**结论**：方案主体可采纳，但需先完成以下 8 项修订才能进入 P0 开发：

1. §5.1 修正 `/v2/usage` 误标；重写白名单为「域 × 方法 × 角色」结构（B1/B5）；
2. 增加 `/v2/clusters` 的开放范围说明与字段裁剪方案，或 P0 降级去掉集群筛选（B2）；
3. K8s proxy 改为结构化正则白名单，并明确 P1 才开放（B3）；
4. 代理读超时改为空闲超时/分级超时（B4）；
5. 增加 `ModelsGate` 页面级守卫与 404/403/503 三态处理（B7）；
6. 明确管理员角色来源，或明确「P0 不做角色门控」（B6）；
7. 补大对象通道（请求体/响应体/下载）约束（B8）；
8. 补类型归一、轮询并发、图表色令牌、测试口径四项工程细则（P1-4~P1-8）。

修订后建议直接产出 **v0.2 方案 + P0a 任务拆解**（含 `aistack.ts` 白名单 diff、`DataTable`/图表封装的 props 契约、`ModelsGate` 交互稿），再进入实现。

---

# 七、第二轮评审（方案 v0.5：多服务健康探测 + 前端检测）

- 评审对象：`models-menu-migration-design.md` v0.5（§5.7–§5.10）
- 结论：**方向成立，但需修 7 项阻断后进入 P0a**。核心问题是：探测能力被写成「uid 已具备可观测性/配置能力」，实际两处不成立；前端落地位置与双判定源未收敛。

## 7.1 总体评价

**成立**
1. 「uid 统一探测 + BFF 消费 + 前端判定」三层分工清晰，且与 agentui 现有 `kgProbeFailed` 模式同构（`bff/src/services/features.ts:88-102`）。
2. 注册表驱动（ConfigMap）优于逐服务 env，扩展成本低。
3. 前端 fail-closed、导航隐藏、状态面板、`ServiceGate` 的组合，符合「可见即可用」的产品原则。

**不成立/需修正**
1. 方案声称输出 Prometheus `uid_service_probe_*`，但 uid 当前**没有任何 metrics 装配**（`internal/app/appmgmt.go:1325` 注释：「当前部署无 metrics 装配，统一落 sync_log」）。
2. 方案用 YAML 注册表，但 uid `go.mod` **没有 YAML 依赖**，需新增库或改 JSON。
3. `UID_SERVICE_TOKEN` 在 gateway 模式下如何绕过断言中间件、与 `require/requireAuthenticated` 的关系、轮换与常量时间比较，均未定义。
4. 「导航 hook 过滤」没有指向真实实现点：`global-navbar.tsx:71-86` 的 `useNavMenu` 是 `useMemo(features)`，且 tgc 门户分支在 `isTgcPortal` 处早退、不经 `collectNav()`。
5. 双源判定（`features` 服务端 + `service-health` 前端）会产生不一致，方案未给收敛规则。

## 7.2 事实核对

| # | 方案断言 | 核对结果 | 结论 |
|---|---|---|---|
| 1 | uid 可输出探测指标 | `go.mod` 无 prometheus 依赖；`appmgmt.go:1325` 明示无 metrics 装配 | ❌ 需删/改 |
| 2 | 注册表用 YAML | `go.mod` 无 `gopkg.in/yaml` | ⚠️ 需加依赖或改 JSON |
| 3 | kb-app 探针 `/readyz` | `helm/templates/rag-go.yaml:128` 就绪探针即 `/readyz`；`/live` 存活 | ✅ |
| 4 | rag 探针 `/api/v1/system/ping` | `api/apps/__init__.py:608-609` 注册；日志实测 200 `pong` | ✅ |
| 5 | rag 走 Service:80 + `/intellect-kb` 前缀 | `values-aiwust.yaml`：pathPrefix 由 in-pod nginx 剥；Python 实际监听 :9380 | ⚠️ 需在注册表中注明「经 nginx 剥前缀」 |
| 6 | aidevops 探针 `/health` | `install/kubernetes/cube/base/deploy-backend.yaml:165-176` | ✅ |
| 7 | aistack `/readyz` 在 origin 根 | `gpustack/routes/probes.py`；`base/server.yaml` 探针即根路径 | ✅ |
| 8 | 导航过滤只需改 hook | `global-navbar.tsx:71-104` 为 `useMemo`，依赖 `[isTgcPortal, knowledgeBase, memory, features]`；`feature-registry.test.ts` 与 `global-navbar.test.tsx` 均有断言 | ⚠️ 落点需具体化 |
| 9 | ws/SSE 预留不影响 P0 | 无冲突，但 `README` 未定义 schema 版本 | ⚠️ 补 `schema_version` |

## 7.3 阻断性问题（P0）

**B9｜可观测性承诺不成立**
- 问题：`uid_service_probe_*` 与「结构化日志 `service.probe`」中，前者当前无实现基础。
- 建议：P0 只承诺「结构化日志 + `/api/system/status` 可查」；metrics 单列为 P2，或先引入最小 counter（需评审是否值得为此加依赖）。

**B10｜注册表格式与 uid 技术栈不匹配**
- 问题：YAML 需新增依赖；`UID_HEALTH_EXTRA_TARGETS`（JSON env）与主配置双轨。
- 建议：二选一——① 引入 `gopkg.in/yaml.v3`（小、稳定）；② 注册表直接用 JSON（ConfigMap 挂 `.json`），去掉 env 覆盖。推荐 ①，并删除 `EXTRA_TARGETS`（测试用注入接口即可）。

**B11｜Service Token 鉴权路径未定义**
- 问题：gateway 模式的 uid 路由都走 `require*`（断言），新增机器凭据缺独立中间件；也未定义常量时间比较、双 token 轮换、审计字段。
- 建议：新增 `serviceTokenAuth` 中间件（仅在 `X-UID-Service-Token` 存在时短路断言校验），要求：常量时间比较、支持 `UID_SERVICE_TOKEN`/`UID_SERVICE_TOKEN_PREV` 双值轮换、审计记录 `actor=service:agentui`、失败返回 401 且不泄露原因；同时限定该 token 只能访问 `/api/system/*`（避免变成全站后门）。

**B12｜前端落地位置缺失**
- 问题：`useNavMenu` 依赖数组、tgc 分支、测试断言均未纳入方案。
- 建议：明确改动点——`global-navbar.tsx` 的 `useNavMenu` 增加 `serviceHealth` 入参与依赖；tgc 分支同样应用（五中心也可按服务隐藏）；`manifest.nav.service` 类型扩展；同步更新 `feature-registry.test.ts`、`global-navbar.test.tsx`；新增 `useServiceHealth` 的 MSW/单测（healthy/unhealthy/unknown/请求失败 四态）。

**B13｜双源判定会产生「菜单可见但页面 404」**
- 问题：nav 规则 = `feature ∧ service`，但 `feature` 由 BFF 用自身缓存（15s）判定且叠加 `AISTACK_ENABLED`/配置完整性；`service` 由前端轮询（30s）。两者 TTL 与来源不同，边界窗口内会不一致。
- 建议：**导航可见性只由 `service` 决定**（加静态 `feature` 开关仅用于「部署是否启用」这类不变条件）；`features.aistack` 退化为页面能力/服务端 gate，不再参与导航。这样只有单一判定源，页面与导航天然一致。

**B14｜uid 重启会让所有入口同时消失**
- 问题：uid 发版/重启 → 全部 `unknown` → 模型/知识/研发入口最长隐藏约 60s。方案称「属预期」，但这是可用性回退。
- 建议：区分 `unknown` 与 `unhealthy`：`unhealthy` 立即生效；`unknown` 给 90s 宽限（BFF 保留上次 healthy 结论，附 `stale=true`），超时才隐藏。需写入 §5.10 判定规则与 DoD。

**B15｜失败分类缺失，无法区分「uid 网络问题」与「服务真故障」**
- 问题：uid 到下游的 `timeout/refused` 与下游自身 5xx 都被归为 unhealthy；uid 所在节点网络抖动会导致多入口同时置灰且原因误导。
- 建议：`reason` 增加 `dns_error`、`tls_error`，并在 BFF 侧对 `timeout/refused/dns_error` 统一标记 `degraded`（可配置是否影响可见性）；同时监控区分「探测失败」与「读取 uid 失败」。

## 7.4 建议修改（P1）

| # | 问题 | 建议 |
|---|---|---|
| P1-11 | `display_name` 中文写死在 ConfigMap，破坏 i18n | 改 `display_name_key`，前端 `models`/`services` namespace 映射，缺省回落 `name` |
| P1-12 | 前端可见服务无角色区分，可能泄露内部拓扑 | 注册表增 `visible_to`（`user`/`admin`），BFF 按会话角色过滤；默认仅 `critical` 对普通用户可见 |
| P1-13 | `/api/system/status` 与 `/services` 字段重叠 | 保留 status 为轻量端点（仅 summary），BFF 状态灯用它；`/services` 用于详情面板 |
| P1-14 | `refresh` 限流「按用户」但 BFF 多副本无共享存储 | 改为「实例内 + 租户级」限流，并在文档注明多副本下为近似限流 |
| P1-15 | ETag 用秒级 `generated_at` | 改为 `hash(services)` 或单调 `revision`，避免同秒变更漏判 |
| P1-16 | 缺 schema 版本 | 响应加 `schema_version: 1`；BFF 对未知字段忽略、未知 `status` 按 unhealthy |
| P1-17 | 注册表热更新未说明 | 明确「本期改 ConfigMap 需重启 uid」，P2 再评估 SIGHUP/定时重读 |
| P1-18 | 探针语义标注缺失（是否有副作用/依赖检查） | 注册表增 `probe.note`，逐服务注明（如 aistack 走鉴权+DB、kb-app 含依赖就绪检查） |
| P1-19 | 60s 恢复预算偏长，且故障感知慢 | 前端自适应轮询：任一服务非 healthy 时降为 10s；全部健康回到 30s |
| P1-20 | 测试口径遗漏 | 补：注册表解析/校验失败、并发上限、Service Token 鉴权与轮换、BFF 缓存与 fallback、前端 nav 过滤（含 tgc 分支）、`schema_version` 兼容 |

## 7.5 第二轮结论

v0.5 可以进入 P0a，但须先完成 7 项修订：

1. 删除/降级 Prometheus 指标承诺，P0 以日志 + `/status` 为准（B9）；
2. 确定注册表格式与依赖（推荐 YAML + `gopkg.in/yaml.v3`，删除 `EXTRA_TARGETS`）（B10）；
3. 定义 `serviceTokenAuth` 中间件（常量时间、双 token、仅限 `/api/system/*`、审计）（B11）；
4. 明确前端改动点与测试清单（`useNavMenu`、tgc 分支、`manifest.nav.service`、两个测试文件）（B12）；
5. 导航可见性改为**仅由 `service` 判定**，`features` 只做页面能力（B13）；
6. `unknown` 增加 90s 宽限，`unhealthy` 立即生效（B14）；
7. 补失败分类（`dns_error`/`tls_error`/`degraded`）与监控拆分（B15）。

改完后建议同步产出 **uid 侧注册表结构体 + 路由骨架**、**BFF `service-health` 路由契约**、**前端 `useServiceHealth` + `useNavMenu` 改动清单**，作为 P0a 的可执行任务书。

> 落地进展：上述 uid 侧要求已固化为跨仓对接文档 `intellect-uid/docs/analysis/2026-12-05-agentui-service-health-integration.md`（需求编号 `UID-R-01`～`UID-R-10`，含 API 契约、注册表 Schema、状态机、鉴权、配置、部署清单与验收 DoD）；本方案 §5.12 为对应摘要。
