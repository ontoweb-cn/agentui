# 「系统服务」配置中心化设计方案——吸收个人设置服务功能与调用面接通

- 日期：2026-12-09
- 状态：**评审后修订版 v0.2**（第一轮评审：修改后通过，P1 已回填 §5/§6/§10/§11，修订内容见 §15；拍板项清单在 §11）
- 代码基线：`main` @ `0cb41d4`（v0.7.0）
- 关联文档：
  - [system-services-permission-and-deployment-analysis.md](./system-services-permission-and-deployment-analysis.md)（权限与部署分析，本文简称「分析文档」）
  - [system-services-manual.md](./system-services-manual.md)（系统服务用户手册）
  - [HANDOVER-system-services-cluster-2026-12-07.md](./HANDOVER-system-services-cluster-2026-12-07.md)

---

## 1. 背景与实测证据

2026-12-09 本地实跑（连现网 SSO 登录）暴露的问题链：

1. 普通成员本地登录成功，`/system/services` 注册表 7 服务配置正常、team/kb-app/aistack 健康「可达」；
2. 但 **`features` 六项能力开关全部 false**（aistack / intellect-uid / kg / aihub / tgcAihub / aidevops）→ 模型专区在「系统」首页不可见；
3. 根因全是**部署 env 缺失**，且只能登服务器改 `bff/.env` + 重启：
   - `AISTACK_API_KEY` 为空（`aistack-config.ts:77-80` 判 false）；
   - uid 四要素（`UID_AUTH_MODE` / `UID_BASE_URL` / `UID_BFF_ASSERT_KID` / 私钥 PEM）一个未配（`uid-assertion.ts:119-163`）；
4. 页面对「为什么不可见」**零提示**——静默隐藏，排障成本高；
5. 同时存在**两套重叠的知识库连接配置**：个人设置 → 知识服务（`kb-connection`，含 endpoint + 服务 Token + 连通测试）与系统服务 → kb-app 卡片（baseUrl + audience + secretEnv 变量名），语义重叠、互不相通。

诉求：把 `AISTACK_API_KEY`、`INTELLECT_RAG_URL` 等部署参数搬进「系统服务」UI；将个人设置中相关功能融入系统服务；形成统一的服务配置中心。

---

## 2. 现状盘点

### 2.1 三张配置面地图

| 配置面 | 位置 | 存什么 | 密钥 | 写权限 | 消费方 |
|---|---|---|---|---|---|
| **系统服务注册表** | `/system/services` 页，`bff/data/system-services.json`（PVC） | 7 服务的 baseUrl / authMode / audience / timeoutMs / **secretEnv 变量名** | 只存变量名，不存值 | admin/owner（fail-closed）+ 本地覆盖 + 社区令牌 | **无**（纯登记面，分析文档 §7） |
| **个人设置 → 知识服务** | `user-setting/knowledge-service`，BFF `/settings/kb-connection` | 租户级 kb-app endpoint + **服务 Token（token-vault 加密落盘）** + revision 乐观锁 | **存值（加密）** | admin/owner（`kb-connection.ts:187-191`） | proxy/rag-fetch 真实消费 |
| **部署 env** | `bff/.env` / k8s ConfigMap+Secret | 调用面全部参数（见 §2.2） | env/Secret | 登服务器改文件 + 重启 | 各代理路由与 features 门控 |

### 2.2 调用面 env 清单与消费方式（决定 UI 化可行性）

| env 组 | 消费点 | 读取时机 | UI 化难度 |
|---|---|---|---|
| `INTELLECT_RAG_URL` | `utils/rag-base-url.ts:4-5` getRagBaseUrl() | **每次调用实时读** | ★ 低——单点改判定函数即可热生效 |
| `AISTACK_BASE_URL` / `AISTACK_API_KEY` | `services/aistack-config.ts`（loadAistackConfig）；features 门控 + `/api/bff/aistack/*` 代理 + model-center 管理写 | features 结果**进程级永久缓存**（`features.ts:122-124`，首次调用后固定）；代理每次 load | ★★ 中——features 需加受控缓存失效 |
| `UID_AUTH_MODE` / `UID_BASE_URL` / `UID_BFF_ASSERT_KID` / `UID_BFF_ASSERT_PRIVATE_KEY_PEM`(+`_NEXT`) | `services/uid-assertion.ts` loadUidConfig + uid 代理路由 | 同上（features 缓存）+ 会话级断言缓存 | ★★★ 高——私钥敏感度最高 |
| `ONTOWEB_KG_BASE_URL`(+ENABLED) | `services/kg-config.ts` | features 缓存 + 启动/周期探测 | ★★ 中 |
| `AIDEVOPS_BASE_URL` | `routes/aidevops.ts:53` | 每请求读（有默认值） | ★ 低 |
| `AIHUB_*` / `TGC_AIHUB_*` | `services/aihub-config.ts` 等 | features 缓存 | ★★ 中 |
| `HARNESS_INTELLECT_RAG_ADMIN_TOKEN` 等 harness 凭据 | harness-store + token-vault | store 即时 | 已有 UI 通道（wizard/kb-connection） |

