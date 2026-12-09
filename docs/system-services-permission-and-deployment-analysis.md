# 「系统服务」部署权限与各服务部署流程分析

- 分析对象：<https://ai.wust.edu.cn/system/services>（生产环境「系统」→「应用系统」→「系统服务」页）
- 代码基线：`main` @ `0cb41d4`（v0.7.0）；功能主体随 `7b9f3ae`（v0.6.0 起）发布
- 日期：2026-12-09
- 关联文档：
  - 用户手册：[system-services-manual.md](./system-services-manual.md)
  - 认证审计方案：[system-services-auth-audit-and-plan-2026-12-07.md](./system-services-auth-audit-and-plan-2026-12-07.md)
  - 集群部署交接：[HANDOVER-system-services-cluster-2026-12-07.md](./HANDOVER-system-services-cluster-2026-12-07.md)

---

## 0. 结论速览（TL;DR）

1. **这一页不部署进程**。它是 7 个下游服务（team / kb-app / rag / dsl / mem / aistack / aidevops）的**调用参数注册表 + 健康观测面**：登记 baseUrl、认证方式、audience、超时、密钥变量名，展示连通状态，并提供启用/停用开关。各服务本体（容器/Deployment）的部署发生在集群侧，与本页无关。
2. **写权限收敛得很紧**：读=任何登录用户；写（保存/启用/停用/检查）=企业版全局 `admin`/`owner` 或任一所属 Team 的 `owner`/`admin`，且 **fail-closed**（解析不到成员身份一律 403）。社区版默认只读，需部署级管理令牌解锁；本地开发另有仅限本机的覆盖开关。
3. **一个容易误解的关键事实**：当前 BFF 真正发起下游调用的代码（aistack/aidevops/kg 等代理路由）**消费的是环境变量**（`AISTACK_BASE_URL`、`AIDEVOPS_BASE_URL`、`ONTOWEB_KG_BASE_URL`、`UID_BASE_URL`…），而不是本页注册表——仓库内除注册表路由自身外没有任何业务模块读它。因此「页面上启用」≠「流量切换」，本页现阶段定位是**登记、观测、审计平面**（方案文档 §2.1 明确记载了这一点）。
4. 每个服务「可部署（可启用）」的前置条件：集群侧服务本体可达 + uid-signer 白名单收录其 audience + `UID_SIGNER_EXCHANGE_SECRET` 注入（uid_assertion 模式）。生产基线：**team、kb-app、aistack 启用；rag/dsl/mem 保持停用（由 kb-app 统一承载）；aidevops 接入完成后才启用**。

---

## 1. 页面入口与路由

| 项 | 值 | 代码位置 |
|---|---|---|
| 生产 URL | `/system/services` | `src/constants/routes.ts:143` |
| 兼容重定向 | `/applications/services` → `/system/services`（保留查询参数） | `src/ee/features/applications/manifest.ts:22-25` |
| 导航路径 | 顶栏「系统」→ 应用系统专区侧栏 →「系统服务」 | `src/ee/features/system/system-layout.tsx` |
| 前端页面 | `src/ee/features/applications/pages/system-services.tsx` | 7 张固定服务卡片 |
| API client | `src/services/system-services.ts`（仅经 BFF，不直连下游） | |
| BFF 路由 | `bff/src/routes/system-services.ts` | 5 个端点，见 §2 |

前端对 `/system` 路由树**没有额外权限门控**（applications 模块 `enabled: () => true`，应用系统专区常驻，见 `src/ee/features/system/zones.ts:63`）；页面可达性仅由「已登录」约束——因为列表数据来自 BFF，挂载点强制 `authMiddleware`。普通用户进页面后是纯只读视图。

---

## 2. BFF 端点与鉴权挂载

