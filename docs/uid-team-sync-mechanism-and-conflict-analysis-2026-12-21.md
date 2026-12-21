# intellect-uid 启用/未启用：kb-app·rag·mem·dsl 用户同步机制差异与双源冲突面分析（2026-12-21）

> 缘起：用户两问——①启用/未启用 intellect-uid 两种情形下四服务用户同步机制的差异；
> ②是否存在 uid 与 intellect-team 同步到 intellect-kb-app 的冲突问题。
> 方法：四仓源码探查（agentui BFF/kb-app/rag/mem+dsl 各一独立走查）+ uid 仓设计文档
> 三篇（A1/A10 补充/A7）+ 断言链契约手册 + 产线 env/DB 实证（wust-b 集群）。
> **结论时点=2026-12-21 产线态**：#20 治本（同步链 admin→owner 映射）、#22 残余（BFF
> wust-sso 接 idp token store）、dsl 断言键下发任一落地都会改变 §6.2/§4 结论，届时以
> 本文锚点重核。
> 证据等级：**A**=代码/配置/DB 直证（附锚点）；**B**=仓内设计文档；**C**=推断待联调。

---

## 0. 先立坐标：两条同步链的本质

| | **未启用 uid（基线）** | **启用 uid（产线现状）** |
|---|---|---|
| 身份真源 | intellect-team 库（members/teams/team_memberships） | intellect-uid（person/unit/team/成员关系主数据） |
| 同步载体 | **kb-app 只读直连 team 库轮询投影** | **kb-app 经 uid `/api/sync/*` M2M 拉取**（outbox push 对账面未启） |
| 请求身份凭据 | 裸 `X-Intellect-*` 头（内网信任） | X-UID-Assertion（Ed25519 JWS，30s）+ 伴签头 |
| 投影写者 | kb-app（identity_* 唯一写者） | 同左（换上游） |

结构事实：**四服务里只有 kb-app 是身份投影的写者**——rag 仓全量检索证实 `identity_*`
表 INSERT 为零；mem 明言"只做验签+解析 claim，无人员镜像表"（uidassertion.go:5-6）；
dsl 无写入无同步（identity_source.go:22-24）。所以"同步机制差异"=**kb-app 同步源切换**
+ **各服务请求路径身份凭据收口**。

产线实证（wust-b）：`KB_IDENTITY_MODE=uid`（kb-platform/dsl 同值硬约束，values-aiwust:485/:535）、
`MEM_IDENTITY_SOURCE=db`、rag-go/mem 断言三键全下发、`identity_tenant` 254da14c
`source='uid'`、identity_user 14 行/identity_link 15 行（全部 source='uid'）在库。

## 1. kb-app：同步器换源（差异最大）

| 维度 | 未启用（`KB_IDENTITY_MODE=team`） | 启用（`=uid`，产线） |
|---|---|---|
| 同步源 | `TeamSource` 只读直连 team 库；启动全量+**1min 增量**+24h 全量；成员关系**整表重算** | `UIDSource` 调 `/api/sync/{persons,teams,projects,team-memberships,project-memberships}`（M2M）；**组织级 seq 水位**（identity_uid_state.last_seq，五对象全成功才推进）；单周期默认 **5m**；删除靠条目 `deleted=true` |
| 租户行 | 首次同步无行时 `NewID()` **随机建**（R-04） | `Syncer.ensureTenant` 上游 1:1 唯一租户（现网=254da14c） |
| ensure-shell | local 档=三件套（user 壳+per-user 租户+owner 行） | **上游档只建 identity_user 壳**（shell.go:87-89："租户/成员关系等同步投影（fail-closed）"）；连带 rag-go ensure-shell：tenant_id 恒传 per-user localID、不给企业租户建行（issuance.go:295-304，role 上游档传空=rag 侧只读门控跳过成员写） |
| 请求路径兜底 | resolve 可单条按需拉 team 用户镜像 | uid 无单条查询→resolve 直接 ErrNotFound（resolve.go:90-94），**全靠定时同步** |
| 入站身份 | 裸头无条件信任（历史形态） | **断言通道最优先**（存在必须验，坏断言 401 不降级）；且 `headerTrustOK`：配了断言/JWKS 后裸头**必须带 Service-Token==HeaderTrustToken 才可信**（F-DN-03 收口，middleware.go:284-296）。产线注记：kb-platform 自身 uidAssertion 块**注释未启用**（values-aiwust:167-172），现走伴签头通道 |