### 2.3 个人设置中「服务相关」功能清单

| 页面 | 内容 | 与「部署级服务连接」的关系 | 融合建议 |
|---|---|---|---|
| `knowledge-service`（知识服务） | kb-connection：endpoint + 服务 Token + 测试 + AppOwnerCard | **强重叠**：与 kb-app 卡片同为「知识库连接」，一个存 Token 值、一个存 aud/secretEnv 名 | ✅ 并入系统服务（P3，见 §9） |
| `setting-model`（模型提供方） | 租户/个人级 LLM provider 实例（Ollama/GPUStack/云厂商），verify、gateway 面板 | **不同层**：这是「业务侧用哪个模型」，非「服务部署在哪」 | ❌ 不并入（决策点 D6） |
| `data-source` / `chat-channel` / `mcp` | 个人业务配置 | 个人偏好/业务配置 | ❌ 维持现状 |
| `setting-team` | 团队成员管理 | 组织管理 | ❌ 维持现状 |
| wizard（首次安装） | 企业版后端 bootstrap（API server + 管理凭据） | 部署级，但属初始化流程 | △ 保持独立，系统服务页给出「已由向导配置」只读摘要 |

### 2.4 痛点汇总

1. **静默不可见**：env 缺失 → 功能菜单直接消失，无任何提示（实测 §1）。
2. **配置要重启**：`getFeatures()` 永久缓存 + 密钥在 env，改一次要登服务器 + 重启 BFF。
3. **两套 kb 配置**：kb-connection（有 Token 值、真实消费）与 kb-app 卡（aud/secretEnv 名、无消费）语义重叠。
4. **注册表是空转面**：7 张卡片看起来是配置中心，实际不驱动任何调用（分析文档 §7）。

---

## 3. 目标与设计原则

**目标**：把「系统服务」页升级为唯一的**部署级服务配置中心**——参数可配、密钥可管、缺失可见、生效不重启；个人设置中的服务连接类功能归拢至此。

**原则**：

1. **fail-closed 不放松**：写权限模型（admin/owner + 本地覆盖 + 社区令牌）原样沿用；
2. **密钥零回显**：沿用 kb-connection/token-vault 已验证的模式（password 输入、`tokenConfigured` 布尔、值加密落盘）；
3. **env 优先级显性化**：UI 值与部署 env 并存时，页面必须标明「当前生效值来自哪里」（决策点 D3）；
4. **不动已验证链路**：kb-connection 的 vault/revision/测试探测机制原样复用，不重造；
5. **每一步独立可回滚**：分阶段交付（§10），每阶段有独立验收。

---

## 4. 总体方案：注册表 → 服务配置中心

```
现在：  env(启动) ──→ 调用面/门控          注册表(页面) ──→ 无人消费
                      ↑ 两张皮

目标：  ┌────────────────────────────────────────────┐
        │  系统服务页（唯一配置入口）                    │
        │  连接参数 + 密钥 + 启用开关 + 运行时状态提示     │
        └──────────────┬─────────────────────────────┘
                       │ 保存（校验+审计+热失效）
                       ▼
        注册表存储（扩展：可选密钥值→token-vault 加密）
                       │
        ┌──────────────┴─────────────────────────────┐
        ▼                                            ▼
   解析层（新增 resolveXxxConfig）              features 门控（受控缓存失效）
   UI 值优先 / env 兜底 / 来源标注              保存后即时重算 → 菜单即时可见
        ▼
   各代理路由（aistack/kg/aidevops/rag/uid）真实消费
```