| 方法 | 路径（前端 `/api/bff` 前缀经 Vite rewrite 去掉） | 作用 | 权限 |
|---|---|---|---|
| GET | `/system-services` | 列表 + 健康状态 + `secretConfigured` + `canWrite` | 已登录即可 |
| PUT | `/system-services/:id` | 更新参数（baseUrl/认证方式/audience/超时/密钥变量名） | 写权限 |
| POST | `/system-services/:id/enable` | 启用（前置校验见 §4.3） | 写权限 |
| POST | `/system-services/:id/disable` | 停用 | 写权限 |
| POST | `/system-services/:id/check` | 强制健康检查 | 写权限 |

挂载方式（`bff/src/index.ts:237-246`）：四个路径形态均叠加 `authMiddleware` + `authSessionMiddleware`（要求已登录），写操作在路由内部二次判定 `resolveActor()`。

---

## 3. 权限模型（部署/配置操作谁能做）

### 3.1 写权限判定：`resolveActor()`（`system-services.ts:279-304`）

按部署形态分三条路径，**互斥**：

```
请求进入
  ├─ 本地开发覆盖开启？(BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1 且本地信号) → canWrite=true（role=admin）
  ├─ 会话 authMode == intellect-enterprise（企业版）
  │     └─ 向 intellect-team 解析 member：
  │          解析不到 → canWrite=false（fail-closed，不猜测）
  │          role ∈ {admin, owner} 或 teamAdmin=true → canWrite=true
  │          其余（普通成员）→ canWrite=false
  └─ 社区版（无 member 概念）
        └─ 仅当部署侧设置了 BFF_SYSTEM_SERVICES_ADMIN_TOKEN
           且请求头 X-System-Services-Admin-Token 与之常量时间比对一致 → canWrite=true
           否则 → canWrite=false（默认只读）
```

### 3.2 权限矩阵

| 身份 | 读列表 | 保存/启用/停用/检查 | 说明 |
|---|---|---|---|
| 企业版全局 admin / owner | ✅ | ✅ | role 由 intellect-team 解析 |
| 企业版 Team owner / admin（任一所属 Team） | ✅ | ✅ | `member.teamAdmin === true` |
| 企业版普通成员 | ✅ | ❌ 403「系统服务配置仅允许管理员或所有者操作」 | 页面不渲染可写控件 |
| 企业版成员身份解析失败 | ✅ | ❌ 403 | **fail-closed**：不能因为「带了 cookie」就放行 |
| 社区版（未解锁） | ✅ | ❌ | 页面显示令牌解锁输入框 |
| 社区版（令牌解锁） | ✅ | ✅ | 令牌仅存 `sessionStorage`，会话级，可手动锁定清除 |
| 本地开发覆盖 | ✅ | ✅ | 见 3.3，**绝不进入共享/生产环境** |

### 3.3 本地开发覆盖开关的边界（安全设计要点）

`BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1` 只在同时满足以下条件时生效（`system-services.ts:262-273`）：

- `NODE_ENV !== 'production'`；
- `NODE_ENV === 'development'` **或** `BFF_PUBLIC_ORIGIN` 的 host 是 localhost / 127.0.0.1 / ::1。

这是 CR-1 评审修复的结果：生产镜像不设 `NODE_ENV`，所以不能只靠 `NODE_ENV !== 'production'` 判断，否则集群误配该变量会让任意登录成员拿到管理员写权限。**该开关不是权限模型的一部分，禁止进入集群配置。**

### 3.4 配置数据的安全约束（写操作附带）