## 2. rag：成员写路径停摆+读路径换视图（差异最结构性）

rag 自身**无任何用户同步器**（uid-api/SyncFromUID 全仓零命中）。差异=成员写入许可与读取来源：

| 维度 | 未启用（local 档） | 启用（uid 档+014 兼容视图） |
|---|---|---|
| 建行能力 | 四条全通：自注册 `RegisterUser`（一事务 user+tenant+membership+folder）、admin 建户、ensure-shell（成员写开）、migrate-data | **成员写全面停摆**：注册撞 014 只读视图**整事务回滚**（user_write.go:100-104 注释明示）；ensure-shell 成员写按 `membershipWritesEnabled()`（=IdentityMode()=="local"）跳过，只留 per-user 壳（usershell_routes.go:74-78 锁死 tenant_id==user_id） |
| 成员读取 | 直接查 legacy 表 | migration 014：`tenant_membership/team/project` 改名 legacy_* 并替换**只读视图**（SELECT identity 投影）；双闸=`KB_IDENTITY_MODE∈{team,uid}`（或 KB_AGENT_LOOP=intellect-team，identity_compat.go:82）**且** `RAG_IDENTITY_COMPAT_VIEWS=on`（identity_compat.go:80-88） |
| 请求身份 | legacy 头即身份（withIdentity 不查库）；**端口可达即可伪造 X-Intellect-\*（A1 R-13，无来源信任校验）** | 三通道优先级：网关卡→身份头（带 X-UID-Assertion 则 EdDSA 验签，claims 只注入 PrincipalUUID/Act/AuthVersion，**user/tenant 仍取头**）→api-token 回退；`RAG_LEGACY_HEADERS_ENABLED` 缺省 true（过渡双轨）；断言不一致仅告警不拒（identity.go:255-265）。伪造面=伴签收口不彻底（头仍取值），根治待断言全量切换 |
| tenant 表 | 注册链可建 | **不转视图**（rag 独占可写列）；ensure-shell 建 per-user 壳；企业租户行等 kb-app 投影 |

## 3. mem：校验源从 off 到 db+断言（fail-open → fail-closed）

| 维度 | 未启用 | 启用（产线实证） |
|---|---|---|
| 身份校验 | `MEM_IDENTITY_SOURCE=off`（默认）=只信头零校验（fail-open） | **`=db`**（产线）——identity_reader **只读硬约束**（db.go:16-19）直读四对象：identity_link/identity_user/identity_user_effective/identity_membership_effective；判定序 fail-closed：unknown_user→user_disabled→tenant_mismatch→membership_missing→scope_denied，源不可用 503 |
| id 处理 | （off 无解析） | 剥 `mem_`→identity_link 映射 32hex→本地直认（双 id 空间归一最完整） |
| 断言 | 无 | `MEM_UID_ASSERTION_PUBLIC_KEY`+`MEM_UID_EXPECTED_ISSUER`+`MEM_UID_EXPECTED_AUD` 三键（aud 代码默认 mem，产线覆盖 kb-app=全场单 aud 口径）；只收 EdDSA 拒绝降级；**av/auth_version 双读=上游强制下线的即时执行点**；`MEM_LEGACY_HEADERS_ENABLED` 缺省 true（产线未设=旧头仍放行）；可信 principal 只来自已验签断言 |
| 同步 | — | **无同步器**：api 档=按需单条拉取非同步；投影行全靠 kb-app（#21/#22 补 0000 投影+闸回开的写入方在 kb-app）；`MEM_ADMIN_KEY` 管理面权限分离与身份闸正交（空则回落 MEM_API_KEY+WARN） |