关键点：

1. **新增统一解析层**：每个消费点改走「`注册表 UI 值 → env 兜底 → 默认值`」的解析函数（RAG 已天然具备单点 `getRagBaseUrl()`，其余照此模式收敛）；
2. **features 受控失效**：`resetFeaturesCacheForTests()` 已存在，开放一个 admin-only 的受控失效入口（保存配置后调用），菜单可见性即时刷新；
3. **运行时状态段**（P0，先做）：每张服务卡新增「运行时状态」区——该服务依赖的 env/配置项清单、每项的「已配置/缺失」徽章、缺失时显式提示「模型专区不可见的原因：AISTACK_API_KEY 未配置」。

---

## 5. 数据模型扩展

注册表 record 在现有字段上扩展（`system-services-store.ts`）：

```ts
interface SystemServiceConfig {
  // …现有字段不变：enabled/baseUrl/authMode/audience/timeoutMs/secretEnv/updatedAt

  // 新增：可选密钥值（加密存储，永不回显）
  secretRef?: string;          // token-vault 引用句柄；空=未用 vault
  // 新增：运行时参数覆盖（env 缺省时生效，见 D3）
  runtimeParams?: Record<string, string>;  // 键=每服务白名单枚举
  // 新增（评审 R5）：乐观锁，对齐 kb-connection 的 revision 语义
  revision?: number;
}
```

- 密钥值**不入注册表 JSON**，走 token-vault 加密（kb-connection 先例，密钥文件已在 `.gitignore`/PVC 内）；
- `secretEnv` 语义保留：env 变量名继续支持（部署侧注入优先，见 D3）；
- `runtimeParams` 采用**键白名单**（每服务允许覆盖的参数枚举写死在代码里），防止注入任意 env；**值按参数类型复用既有校验**（评审 R2）：URL 类走 `isUrlSafe` + 云元数据黑名单，枚举类走枚举校验，Key/Token 类走格式与长度校验——不允许绕过 baseUrl 已有的 SSRF 防线从旁路参数进入。

---

## 6. 消费面接通与热生效

| 阶段 | 接通内容 | 改动点 | 生效方式 |
|---|---|---|---|
| C1 | `INTELLECT_RAG_URL` → rag adapter | `getRagBaseUrl()` 内先查注册表 runtimeParams | 每请求实时，天然热生效 |
| C2 | `AISTACK_API_KEY`/`BASE_URL` → features 门控 + aistack 代理 | `resolveFeatures` 前查解析层；保存后调用 features 受控失效 | 保存后刷新页面即生效 |
| C3 | aidevops / kg / aihub / tgc-aihub | 同 C2 模式逐个收敛 | 同上 |
| C4 | uid 四要素 | 解析层 + 私钥读 vault；断言缓存失效 | 保存后新会话生效 |

风险控制：解析层保持「无 UI 值时与现状完全一致」——所有现有部署零行为变化。

**enable 探测门（评审 R1 新增）**：现状 enable 只做静态校验（URL/aud/SSRF），`probe` 仅用于健康展示、不阻塞启用（`system-services.ts:480-523`）。调用面接通后，「保存+启用」的动作后果从登记面扩大到真实功能（features 翻转、代理切流），坏配置会**立即且无重启缓冲地**影响全站。因此接通阶段（C2 起）增加：

1. enable（以及「已被调用面消费」的参数变更保存）前先执行一次 `check` 活体探测；
2. 探测失败时允许显式 `force: true` 保存，但响应与审计记录均标注「未经验证启用」；
3. 复用 kb-connection 的 `POST /test` 模式（候选参数探测、不落盘）——注意 kb-connection 现状 PUT 同样不前置 test，此门是**本方案的增量改进**而非现状回填。

---

## 7. 权限与安全

全部沿用既有机制，不新增模型：

| 面 | 机制 | 出处 |
|---|---|---|
| 写权限 | 企业版 admin/owner fail-closed；本地覆盖三条件；社区管理令牌 | `system-services.ts:279-304`（实测 §1 已验证生效） |
| 密钥存取 | token-vault 加密落盘；响应只回 `secretConfigured` 布尔 | kb-connection 先例 |
| SSRF | 保存/启用前 `isUrlSafe` + 云元数据黑名单（已有） | `system-services.ts:183-196` |
| 审计 | update/enable/disable 结构化日志（不含值）扩字段 `secretRefSet/cleared` | `system-services-audit.ts` |
| 键白名单 | runtimeParams 每服务枚举白名单，杜绝任意 env 注入 | 本文 §5 |