| 约束 | 实现 | 位置 |
|---|---|---|
| 密钥永不回显 | 只存 `secretEnv` 环境变量名；GET 只回 `secretConfigured` 布尔 | `system-services-store.ts:214-228` |
| SSRF 防护 | 保存/启用前 `isUrlSafe()` 校验 + 拒绝 http/https 以外协议 | `system-services.ts:431-437, 506-511` |
| 云元数据黑名单 | `169.254.169.254`、`metadata.google.internal`、`metadata.azure.internal`、`100.100.100.200` 直接拒绝 | `system-services.ts:183-196` |
| audience 白名单 | `uid_assertion` 模式的 audience 必须在 signer 允许列表内（`UID_SIGNER_ALLOWED_AUDIENCES` 可覆盖，默认 `uid,rag,team,kb-app,dsl,mem,aistack,aidevops`） | `system-services.ts:204-233` |
| 启用态关键字段保护 | 已启用的服务不允许清空 baseUrl/audience（先停用再清） | `system-services.ts:441-451` |
| 审计 | update/enable/disable 写结构化单行日志（操作者角色/成员 ID/字段名，**不含值**） | `system-services-audit.ts` |
| 令牌比对 | 常量时间比较，防计时侧信道 | `system-services.ts:166-177` |

### 3.5 生产环境权限运维建议

1. 管理操作走企业版 admin/owner 账号（正常登录态），不要在集群配置 `BFF_SYSTEM_SERVICES_ADMIN_TOKEN`，除非确需脚本化运维（脚本场景反而更推荐直接改 PVC 内 JSON，见 §6.3）。
2. `bff/data/system-services.json` 在 PVC `agentui-data`（容器内 `/app/data`，`deploy/k8s/agentui.yaml:186-210`），属持久化生产数据：任何手工改动前先 `kubectl exec ... cat` 备份。
3. `bff/.env`、`bff/data/`、`token-vault*` 永不入库（交接文档 §7.7）。

---

## 4. 「部署」一页操作的通用流程

页面上对一个服务执行「部署」（= 登记并启用）的标准链路：

```
① 集群侧：服务本体已部署且 BFF 所在 Pod 网络可达
② signer 侧（uid_assertion 模式）：
   - UID_SIGNER_ALLOWED_AUDIENCES 收录目标 aud
   - UID_ASSERT_AUD_MAP 登记入口路径 → aud 映射（按需）
   - UID_SIGNER_EXCHANGE_SECRET 已注入（BFF 与 signer 同值）
③ 页面：展开卡片表单，填写 baseUrl / authMode / audience / 超时 / secretEnv → 保存
   （服务端二次校验：URL 合法性 → SSRF → 元数据黑名单 → aud 白名单）
④ 页面：点「检查连通性」——2xx=健康；3xx/4xx=可达（能力未验证）；5xx/网络错误=不可用
⑤ 页面：打开启用开关（启用时会先把当前表单参数落盘，保证「启用即生效」）
⑥ 验收：列表健康徽章 + BFF 日志出现 [system-services][audit] 单行 JSON
```

启用端点的强制前置（`system-services.ts:480-523`）：baseUrl 与 audience 非空且合法、aud 在白名单内、通过 SSRF 与元数据黑名单校验——任何一条不满足即 400，**不会出现「保存成功但必然调用失败」的组合**（B6 缺陷已在 v0.6.0 修复）。

健康语义（`defaultProbe`，`system-services.ts:306-342`）：

| 状态 | 判定 | 解读 |
|---|---|---|
| 健康 healthy | HTTP 2xx | 能力已验证 |
| 可达 reachable | HTTP 3xx/4xx | 地址可达，登录/路径/能力未验证 |
| 不可用 unhealthy | HTTP 5xx 或网络错误 | 服务异常 |
| 未知 unknown | 未启用或未配 baseUrl | 不探测 |

列表探测缓存 30s、单次探测上限 3s 且失败不阻塞列表（`system-services.ts:82-84, 363-401`）。

---

## 5. 逐服务部署流程与前置条件

> 以下「页面配置值」即生产目标基线（方案文档 §4.1 + 交接文档 §4.5）。集群侧动作以交接文档 §4 为权威步骤。

### 5.1 team（Team 协作）

| 项 | 值 |
|---|---|
| 集群侧前置 | intellect-gateway 已在 `https://ai.wust.edu.cn/intellect-gateway` 提供服务；BFF 可达 |
| signer 前置 | 白名单含 `team`（默认已含） |
| 页面配置 | baseUrl=`https://ai.wust.edu.cn/intellect-gateway`，authMode=`uid_assertion`，aud=`team` |
| 部署动作 | 页面启用即可，无额外注入项 |
| 验收 | 健康徽章；团队成员/项目数据经由 BFF 正常返回 |