## 4. dsl：无用户表，权限源切换（差异最小）

dsl 无用户表、无同步职责（user_tenant 只读，全仓无 INSERT）：

| 维度 | 未启用 | 启用（`KB_IDENTITY_MODE=uid`） |
|---|---|---|
| 权限源 | Mode B：读 rag 旧 `user_tenant`；团队/项目可见性恒 false | Mode A（team/uid **2026-12-09 并档同语义**，identity_source.go:44-50）：读 `identity_membership_effective`；团队/项目粒度校验仅 Mode A 有 |
| 请求身份 | X-DSL-Token 共享令牌（**无用户身份**，身份取请求体 tenant_id/user_id）；JWT 通道可选 | 同左 + X-UID-Assertion 通道（`DSL_UID_ASSERTION_PUBLIC_KEY`+AUD 默认 dsl+ISS 默认 uid，**代码已备**）；**dsl 完全不信任 X-Intellect-Tenant/User 头**（全仓仅存 X-Intellect-Act）；body tenant_id 与 claim org 不一致 403 |
| 产线实证 | — | dsl-service 仅配 `DSL_AUTH_TOKEN`——断言键**未下发**（代码就绪待发版三键随批）；dataflow `/ingestion/pipeline/run` 走共享令牌、租户归属来自 run inputs 元数据（不校验归属，数据面内部通道与用户同步正交） |

## 5. agentui BFF：两态中的常量角色

BFF **从不写任何下游身份表**（identity_*/tenant_membership 在 bff/src 零写点）：
登录链与 uid flag 无关（分支只看租户 authMode：企业版 intellect-team/社区版 rag-go）；
`INTELLECT_UID_ENABLED`（叠加 UID_AUTH_MODE=gateway+断言密钥，features.ts:94 与
uid-assertion.ts:121-227 fail-closed）只 gate `/uid/*` 反向代理入口；身份以五头+成对
Service-Token 透传；可选换 X-UID-Assertion（`BFF_IDP_PASSTHROUGH_ENABLED`+signer
exchange 键控制，**不受 uid flag gate**）。uid 侧用户绑定=uid 收到带 idp_sub/idp_login
线索的断言后**惰性自绑**（BFF 只拉不推）。`UID_TENANT_ORG_MAP` 唯一作用=租户→断言
org 映射（防多租户共用 org 的 403 闸）。

## 6. 冲突问题：三类冲突面逐层判定

**结论速览（直答第二问）**：

| 冲突面 | 判定 | 一句话 |
|---|---|---|
| 同步器级并发双源 | **不存在**（A） | 模式互斥单选+team DSN 未配+推拉不重叠+投影零残留 |
| 行级双写者并立 | **存在实锤**（A/B） | #20 人工行(source='local')与 uid 同步行同表并立，1303027 一人两行且角色分歧 |
| 设计级回退/混合期 | **潜伏**（B/A7 预告） | 回退=破坏性覆盖；跨源双身份无自动合并；uid↔team 键耦合位未激活 |

### 6.1 同步器级并发双源——**不存在**（四道结构保证，A 级）

### 6.1 同步器级并发双源——**不存在**（四道结构保证，A 级）

1. **模式互斥启动固化**：KB_IDENTITY_MODE 启动解析一次（写错失败不降级），分派单选
   switch 只构造一个 Source（server.go:294-297）——team 轮询与 uid 拉取不可能同时跑。