新增风险与缓解：

- **私钥 PEM 允许 UI 存放吗**（决策点 D4）：uid 私钥敏感度最高，P 阶段可先只做「状态提示」（缺失告知 + 指引去部署侧配置），值仍走 env/Secret；vault 化放最后并单独评审。
- **备份泄露面**：注册表 JSON + vault 密钥都在 PVC；备份策略须含 vault key 与数据同窗期一致性说明。

---

## 8. UX 信息架构（服务卡片改造）

每张服务卡从上到下四段：

```
┌─ 卡片头：服务名 + 启用开关 + 健康徽章（现状保留）
├─ ① 连接参数（现状表单：baseUrl/authMode/audience/timeoutMs）
├─ ② 凭据（新）
│     · secretEnv 变量名（现状保留）
│     · [新增] 密钥值输入（password，只写不回显；徽章「已配置/未配置」+ 来源标注）
│     · [新增] uid 卡支持轮换：KID_NEXT/私钥_NEXT 双槽（代码已支持 `UID_BFF_ASSERT_*_NEXT`，
│       uid-assertion.ts:168-179，UI 需呈现「下一把密钥已就绪/切换中」状态，评审 R7）
├─ ③ 运行时状态（新，P0 先做只读版）
│     · 依赖项清单：AISTACK_API_KEY ✅ / UID 四要素 ❌ 缺失
│     · 影响提示：「模型专区菜单隐藏中——原因：intellect-uid 未配置」
│     · 生效值来源徽章：env / 本页配置 / 默认值（决策点 D3）
└─ ④ 操作：保存 / 检查连通性 / 启用停用（现状保留）
```

配套：`/system` 专区首页对被门控隐藏的专区卡显示「灰态 + 缺失原因」而不是直接消失（分析文档 §10.1 的排障痛点）。

---

## 9. 个人设置融合方案

### 9.1 kb-connection → kb-app 卡（强重叠项）

- 系统服务 kb-app 卡**直接复用** `/settings/kb-connection` 的读写 API 与 token-vault，不迁移数据（后端 store 不动）；
- 卡片上把两套字段合一显示：endpoint（=baseUrl）、服务 Token（vault，= secretRef）、audience（注册表）、连通测试（kb-connection 的 test，比系统服务的裸 GET 探测更有能力语义）；
- 个人设置 → 知识服务页：改为**跳转入口**（或直接移除菜单，决策点 D5），AppOwnerCard 移至系统服务卡内或应用系统列表页。

### 9.2 不并入项（明确划界）

- `setting-model`：租户/个人级模型 provider，属业务配置，保留在个人设置；
- `data-source` / `chat-channel` / `mcp`：个人业务配置，保留；
- wizard：初始化流程独立保留，系统服务页显示其结果摘要。

---

## 10. 分阶段实施路线

| 阶段 | 内容 | 交付判定 | 工作量级 |
|---|---|---|---|
| **P0 可见性止血** | 服务卡「运行时状态」只读段；`/system` 隐藏专区灰态+原因。**纯前端实现**（复用现有 `GET /api/bff/features` + `GET /system-services` 两端点 + 前端静态依赖映射表，零后端改动）；**依赖明细（具体缺哪个 env 变量名）仅对 `canWrite` 用户渲染**，普通成员只显示粗粒度「管理员未完成配置」（评审 R3：env 部署姿态属部署侧信息，不做全员暴露） | 登录后管理员能看到「模型专区不可见的原因：缺 AISTACK_API_KEY / uid 四要素」；普通成员只看到「待管理员配置」 | 小（仅前端） |
| **P1 aistack 打通** | aistack 卡支持 API Key（vault）+ runtimeParams 覆盖 + features 受控失效 + 代理消费 | 页面填入 Key → 无重启 → 模型专区出现 → model-center 管理写可用 | 中 |
| **P2 其余服务收敛** | RAG/aihub/kg/aidevops 参数接通（C1/C3）；UID 做「状态提示」版 | 各服务卡来源徽章准确；aidevops/kg 无重启切换 | 中 |
| **P3 kb 融合** | kb-connection 复用进 kb-app 卡；个人设置页转跳转/下线 | 两套 kb 配置归一；回归 RAG 全链路 | 中大 |
| **P4 uid 私钥 vault 化** | 私钥 PEM 入 vault + 断言缓存失效 | 单独安全评审后实施 | 大（含评审） |