### 5.2 kb-app（知识库应用）——kb 组唯一有效条目

| 项 | 值 |
|---|---|
| 集群侧前置 | intellect-kb-app 部署于 `https://ai.wust.edu.cn/intellect-kb`；其验签 `KB_UID_ASSERT_AUD=kb-app`（代码默认即此，values 无需覆盖） |
| signer 前置 | `UID_ASSERT_AUD_MAP` 含 `/intellect-kb=kb-app,/dev-intellect-kb=kb-app`；白名单含 `kb-app`；`UID_SIGNER_EXCHANGE_SECRET` 已注入 |
| 页面配置 | baseUrl=`https://ai.wust.edu.cn/intellect-kb`，authMode=`uid_assertion`，aud=`kb-app` |
| 部署动作 | 页面启用；**signer AUD_MAP 与 kb-app 验签必须同窗口生效**（交接 §7.1），否则断言 401 |
| 验收 | exchange aud=kb-app → 200；kb-app 收 aud=kb-app 断言 → 200；收 aud=rag 断言 → 401 |

### 5.3 rag / dsl / mem（RAG 检索 / DSL 执行 / 记忆服务）——不单独启用

| 项 | 值 |
|---|---|
| 定位 | kb-app 内部组件（检索、画布 DSL、长期记忆），由 kb-app 统一入口承载，**保持停用** |
| 页面配置 | 条目保留但 `enabled=false`；audience 统一改 `kb-app`（防止误启用时带旧 aud 上线） |
| 部署动作 | 无。若未来确有独立调用方，先确认 signer 白名单与 AUD_MAP 支持后再启用 |

### 5.4 aistack（AIStack 模型平台）

| 项 | 值 |
|---|---|
| 集群侧前置 | AIStack（GPUStack fork）部署于 `https://ai.wust.edu.cn/aistack` |
| signer 前置 | 白名单含 `aistack`（默认已含） |
| 页面配置 | baseUrl=`https://ai.wust.edu.cn/aistack`，authMode=`uid_assertion`，aud=`aistack` |
| ⚠ 运行时注意 | BFF 的 aistack 代理路由实际走 **`AISTACK_BASE_URL` / `AISTACK_API_KEY` 环境变量**（`bff/src/services/aistack-config.ts:50`），注册表当前不参与该调用面——两处配置需人工保持一致 |
| 验收 | 健康徽章；`/api/bff/aistack/*` 代理可用；features 能力开关为 true |

### 5.5 aidevops（AIDevOps）——接入完成后才启用

| 项 | 值 |
|---|---|
| 集群侧前置（目标态 uid 断言） | 部署含 uid 断言验签分支的新版镜像，并注入 4 个变量：`AIDEVOPS_UID_JWKS_URL=https://ai.wust.edu.cn/uid-assertion/.well-known/jwks.json`、`AIDEVOPS_UID_ASSERT_ISS=https://ai.wust.edu.cn/uid-assertion`、`AIDEVOPS_UID_ASSERT_AUD=aidevops`、`AIDEVOPS_UID_ASSERT_LEEWAY_SECONDS=60` |
| signer 前置 | 白名单含 `aidevops`（BFF 代码默认白名单已同步）；AUD_MAP 登记 aidevops 入口（前缀以实际 API 入口为准） |
| 过渡态（可选） | `casdoor_oidc` 模式：aud=`ia-ai-devops-service`，secretEnv=`AIDEVOPS_SERVICE_CLIENT_SECRET`（值注入 BFF 部署环境） |
| 页面配置 | baseUrl=`https://ai.wust.edu.cn/devops`（以实际入口为准），authMode=`uid_assertion`，aud=`aidevops` |
| 部署动作 | **未完成接线前保持停用**（方案 §4.1 要点 3：不能靠「加白名单」冒充可用）；启用后 aud=aidevops 断言 → 200、aud=uid → 401、停用用户 → 403 |
| ⚠ 运行时注意 | BFF 的 aidevops 代理路由实际走 **`AIDEVOPS_BASE_URL`**（`bff/src/routes/aidevops.ts:53`），与注册表两处配置需人工保持一致 |
| 用户绑定 | uid sub 未预开通绑定（`ab_user.uid_subject` 或 `username`）→ 401，属预期而非缺陷 |