2. **产线 team 源零残留**：生产 kb-platform env 无 KB_IDENTITY_TEAM_DB_DSN。
3. **推/拉不重叠**：uid 库 app_registry 实查 `intellect-kb-app`=`api_pull` 无推送端点
   （apppush.go endpointOf 缺配置=manual turn）；ia-intellect-team 同为 no-push——
   uid→team 间接二跳也不存在。
4. **投影无双源残留**：identity_link 全部 source='uid'（member×10+team×5），零 team-era
   行；identity_conflict=0。

### 6.2 行级双写者并立——**存在实锤**（uid 同步行 vs 人工修复行）

identity_user 14 行中 4 行 `source='local'`（created_at=2026-12-21，与台账 #20 止血
"0000 补 owner 行[4 个 gateway admin]"吻合→**归因=人工 SQL，B 级**[SQL 存档在产线
/tmp/rag-owner-fix-2026-12-21.sql，本机未复核]），与 uid 同步 10 行同表并立：

| 人（判定依据） | uid 行 | 人工行 | 角色分歧 |
|---|---|---|---|
| 工号 1303027（uid link external_id 与人工行 display_name 同为 1303027，**强对应 A**） | b428d624…（tenant normal×2+team member） | 3c53f7c5…（**tenant owner**） | **一人两行且人工行权限更高** |
| simon（member mem_a4e3d7e16e2ad0cb 的 bare id 直接作 identity_user.id/display=simon；uid 行 a1a068be=F-UI-01 实证=顾进广；同一登录会话在 F-UI-01 报告中同时记录"顾进广账号"与 display=simon → 两行同属一人的推断升 **B 级**[同会话双标识，仍以账号台账终核为准]） | a1a068be…（tenant normal） | a4e3d7e16e2ad0cb（**tenant owner**，rag 侧 tenant_membership 0000 owner 挂此行） | 疑似一人两行（B） |

风险三点：①解析选行歧义——但**实证 header 通道根本不查 identity_link**（middleware.go:254-257
原样透传 hdrUser/hdrTenant；sub→本地 id 映射只存在于断言通道 middleware.go:233-239），
两套 id 空间互不相交而非"各自命中"：header 用户（mem_a4e3d7e16e2ad0cb）对全部投影消费方
（mem db/api、dsl Mode A、rag 014 视图、kb 断言通道与 joined 类路由）不可见，uid 行
（工号键）对 header 通道同样不可见；②人工行游离于 uid 同步水位之外（disableObsoleteMemberships
只管自己写的行，不对账不清算）；③identity_conflict 不记账（该表只记 email 冲突，人工行
未走任何冲突通道）。**这是数据修复旁效打破"identity 域 kb-app 唯一写者"约束，不是两路
同步器打架。**

**28 行构成解析（评审轮闭合，替换"未深查"注记）**：team 8（三团队 224578b6×4/2968a136×2/
967c7e40×2）+ tenant normal 16（uid 同步成员关系，同人可多行）+ **tenant owner 4（=#20
人工行齐额**，四 local 用户各一条）=28。a1a068be 出现 tenant normal ×2 即 uid 期同人
多成员行，非脏数据。

**当前实际影响面（为何产线无故障）**：双行并立目前**无即时业务故障**——F-UI-01 回归
全链通过（建库→解析→检索）。原因：UI 面请求经 BFF 注入租户 0000，rag 侧放行依赖
#20 修复的 rag `tenant_membership`（mem_a4e3d7e16e2ad0cb→0000 owner 行）而非 kb-app
identity 投影；uid 行仅供 kb 投影域（254da14c 成员关系）。口径分裂是**潜伏**：
任何切换到"按 identity 投影放行"的消费路径（mem db 档对 mem_a4e3d7e16e2ad0cb 无
link→unknown_user；dsl Mode A 对该 id 查 identity_membership_effective 查空）都会
403——即**登录账号在 identity 域没有 uid 身份**，现有放行全靠 rag 侧 legacy 行兜底。
（另注：identity_membership 28 行中 a1a068be 出现 tenant normal ×2（跨两个租户行），
本文未深查其构成，读者勿当作零分歧事实。）