每阶段带：单测（BFF）+ 前端 jest + **zh/en 双语词条**（评审 R9）+ 一条人工验收路径（沿用分析文档 §10.5.3 验证法）。

---

## 11. 决策点清单（供拍板）

| # | 决策 | 选项 | 建议 |
|---|---|---|---|
| D1 | 密钥值是否允许 UI 存 | A. vault 加密落盘（kb-connection 先例）；B. 维持只存 env 变量名 | A，但按 P1→P4 分敏感度渐进 |
| D2 | UI 值与 env 优先级 | A. UI 值优先、env 兜底；B. env 显式设置时优先（部署不可变语义），UI 值仅在 env 缺省时生效 | B（更稳：部署侧覆盖能力保留，页面标注来源）。**须配套「显式 env 判定清单」（评审 R4）**：如 `AIDEVOPS_BASE_URL` 代码内有默认值（`aidevops.ts:53`），env 未设置 ≠ 无值——每个参数须定义「显式设置」的判定（`process.env.X !== undefined` 且非空），判定为隐式默认的参数按「UI 值可覆盖」处理 |
| D3 | 生效值来源是否展示 | 展示「env / 本页 / 默认」徽章 | 展示（排障刚需） |
| D4 | uid 私钥是否 UI 化 | A. 仅状态提示；B. P4 vault 化 | 先 A 后 B |
| D5 | 个人设置→知识服务页去留 | A. 转跳转；B. 直接移除 | A（一个版本的过渡）；AppOwnerCard 定点移至**应用系统列表页**（评审 R8） |
| D6 | setting-model 是否并入 | A. 并入；B. 不并入（业务配置 vs 部署配置划界） | B |
| D7 | 注册表作用域 | 现状全局单份；kb-connection 是租户级。合并后 kb-app 卡的作用域？ | 短期维持全局单份（部署形态就是单租户网关），字段预留 tenantId |
| D8 | features 受控失效的权限与范围 | admin-only 端点 vs 保存动作内联触发 | 保存动作内联触发（少一个端点）；**失效范围须包含三个连带状态**（评审 R6）：`cachedFeatures`、`kgProbeFailed`（`features.ts:111`）、uid 断言会话缓存（保存 uid 配置后调 `invalidateUidAssertions`，否则旧断言继续复用） |
| D9 | enable 是否前置活体探测（评审 R1） | A. 探测失败即拒绝启用；B. 失败可 `force` 但标注「未经验证」；C. 维持现状仅静态校验 | B（接通阶段 C2 起） |

---

## 12. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 密钥落盘扩大泄露面 | token-vault 加密（AES，key 独立文件）；审计不含值；备份文档明确 vault key 同管 |
| UI 误配导致全站功能关闭 | 保存前校验（SSRF/白名单）已有；关键服务（uid/rag）提供「恢复 env 默认」一键回退 |
| 解析层回归 | 「无 UI 值 = 现状行为」为硬性验收项；BFF 全量单测 + 代理路由逐个回归 |
| kb 融合破坏现有 RAG 链路 | P3 单独排期，数据不迁移只复用 API，回滚=恢复个人设置菜单 |
| 与现网 v0.6.x/0.7.0 部署冲突 | 全部向后兼容（env 优先语义 D2-B），现网可先只发 P0 |

---

## 13. 附录：服务卡片 × 依赖 env 映射（P0 只读段的数据源）