---

## 6. 配置数据的存储与生效机制

### 6.1 存储

- 文件：`bff/data/system-services.json`（version=1，原子写：临时文件 + rename，`system-services-store.ts:234-248`）。
- 生产环境落在 PVC `agentui-data` → 容器内 `/app/data/system-services.json`，Pod 重建不丢。
- 密钥本体在部署侧环境变量，文件里只有变量名。

### 6.2 生效时机（易踩坑）

- BFF **启动时一次性 `load()`**（`bff/src/index.ts:440`），路由读写同一份内存状态；运行期的页面写入会即时落盘并即时生效（对注册表自身）。
- **手工改 JSON 文件后必须重启 BFF**——生产为编译产物，热更新只监听 `src/`（交接 §4.5）。

### 6.3 手工运维通道（备选）

```
kubectl -n intellect exec deploy/agentui -- cat /app/data/system-services.json > /tmp/system-services.bak.json
# …编辑 /tmp/system-services.json…
kubectl -n intellect cp /tmp/system-services.json <pod>:/app/data/system-services.json
kubectl -n intellect rollout restart deploy/agentui
```

正常运维优先用管理员账号在页面操作（自带校验 + 审计），手工通道仅在页面不可用时使用。

---

## 7. 与真实调用面的关系（现状与边界）

| 调用面 | 地址来源 | 与注册表关系 |
|---|---|---|
| aistack 代理（`/api/bff/aistack/*`） | env `AISTACK_BASE_URL`/`AISTACK_API_KEY` | 无关，需人工对齐 |
| aidevops 代理（`/api/bff/aidevops/*`） | env `AIDEVOPS_BASE_URL` | 无关，需人工对齐 |
| kg 代理（`/api/bff/kg/*`，sy-kg-mcp） | env `ONTOWEB_KG_BASE_URL` | 不在 7 服务清单内 |
| uid 断言交换（B1 透传链路） | env `UID_SIGNER_EXCHANGE_URL` + Secret | 注册表 aud 白名单校验与之同源 |
| 团队/成员等企业版调用 | intellect-team（auth 链路内建） | 注册表 team 条目为登记性质 |
| 门户/菜单能力开关 | env 四要素（`UID_AUTH_MODE=gateway`、`UID_BASE_URL`、`UID_BFF_ASSERT_KID`、私钥 PEM） | 独立于本页（手册 §8） |

**推论**：在注册表启用一个服务，改变的是「登记 + 观测 + 校验」状态，不会自动把任何调用流量切到新登记的地址。要真正切换调用面，仍需改对应环境变量并重启 BFF（或走 k8s ConfigMap + 滚动重启）。注册表与调用面的打通（消费端读取注册表）是后续演进方向，现状以方案文档 §2.1 的取证为准。

---

## 8. 生产现状核对清单（截至 2026-12-07 交接）

| # | 项 | 状态 |
|---|---|---|
| 1 | BFF 能力校验/健康三态/审计代码 | ✅ 已合入 main 并随 v0.6.x 发布 |
| 2 | signer `UID_SIGNER_EXCHANGE_SECRET` 注入 | ⏳ 待运维执行（P0，未注入则 exchange 404、uid_assertion 全链路不可真实调用） |
| 3 | signer ConfigMap（AUD_MAP→kb-app、白名单+aidevops） | ⏳ 补丁已写，待部署 |
| 4 | aidevops uid 断言新版镜像 + 4 个 env | ⏳ 代码完成，待构建发布 |
| 5 | 生产注册表基线（team/kb-app/aistack 启用，rag/dsl/mem 停用 aud=kb-app，aidevops 待接入） | ⏳ 待按交接 §4.5 在页面应用 |
| 6 | 线上当前实际发布版本 | 以 Harbor 镜像层特征串判定（勿比构建 hash），ArgoCD 跟踪 main |