### 6.3 设计级回退/混合期风险（A7 已预告，触发才现）

1. **回退非无损**：切回 team=整表重算 `disableObsoleteMemberships` 停用 uid 期成员行+
   随机租户建行（R-04）——对 uid 期数据破坏性覆盖。A7 §0"双源 shadow 对账→灰度→回退"
   **未实现为双跑**（代码单 Source 构造），回退开关=整链换源。
2. **跨源双身份无自动合并**：identity_link 按 (source, external_id) get-or-create，同一人
   team 期（mem_\<16hex\> 键）与 uid 期（工号键）必然两行；identity_conflict 只记不并。
   现未发生只因 team 行已清干净。
3. **uid↔team 键耦合点（未来真冲突位）**：uid autolink/推送用 team external_identity 契约
   键且 uid **不能创建** team member（R-14，sync_api 对 member_external_id 做 exists 校验
   404 unknown_member）；现网 external_identity 仅 2 条绑定（14 用户中 12 未绑）。若未来
   同开"uid→team 推送"+"kb-app team 源"才真正两路交汇。

## 7. 建议（按优先级）

1. **P1 收敛 #20 人工行与登录账号的 uid 身份缺口**（两件事一体）：登录账号
   （mem_a4e3d7e16e2ad0cb）在 identity 域零身份的根治=**uid 断言链启用+uid person 的
   IdP/member 绑定回填**（BFF 断言已携带 idp_sub/idp_login 线索，uid 惰性自绑机制在位
   ——uid.ts:354-370；即 A1 R-02/S-3 闭环），而非再插行；4 条 source='local' owner 行
   并档（补 identity_link 或改由 uid 主数据承担 owner 角色），人工行今后不再直插
   identity 表。**前置验证**：断言通道启用后 SubjectResolver 对 sub=intellect:{memberId}
   的映射键（member id vs idp_unified_id vs 工号）与 uid person.idp_unified_id 在位率
   ——决定自绑能否闭环（本分析未实证，列为切换门禁）。
2. **P1 回退 runbook 前置**：回退 team 模式前必须先冻结 uid 源+导出投影快照+显式
   seed 租户行（R-04）；将 rehearse-identity-cutover.sh 扩为回退预演脚本。
3. **P2 双身份检测**：identity_conflict 增加"同 display/同工号跨 source"记账；同步器
   对 manual 行 WARN（或纳入 disableObsolete 候选清单人工确认）。
4. **P2 dsl/mem 断言键随发版下发**（rag-go/mem 已配，dsl 代码就绪未配；iss 显式覆盖
   铁律见断言链手册 §4）。
5. **P3 演进项**：aud 按面细分（rag/mem/dsl）、uid member.ensure 能力（R-14）、
   external_identity 绑定回填闭环（S-3）、header 通道原样透传的收敛
   （断言全量切换后移除裸头通道，A1 R-13 同族）。

## 8. 证据锚点索引