| 服务卡 | 依赖项（P0 展示清单） | 门控影响 |
|---|---|---|
| aistack | `AISTACK_ENABLED` / `AISTACK_BASE_URL` / `AISTACK_API_KEY` | 模型专区、aistack 代理、model-center 管理写 |
| team | gateway 可达（注册表 baseUrl） | 团队/成员/网关数据面 |
| kb-app | 注册表 baseUrl+aud / signer AUD_MAP（signer 侧 ConfigMap）/ `UID_SIGNER_EXCHANGE_SECRET`（BFF 侧 Secret，与 signer 同值）/ `INTELLECT_RAG_URL` | 知识数据面、kb-connection |
| rag/dsl/mem | 随 kb-app（保持停用） | — |
| aidevops | `AIDEVOPS_BASE_URL`；uid 态另需 JWKS 4 变量 | 研发专区、aidevops 代理 |
| uid（门户级，暂无卡片） | `UID_AUTH_MODE` / `UID_BASE_URL` / `UID_BFF_ASSERT_KID` / 私钥 PEM | intellect-uid 门控、门户菜单、/uid 代理 |

> 注：uid 目前不在 7 服务清单内但门控影响最大，是否增设第 8 张「uid 断言」卡为衍生决策（建议 P2 一并给出）。
>
> **实施前必读**：API 契约变更、显式 env 判定清单（D2/R4 落地）、逐服务密钥处置矩阵（D1/R10 落地）、验收矩阵（评审发现→用例）见 §15。

---

## 14. 评审记录（第一轮，2026-12-09）

> 评审方式：以代码事实逐条压力测试设计假设（enable 链路、kb-connection 前例、features 缓存连带、env 默认值语义）。
> 结论：**修改后通过**——3 个 P1 已直接回填正文（§5/§6/§10/§11），P2/P3 待实施阶段落实。

### 14.1 发现清单

| 编号 | 级别 | 问题 | 证据 | 处置 |
|---|---|---|---|---|
| R1 | **P1** | 「保存+启用」无活体探测门。调用面接通后坏配置**立即**翻转 features/切流，且无重启缓冲；现状 enable 仅静态校验，`probe` 只做健康展示 | `system-services.ts:480-523`（校验清单无探测）；kb-connection 的 PUT 同样不前置 test（其 `POST /test` 是独立端点） | ✅ 已回填 §6「enable 探测门」+ 新增决策点 D9（建议 force 可选 + 审计标注） |
| R2 | **P1** | `runtimeParams` 只定义了键白名单，**值未校验**——URL 类旁路参数可绕过 baseUrl 的 SSRF 防线 | §5 原稿缺失 | ✅ 已回填 §5：值按类型复用既有校验（isUrlSafe/枚举/格式） |
| R3 | **P1** | P0 原设计「新增 BFF 端点聚合依赖状态」：① 多余（`GET /features` 与 `GET /system-services` 已覆盖数据）；② 泄露面——env 变量名级部署姿态会对全员可见 | `GET /system-services` 无 canWrite 门控（任何登录用户可读） | ✅ 已回填 §10：P0 纯前端实现；依赖明细仅 `canWrite` 渲染，普通成员粗粒度提示 |
| R4 | P2 | D2-B「env 显式设置时优先」语义不可靠：部分参数代码内有默认值（如 `AIDEVOPS_BASE_URL ?? '127.0.0.1:5566'`），env 未设置 ≠ 无值，UI 无法区分显式/隐式 | `aidevops.ts:53` | ✅ 已回填 D2：要求配套「显式 env 判定清单」（非空 `process.env.X` 才算显式；隐式默认型参数按 UI 可覆盖处理） |
| R5 | P2 | 注册表更新无乐观锁，多管理员并发编辑 last-write-wins；kb-connection 已有 revision 先例 | `system-services-store.ts` update 无版本；`kb-connection.ts` PUT 带 revision | ✅ 已回填 §5（revision 字段，P1 实施） |
| R6 | P2 | features 失效不是单点：`kgProbeFailed` 模块状态、uid 断言会话缓存均为连带，漏清则旧配置继续生效 | `features.ts:111-124`；`uid-assertion-exchange.ts` assertionCache | ✅ 已回填 D8：失效范围三件套 |
| R7 | P3 | uid 密钥轮换（`UID_BFF_ASSERT_KID_NEXT` 双槽机制代码已支持）未纳入 UX | `uid-assertion.ts:168-179` | ✅ 已回填 §8 |
| R8 | P3 | AppOwnerCard 去向原稿含糊（两处任选） | §9.1 | ✅ 已定点：应用系统列表页（D5） |
| R9 | P3 | 新增 UI 的 zh/en 词条工作量未列 | §10 | ✅ 已回填每阶段交付判定 |
| R10 | P3 | D1 备选不全：缺「仅状态展示 + 部署侧注入」选项（现网 12-07 交接流程即此形态） | §11 D1 | ✅ 已完善：§15.3 逐服务密钥处置矩阵（A/B/C 三态按服务定点） |
| R11 | P3 | §13 表 exchange Secret 归属表述不清（BFF 侧 Secret 与 signer 同值） | §13 | ✅ 已修正 |