逐项验收命令与期望值见交接文档 §4、§5，本文不重复。

---

## 9. 常见错误对照（速查）

| 报错 | 根因 | 处理 |
|---|---|---|
| 403 仅允许管理员或所有者操作 | 无写权限 | 换 admin/owner 账号；社区版用令牌解锁 |
| audience "x" 不在 uid-signer 允许列表内 | 白名单不含该 aud | 改白名单值，或换认证方式；signer 侧同步 |
| baseUrl 未通过 SSRF 校验 / 指向被禁止地址 | 内网解析失败或命中元数据黑名单 | 换 BFF 可达的公网/内网服务地址 |
| 请先配置 baseUrl/audience 后再启用 | 启用前置缺失 | 先保存必填字段 |
| 服务已启用:请先停用再清空… | 启用态关键字段保护 | 先停用再清空 |
| 密钥显示「未配置」 | 变量名已填但 BFF 进程环境无值 | 部署侧注入变量并重启 |

---

## 10. 本地部署/调试场景：非 admin 成员会遇到什么

> 场景：开发者在本地跑一套 agentui（连现网 SSO 登录），登录账号是**普通成员**（非 admin/owner）。

### 10.1 先纠正一个因果链

「不能配置注册表 → 无法访问服务 UI」在**现状代码里不成立**：

- 注册表（本页）当前没有任何业务消费方（§7），启用与否不影响任何页面；
- 各服务 UI 的可访问性由**本地 BFF 的环境变量/能力开关**决定，与登录角色无关：
  - 模型中心：`AISTACK_ENABLED` + `AISTACK_BASE_URL`/`AISTACK_API_KEY` 配置完整，且 `features['intellect-uid']` 开启（`bff/src/services/features.ts:93-99`、`src/ee/features/models/availability.ts`）；
  - 图谱问数：`ONTOWEB_KG_ENABLED` + `ONTOWEB_KG_BASE_URL`；
  - aidevops：`AIDEVOPS_BASE_URL`；
  - 门户/资源菜单：uid 四要素（手册 §8）。
- 本地部署时这些变量由**跑 BFF 的人**（通常就是开发者本人）控制——所以本地能否用某个服务 UI，答案在 `bff/.env`，不在角色。

### 10.2 非 admin 本地真正被拦的，只有一件事

`/system/services` 页面的**写操作**（保存/启用/停用/检查连通性）→ 403。读列表不受影响。

且该限制已有官方解法：本地覆盖开关（§3.3）。标准本地调试配方（详见 §10.5）：

```bash
# bff/.env 追加/确认两行
BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1      # 非 admin 登录也获得本页写权限
BFF_PUBLIC_ORIGIN=http://localhost:9391 # 官方本地手册默认值，天然满足「本地信号」
```

改 `.env` 后重启 BFF（`tsx watch` 只监听 `src/`），用 `http://localhost:9391`（而非 LAN IP）访问前端。本地连现网 SSO 的完整流程见 [local-dev-ai-wust.md](./local-dev-ai-wust.md)。

### 10.3 真实缺口（现状无解的三种形态）

| # | 形态 | 现状行为 | 缺口性质 |
|---|---|---|---|
| G1 | 本地部署用**非 localhost 主机名**访问（LAN IP、内网域名、容器网络别名，供多人共调） | `isLocalOrigin()` 不匹配 → 本地覆盖失效；企业版会话又**没有令牌解锁通道**（`communityAdminTokenOK` 只走非企业版分支，`system-services.ts:284-304`）→ **不存在任何写路径** | 设计缺口：企业版 fail-closed 没有为「共享本地部署」留部署级旁路 |
| G2 | 本地容器设了 `NODE_ENV=production` | 覆盖开关死 | 符合设计（CR-1 有意为之），但开发者容易踩 |
| G3 | 非 admin 想用「检查连通性」按钮 | 被 write 门控拦（403） | 设计选择：探测是 SSRF 面，与写同权；对只读用户略不便 |