| 结论 | 锚点 |
|---|---|
| 模式互斥单选 | kb-app internal/server/server.go:294-297；internal/identity/identity.go:43-66（ResolveMode） |
| team/uid 同步源 | kb-app internal/identity/team_source.go:13-21；uid_source.go:43-49,166-234,425；scheduler.go:38-70 |
| ensure-shell 上游档只建壳 | kb-app internal/identity/shell.go:47-95（:87-89 分支）；internal/issuance/issuance.go:246-255,295-304 |
| rag 014 视图双闸 | rag internal/schemamigrate/identity_compat.go:49-55,80-88,145-177 |
| rag 注册撞视图回滚 | rag internal/metadata/user_write.go:98-105 |
| rag ensure-shell 门控 | rag internal/adminusers/ensure.go:120-133,185-187；httpapi/usershell_routes.go:39,74-80 |
| rag 三通道闸序 | rag internal/httpapi/routes.go:463-531；identity.go:89-128,219-265；auth_apitoken.go |
| mem 只读四对象/判定序 | mem internal/identity/db.go:16-19,127-177；identity.go:35-48,100-102,127-201 |
| mem 断言链 | mem internal/identity/uidassertion.go:29,106-131,146-209；handler/identity.go:78-84,175-198 |
| dsl 并档/权限源 | dsl internal/permission/identity_source.go:44-59,97-145；database_source.go:33-46 |
| dsl 断言/令牌三通道 | dsl cmd/dsl-service/internal/server/uid_assertion_intellect.go:47-122；auth.go:6-32；jwt_intellect.go:60-71,136-138 |
| BFF flag 语义 | agentui bff/src/services/features.ts:48-51,86,94,126-149；middleware/uid-gate.ts:16-28；routes/uid.ts:336-370,482-483 |
| BFF 不写身份表 | agentui bff/src（identity_*/tenant_membership 零写点；仅 proxy.ts:99-100/adapter:556 注释） |
| 断言换取条件 | agentui bff/src/services/uid-assertion-exchange.ts:97-134；idp-config.ts:48,62-68 |
| 产线 env | KB_IDENTITY_MODE=uid（kb-platform+dsl）、KB_IDENTITY_UID_*（M2M）、KB_UID_ASSERT_*、RAG_UID_*、MEM_IDENTITY_SOURCE=db、MEM_UID_*（wust-b 实查，本批） |
| 产线 DB | identity_tenant 2 行（254da14c source=uid/0000 source=local）；identity_user 14（10 uid+4 local）；identity_link 15 全 source=uid；identity_membership 28；tenant_membership 22；identity_conflict 0；uid 库 app_registry 7 应用（kb-app=api_pull 无推送端点）、external_identity 仅 intellect×2 |
| 设计文档 | uid 仓 docs/analysis/2026-12-05-sso-login-impact-on-cross-service-identity-sync.md（A1）；2026-12-05-uid-first-login-provisioning-and-service-collaboration.md（A10 补充）；2026-12-05-kb-app-intellect-uid-identity-source-plan.md（A7）；agentui docs/uid-assertion-chain-manual.md（#22） |

## 附录：评审轮记录（两轮）

**初审（写档后自查，7 项全修）**：R-1 §6.2 补当前影响面注记；R-2 §6 补结论速览表；
R-3 28 行构成注记；R-4 结论时点声明；R-5 §2 补 A1 R-13 伪造边界；R-6 双闸表述补
KB_AGENT_LOOP；R-7 simon 双行证据分级。锚点抽查 10 处全实（user_write.go:98-105/
identity_compat.go:80-88/headerTrustOK:284-296/shell.go:87-95/issuance.go:295-304/
resolve.go:88-96/ensure.go:184-188/mem identity.go:98-103/dsl identity_source.go:44-51/
features.ts:94）。

**终审（按初审遗留开放项深挖，3 项以事实闭合）**：
1. **28 行构成解析闭合**（原 R-3"未深查"）：team 8+tenant normal 16+tenant owner 4
   =28；owner×4 与 4 条 local 行一一对应=#20 人工行齐额；a1a068be 双 tenant 行=uid 期
   同人多成员行，非脏数据。
2. **header 通道不查投影实证**（修正初审"两套 id 空间各自命中"表述）：middleware.go:254-257
   header 通道原样透传（hdrUser/hdrTenant 不经 identity_link），sub→本地 id 映射仅在断言
   通道（:233-239）——双行歧义的现症影响面收敛为"投影消费方"（mem/dsl/rag 视图/kb
   断言通道与 joined 类路由），header 主链路不受影响。
3. **simon 双行推断升 B 级**：F-UI-01 报告同一登录会话双标识（顾进广账号+display=simon）
   交叉锚定；仍保留"以账号台账终核为准"。
 |