### 14.2 评审中确认的关键代码事实

1. `enable` 端点静态校验清单：URL 合法、aud 白名单、SSRF、元数据黑名单——**无活体探测**（`system-services.ts:480-523`）。
2. `getFeatures()` 首次调用后永久缓存；`resetFeaturesCacheForTests()` 已具备受控失效的函数基础，但连带状态 `kgProbeFailed` 与 uid 断言缓存需一并处理。
3. `getRagBaseUrl()` 每次调用实时读 env（`rag-base-url.ts:4-5`）——C1 可零缓存改动热生效。
4. kb-connection 已具备本方案需要的全部安全构件（vault 加密、revision、候选参数 test、admin/owner fail-closed），方案是**组装既有构件**而非新造。

### 14.3 遗留风险（接受并跟踪）

| 风险 | 接受理由 | 跟踪点 |
|---|---|---|
| UI 值在 env 隐式默认场景下的覆盖可能造成「部署重启后行为漂移」（重启读 env，运行期读 UI 值） | D2-B + 显式判定清单已把窗口压到最小；单租户部署形态下影响可控 | P1 验收用例含「重启前后行为一致」 |
| P0 依赖映射表为前端静态副本，可能与后端判定漂移 | 映射表数据源即各 config 模块的常量，变更频率低 | 每阶段回归时比对映射表与 config 模块 diff |

---

## 15. 评审修订内容（v0.2 新增）

### 15.1 API 契约变更

**`PUT /system-services/:id`** 扩展：

```ts
body: {
  baseUrl?, authMode?, audience?, timeoutMs?, secretEnv?,  // 现状字段
  runtimeParams?,   // 新增：白名单键值对（值经 §5 类型校验）
  secretValue?,     // 新增：只写不读；非空=写入 vault 并建 secretRef，空串=清除
  revision,         // 新增：乐观锁，必填，取自最近一次 GET（评审 R5）
  force?,           // 新增：探测门失败时的显式旁路（评审 R1/D9，审计标注 unverified）
}
```

| 状态码 | 语义 |
|---|---|
| 409 | revision 不匹配（并发编辑冲突，提示刷新重取） |
| 422 | 探测门失败（附探测详情；调用方可携 `force: true` 重试，审计记录「未经验证启用」） |
| 400 | 既有校验 + runtimeParams 值类型校验（评审 R2） |
| 200 | 返回脱敏 view |

**`GET /system-services`** 响应 view 扩展：

- 每参数新增 `valueSource: 'env' | 'ui' | 'default'`（全员可见，支撑 §8 来源徽章）；
- `runtimeDeps`（依赖明细，含缺失变量名）**仅 `canWrite=true` 时返回**（评审 R3，普通成员省略该字段）。

**保存成功后的失效流程（同步执行，评审 R6 三件套）**：

```
1. 原子落盘（临时文件+rename，revision+1）
2. features 缓存复位：cachedFeatures=undefined 且 kgProbeFailed=false
   （改造 resetFeaturesCacheForTests 为内部 resetFeaturesCache，不加 HTTP 端点——D8 内联触发）
3. 若变更涉及 uid 字段：invalidateUidAssertions() 全会话失效（旧断言不得复用）
4. 写审计：changedFields / valueSource / unverified 标记（不含任何值）
```

### 15.2 显式 env 判定清单（D2-B / 评审 R4 落地）

解析层统一规则：**`process.env.X` 存在且 trim 后非空才算「显式设置」**；显式 env 优先于 UI 值，隐式（未设置）时 UI 值接管。逐参数判定与代码默认值：