### 10.4 处置选项

| 方案 | 改动 | 适用 | 评价 |
|---|---|---|---|
| **R1 文档化现有开关（推荐先做）** | 无代码；把 10.2 配方写入手册/README | 个人本地调试（localhost） | 零风险；覆盖了绝大多数「本地调试」场景 |
| **R2 显式主机白名单** | 小改：新增 `BFF_SYSTEM_SERVICES_LOCAL_ADMIN_HOSTS`（逗号分隔主机名/ IP），与 `LOCAL_ADMIN=1` **双条件**放行；默认空=行为不变 | 共享本地部署（G1） | 保持 fail-closed 基调：仍需部署者显式声明，安全性等价于现状 |
| **R3 企业版开放令牌解锁** | `resolveActor` 企业版分支补 token 校验 | —— | **不推荐**：一个泄露的部署令牌即可越过团队角色模型，与 CR-1 评审确立的 fail-closed 基调相悖 |

> G2/G3 属预期行为，不改代码，靠文档提示即可。

### 10.5 R1 详述：`BFF_SYSTEM_SERVICES_LOCAL_ADMIN` 本地管理覆盖开关

#### 10.5.1 开关本体（代码事实）

- 位置：`bff/src/routes/system-services.ts:262-273`（`localAdminOverrideEnabled()`），在 `resolveActor()` 的**第一个分支**消费（`:279-282`）。
- **三条件缺一不可**（AND）：

| # | 条件 | 目的 |
|---|---|---|
| ① | 显式设置 `BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1` | 默认关闭：不留痕的隐式提权不存在 |
| ② | `NODE_ENV !== 'production'` | 生产镜像硬闸 |
| ③ | `NODE_ENV === 'development'` **或** `BFF_PUBLIC_ORIGIN` 的 host ∈ {localhost, 127.0.0.1, ::1} | 本地信号：必须在开发机上 |

- 生效后行为：`resolveActor()` 直接返回 `{ canWrite: true, role: 'admin', memberId: 'local-admin' }`，**先于**企业版成员角色解析与社区令牌比对——即任何已登录账号（含普通成员）都获得本页写权限。
- 作用域：**仅** system-services 路由的 actor 判定；不影响其他任何路由的权限模型。
- 可观测性：首次触发输出 `[system-services] LOCAL ADMIN OVERRIDE enabled` 警告一次；后续审计日志以 `actorRole=admin`、`actorMemberId=local-admin` 记录，操作可识别、可追溯。

#### 10.5.2 一个容易踩的事实：dev 脚本不设 `NODE_ENV`

`bff/package.json` 的 dev 脚本是 `tsx watch --env-file=.env src/index.ts`——**不设 `NODE_ENV=development`**，本地开发时该变量通常为空。因此本地生效走的是条件 ③ 的 `isLocalOrigin()` 分支，配方必须保证 `BFF_PUBLIC_ORIGIN` 为 localhost：

- 官方本地手册（[local-dev-ai-wust.md](./local-dev-ai-wust.md) §3）默认 `BFF_PUBLIC_ORIGIN=http://localhost:9391`（注意是**前端** origin，非 BFF 监听端口 9390），天然满足；
- 若开发者清空或把它改成 LAN IP（想做共享调试），开关**静默失效**——页面回到只读，无任何报错提示。这正是 G1 形态，属 R2 的解决范围。

#### 10.5.3 标准操作配方（个人本地调试）

```bash
# 1. bff/.env 追加（.env 已 gitignore，不入库）
BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1
# 2. 确认本地信号（官方本地手册默认值即满足）
BFF_PUBLIC_ORIGIN=http://localhost:9391
# 3. 重启 BFF（tsx watch 只监听 src/，.env 变更需重启进程）
```

验证（普通成员账号登录）：

| 检查点 | 期望 |
|---|---|
| `/system/services` 页面只读警告条 | 消失，保存/启用/停用/检查按钮出现 |
| 保存一份服务配置 | 200，列表即时更新 |
| BFF 控制台 | 出现 `LOCAL ADMIN OVERRIDE enabled` 警告 |
| 配置变更审计日志 | `[system-services][audit]` 单行 JSON，`actorMemberId=local-admin` |

#### 10.5.4 解锁与不解锁的边界

| 项 | 是否被开关解锁 | 说明 |
|---|---|---|
| 本页 4 个写操作（PUT/enable/disable/check） | ✅ | 开关的全部作用面 |
| 服务 UI 可用性（模型中心/图谱问数/aidevops…） | ❌ | 仍由 `AISTACK_BASE_URL`、`ONTOWEB_KG_*` 等部署 env 决定（§10.1）——本地要用服务 UI，配的是 env，不是这个开关 |
| 其他 BFF 路由的权限（如 models 管理面、admin 端点） | ❌ | 各有独立权限模型 |
| 生产集群 | ❌ | 条件 ②③ 双保险；且 CR-1 相关单测锁定该行为 |

#### 10.5.5 安全边界（为什么条件这么严）

1. **CR-1 评审背景**：第一版只判 `NODE_ENV !== 'production'`，而生产镜像不设 `NODE_ENV`——集群误配一个变量 = 任意登录成员获得管理员写权限。修复后追加本地信号双保险，并新增 2 条单测锁定。
2. **写权限 = SSRF 面**：本页写操作直接决定 BFF 服务端 `safeFetch` 的目标地址（健康探测），权限收紧是纵深防御的一部分；云元数据黑名单、SSRF 校验（§3.4）都建立在「写者可信」的前提上。
3. **禁令**：共享机器、集群、任何多人可达的部署**不得**设置该 flag；交接文档 §7.8 与方案文档 §9.5 均有明文。`.env` 不入库（已 gitignore）。

#### 10.5.6 R1 交付物清单

| # | 文件 | 改动 | 现状 |
|---|---|---|---|
| 1 | `bff/.env.example` | 新增 `BFF_SYSTEM_SERVICES_LOCAL_ADMIN` 注释示例（非零默认、禁入集群警示） | **未记载**（已核实） |
| 2 | `docs/system-services-manual.md` §6 | 表格行已有；补一行 10.5.3 配方引用与「静默失效」提示 | 仅一句带过 |
| 3 | `docs/local-dev-ai-wust.md` | 新增「非 admin 解锁系统服务配置」小节（配方 + 边界） | 未提及 |
| 4 | 本文 §10 | 配方与详述 | ✅ 已就位 |

零代码改动、零行为变化；预计 30 分钟内完成，验收以 10.5.3 表格为准。

---

## 11. 文件索引

| 文件 | 角色 |
|---|---|
| `bff/src/routes/system-services.ts` | 5 端点 + 权限判定 + 校验 + 健康探测 |
| `bff/src/services/system-services-store.ts` | 注册表存储（7 服务、原子写、secretConfigured） |
| `bff/src/services/system-services-audit.ts` | 配置变更审计 sink |
| `src/ee/features/applications/pages/system-services.tsx` | 前端页面（只读态/表单/开关） |
| `src/services/system-services.ts` | API client（sessionStorage 管理令牌） |
| `src/ee/features/applications/manifest.ts`、`src/ee/features/system/zones.ts` | 路由与专区（无前端权限门控） |
| `bff/src/index.ts:237-246` | 挂载点鉴权 |
| `deploy/k8s/agentui.yaml`、`agentui-config.yaml` | 生产部署清单（PVC、signer env） |