| 参数 | 代码默认值（env 未设时） | 依据 | UI 值生效条件 |
|---|---|---|---|
| `INTELLECT_RAG_URL` | `http://localhost:9380` | `rag-base-url.ts:6` | env 未设置或空串 |
| `AISTACK_BASE_URL` | 无（缺失即 misconfigured） | `aistack-config.ts:50-52` | env 未设置 |
| `AISTACK_API_KEY` | 无（同上） | `aistack-config.ts:77-80` | env 未设置 |
| `AIDEVOPS_BASE_URL` | `http://127.0.0.1:5566` | `aidevops.ts:53` | env 未设置（默认值场景视为隐式） |
| `ONTOWEB_KG_BASE_URL` | 无 | `kg-config.ts:40-42` | env 未设置 |
| `UID_AUTH_MODE` / `UID_BASE_URL` / `UID_BFF_ASSERT_KID` / 私钥 PEM | 无（缺失即 disabled/misconfigured） | `uid-assertion.ts:119-163` | env 未设置 |
| `AISTACK_ENABLED` / `ONTOWEB_KG_ENABLED` / `TGC_AIHUB_ENABLED` | 未设置 = **false** | `isEnabledFlag`（`features.ts:42-44`） | env 未设置 |
| `INTELLECT_UID_ENABLED` / `AIHUB_ENABLED` | 未设置 = **true** | `isEnabledByDefault`（`features.ts:47-53`） | env 未设置（显式 `'false'` 恒优先于 UI 值） |

UI 呈现规则：判定为「显式 env」的参数在表单中**置灰**并显示「由部署环境覆盖」；解析层硬性遵守本表，不允许页面绕过。

### 15.3 逐服务密钥处置矩阵（D1 / 评审 R10 落地）

处置三态：**A** = vault 化（UI 可写值，加密落盘）；**B** = secretEnv 变量名（现状，页面只配变量名）；**C** = 仅状态展示 + 指引部署侧注入（UI 不出现值输入框）。

| 服务 / 参数 | 密钥 | 处置 | 阶段 | 理由 |
|---|---|---|---|---|
| aistack `AISTACK_API_KEY` | 服务账号 Key | **A** | P1 | 用户高频痛点（本次实测即被它卡住）；本地与现网都需要 UI 化 |
| kb-app 服务 Token | kb 连接令牌 | **A**（现状即 A） | P3 融合 | kb-connection 已 vault 化，纯复用 |
| uid 私钥 PEM（含 KID） | Ed25519 私钥 | **C → A** | P2 状态提示 / P4 vault | 敏感度最高，vault 化前单独安全评审 |
| aidevops `AIDEVOPS_SERVICE_CLIENT_SECRET` | 过渡态服务密钥 | **C** | P2 | 过渡态生命周期短；目标态（uid 断言）无密钥 |
| aihub / tgc-aihub 断言私钥 | Ed25519 | **C** | P2 | 集群 Secret 托管，12-07 交接明确属部署侧 |
| team / rag / dsl / mem / kg | 无密钥 | — | — | secretEnv 为空，无处置需求 |

### 15.4 验收矩阵（评审发现 → 用例）

| # | 来源 | 用例 | 期望 |
|---|---|---|---|
| A1 | R1 | 保存指向不可达地址的消费面参数（如 AISTACK_BASE_URL 改为死地址） | 422 + 探测详情；`force:true` 可保存且审计含 unverified |
| A2 | R1 | enable 已接通调用面的服务且探测失败 | 同 A1；探测通过则正常启用 |
| A3 | R2 | runtimeParams 的 URL 类键填云元数据地址 / 非 http 协议 | 400，走 §5 类型校验 |
| A4 | R3 | 普通成员 `GET /system-services` | 响应无 `runtimeDeps`；管理员请求完整返回 |
| A5 | R5 | 两个会话并发保存，后者持旧 revision | 409 冲突 |
| A6 | R6 | 页面写入 AISTACK_API_KEY | `features.aistack` 即时翻 true，无需重启 |
| A7 | R6 | 保存 uid 配置后立即发起请求 | 旧断言缓存失效，重新换取 |
| A8 | R4 | env 显式设置时修改对应 UI 值 | UI 值不生效且徽章=「env」；env 移除（重启）后 UI 值接管 |
| A9 | §14.3 | UI 值生效状态下重启 BFF | 行为一致，无漂移 |
| A10 | R7 | kid_next 双槽轮换流程 | UI「下一把密钥已就绪/切换中」状态正确流转 |
| A11 | 回归 | 无 UI 值的部署跑 BFF 全量单测 + 各代理回归 | 与 v0.7.0 行为完全一致（「无 UI 值=现状」硬验收） |
