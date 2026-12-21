# 登录账号 uid 身份缺口根治方案：断言链启用 + person 绑定回填 + #20 人工行并档（2026-12-21，评审通过稿）

> 缘起：uid-sync-guard 批 REPORT §2 R6-UG-06 登记——P1 建议"登录账号 uid 身份缺口根治"
> （断言链启用+person 绑定回填）与人工行并档=产线数据/uid 侧动作，另批处理。本文即该另批的
> 实施方案。
> 方法：四仓并行代码走查（agentui BFF / intellect-uid / intellect-auth / intellect-kb-app）
> + uid-signer、自绑匹配键、kb ResolveUserID、生效视图等载重锚点逐条亲验 + 评审轮修正
> （见 §8）。底档=docs/uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md §7.1。
> 证据等级：**A**=代码直证（附锚点）；**B**=仓内设计文档；**C**=推断待产线核验。

---

## 0. 结论速览

| 批次 | 仓 | 性质 | 内容 | 前置 |
|---|---|---|---|---|
| Phase 0 | 产线 | 只读核验 | 门禁 SQL 清单（§2） | 无 |
| Phase 1 | intellect-uid | 数据回填+代码小改 | bind-idp 认领、新增 `uid bind-member` 批量绑定、自绑匹配键修复、kb 重同步验证 | Phase 0 |
| Phase 2 | agentui BFF+部署面 | 代码+配置 | wust-sso 接 idp token store、断言注入扩面（带在位探测）、Secret/env 清单、灰度 | Phase 1 |
| Phase 3a | 产线数据 | 数据动作 | 4 关键人身份统一（uid 行齐备、断言身份可用）；人工行**保留** | Phase 1 |
| Phase 3b | intellect-uid + kb-app | 代码批 | tenant owner 角色上游化（uid 主数据承担 owner，**并档前置**） | Phase 3a |
| Phase 3c | 产线数据 | 数据动作 | 人工行停用销账（依赖 owner 经 uid 行生效） | Phase 3b |

依赖链：Phase 1 → Phase 2（断言解析落在 person 主数据上才有意义）；Phase 1 → 3a → 3b → 3c
（评审修正：**owner 上游化是人工行停用的硬前置**，见 §5 与 §8-F1/F2）。

## 1. 探查实证：键位全景与切换门禁结论

### 1.1 五个 id 空间映射链【A】

```
Casdoor(intellect-auth)            intellect-team          intellect-uid person                  kb-app identity 投影
user.Name（登录名，OIDC sub） ──→ identities(issuer,sub) ──→ account_name（唯一键）
user.Id（UUID，OIDC 不暴露）  ───────────────────────────→ idp_user_uuid（唯一键）
user.Cas（学工号，userinfo        members.id = mem_xxx   ←── external_identity(                 →→ identity_link(external_id=
  以 unified_id 暴露）                  │                       provider=intellect,                person_no) → identity_user.id
                                       │                       external_id=member_id)             =32hex 随机
                                       └─────────────────────→ person_no/staff_no ────────────→ identity_user.unified_id
                                                                 principal_uuid ───────────────→ identity_user.principal_uuid
```

关键事实【A】：uid 建号 `Name=AccountName, Cas=学工号, ExternalId=PersonNo`
（internal/app/outbox.go:626-638），`AddUser` 返回 `user.Id` 作 `idp_user_uuid`
（internal/idp/idp.go:31）；认领同写 `existing.Id`（internal/app/person_idp_claim.go:260）。
**`idp_user_uuid`=Casdoor `Id` 列，而 OIDC `sub`/BFF `idp_sub`=`Name` 列，两列永不相等。**

### 1.2 断言链两条铸造通道【A】

| 通道 | 签发方 | aud | sub | idp 线索 | 触发面 | 产线状态 |
|---|---|---|---|---|---|---|
| BFF 自签 | BFF（`UID_BFF_ASSERT_*`） | `uid` | `intellect:{memberId}` | `idp_sub`=OIDC sub=`user.Name`、`idp_login`=preferred_username（bff_idp_session→idp-token-store） | `/uid/*` 反代 | env+密钥已下发；idp 线索为空（wust-sso 不写 store） |
| signer 换取 | uid-signer（`cmd/signer`） | `kb-app` | **`unified_id`（学工号）优先，OIDC sub 兜底**（handler.go:323-326） | 无 idp claim | `/proxy/v1/*` | 缺 `UID_SIGNER_EXCHANGE_SECRET`/`bff_idp_session`，未流动 |

### 1.3 消费端解析矩阵【A】

| 消费方 | sub 解析键 | `intellect:{memberId}` | `sub=学工号` |
|---|---|---|---|
| uid 自身网关 | 前缀剥离→external_identity→失败则 `idp_sub` 自绑（identity.go:87-162） | ✅ | ✅ unified_id/学工号兜底 |
| kb-app | `identity_user.(id\|principal_uuid\|unified_id)` 三列，无前缀剥离（store_sync.go:184-204；注释明示"签发方可能优先 IdP unified_id"） | ❌ 必 401 | ✅ 命中 unified_id |
| rag-go | claims.sub→PrincipalUUID 注入（user/tenant 仍取头） | ⚠️ 部分消费 | ✅ |
| mem/dsl | principal 只来自已验签断言；dsl 只比对 org | — | ✅ |

### 1.4 六项门禁结论（原分析"未实证"项已代码级钉死）

- **G1 ✅** signer 换取链 `sub=学工号` 与 kb-app `unified_id` 列天然咬合（uid 同步已把
  `IdpUnifiedID` 写入该列，uid_source.go:543-544,561-562）；A10 目标态 `sub=principal_uuid`
  在 kb-app 亦原生可用。断言链无需改 kb-app 解析代码。
- **G2 ❌ 断点一** uid 惰性自绑匹配键 `idp_sub == person.idp_user_uuid`
  （identity.go:102 + sql_portal.go FindPersonByIDPSubject）在真实口径下永不命中
  （`Name≠Id`）——2026-12-08 文档 §3 预警证实。机制在位、闭不上环。
- **G3 ❌ 断点二** `intellect:{memberId}` 只有 uid 网关认识；流到 kb 面（aud=`kb-app`）
  必 401。两通道 sub 格式各自正确、不可互换——不得混用。
- **G4 ❌ 断点三** 产线 wust-sso 登录（网关 `/api/oauth/*`）不写 BFF idp token store
  （auth.ts SSO 回调仅 `recordImtSession`，不落 store）→ exchange 无 subject_token，
  断言不流动。即 #22 残余。
- **G5 ⚠️** `idp_unified_id`/`external_identity` 在位率待产线 SQL 实测（§2）。批量回填
  工具缺位=14 用户仅 2 条绑定的结构性原因（A1 R-02"批量绑定脚本"缺口）。
- **G6 ⚠️** tenant owner 在 uid 模式无上游载体：uid 无 tenant-membership 同步对象、
  person 载荷无角色字段，kb 租户档派生封顶 admin（LEADER→admin，sync.go:871-888）；
  kb 管道已备 owner 直通（`normalizeUpstreamRole(ScopeTenant,"owner")`，conflict.go:29-48），
  只欠上游喂数。**且本地无法兜底**：`kb_membership_ext.role_local` 提权不生效（§8-F1）。

## 2. Phase 0：产线门禁核验清单（只读）

```sql
-- ① uid 库：person 三元组/学工号在位率（G5）
SELECT COUNT(*) total, SUM(idp_unified_id<>'') has_unified, SUM(idp_user_uuid<>'') has_uuid,
       SUM(account_name<>'') has_acct, SUM(person_no<>'') has_pno
FROM person WHERE org_code='wust';
SELECT person_no, account_name, staff_no, idp_unified_id, idp_user_uuid, status
FROM person WHERE org_code='wust' AND status IN ('active','pending_account');
SELECT provider, external_id, person_id, status FROM external_identity WHERE org_code='wust';

-- ② auth 库（Casdoor，表名按实际 schema）：Name/Id/Cas 三列对齐（G2 终核）
SELECT name, id, cas FROM users WHERE owner='wust';   -- 预期 name<>id 且 cas=学工号

-- ③ kb 库：投影填充率 + 人工行与冲突台账现状
SELECT id, source, principal_uuid, unified_id, display_name FROM identity_user;
SELECT entity, local_id, kind, detail, resolved FROM identity_conflict WHERE resolved=0;
SELECT * FROM kb_user_ext;   -- 本地禁用/归档落点核查

-- ④ team 库：SSO 绑定链可读性（bind-member 匹配链①的锚）
SELECT issuer, sub, member_id FROM identities;  -- 表/列名按实际 schema
```

判读：① 覆盖 4 个 #20 关键人且 ② `cas` 齐全 → Phase 1 可全自动回填；缺学工号者走人工
建档清单（bind-member 弱匹配只出报告不自动绑）。

## 3. Phase 1：uid 侧回填批

### 3.1 person↔IdP 三元组回填（现成工具）

`uid bind-idp`（cmd/uid/bindidp.go）：dry-run 出清单 → `--apply --person-ids` 分批认领
（每批 ≤200、人间隔 100ms）。若现版只扫 `pending_account`，加 `-all-unbound` 开关
覆盖 active 但三元组为空的人员（小改）。

### 3.2 新增 external_identity 批量回填 CLI `uid bind-member`（本方案唯一新增工具）

- 匹配链（置信度递减，只自动绑高置信）：
  - 链①（强）：team `identities`（issuer,sub→member_id）+ Casdoor `sub=Name`→
    `user.Cas=学工号` → person 按 `unified_id` 命中 → 绑 `(provider=intellect, external_id=member_id)`；
  - 链②（强）：member 工号字段 ↔ `person_no/staff_no` 精确相等；
  - 链③（弱）：display_name/email 撞名 → 只出候选报告不自动绑（与 `cross_source_identity`
    只记不并同口径）。
- 数据面：team 侧只读（库或 admin API），auth 侧经 uid 既有 IdP REST（internal/idp/idp.go）。
- 实现：复用 `BindExternalIdentity` service 层（保审计 `identity.bind`、provider=intellect
  校验、left/graduated 拒绝）；风格对齐 bind-idp：缺省 dry-run、`--apply` 分批、幂等
  （已绑跳过）、一人多 member 键冲突转人工清单。
- 产出：绑定报告 + 未匹配清单（进台账，人工建档输入）。

### 3.3 自绑匹配键修复（G2 根治，代码小改）

`autoBindIdentity`（internal/app/identity.go:87-143）查找序扩为**两段式**（评审修正，
见 §8-F3）：

1. `FindPersonByIDPSubject(org, idp_sub)`——`idp_user_uuid` 精确匹配（现行为保留）；
2. 未命中 → 新增按 `account_name` 精确匹配（org 内唯一键 `uk_account_name`；
   `account_name` 的定义就是 IdP 登录名且与 Casdoor `Name` 同源同值，person_idp_claim.go:254-259
   注释明示"下游按它认人"）；
3. 仍未命中/多命中 → 403 fail-closed 不变。

两段式（而非 OR 合并）的理由：保留"多命中即放弃"语义（ErrAmbiguous fail-closed），
避免 `idp_user_uuid` 与 `account_name` 各命中一行时的合并歧义面；与代码注释
"登录名不唯一不能作绑定依据"不冲突——`idp_login`（preferred_username）仍不参与绑定，
参与匹配的是有唯一约束的 `account_name` 对 `idp_sub`。唯一性大小写口径按存储层唯一
索引实现（若 lower 唯一则查询归一）。配套单测：两种命中序 + 未命中/多命中语义钉。

### 3.4 kb 重同步验证

触发 kb-app 全量同步：4 关键人 identity_user 行 `unified_id`/`principal_uuid` 非空；
`cross_source_identity` 出现 4 条配对（Phase 3 输入）；`/api/sync/*` stats Conflicts
计数符合预期；detectForeignRows 对 4 条 `source='local'` 行继续 `foreign_source_row`
记账（预期行为，Phase 3a 前不消除）。

## 4. Phase 2：断言链启用批（agentui BFF + 部署面）

### 4.1 wust-sso 登录接 idp token store（G4 根治，#22 残余）

| | 方案 A：网关回传 IdP 令牌 | 方案 B：BFF 并行自有 OIDC 流（**推荐**） |
|---|---|---|
| 改动 | intellect-team `/api/oauth/callback` 响应加 IdP token 字段 + BFF 存 store | 纯 agentui 仓：SSO 回调成功后会话无 idp 线索 → 302 BFF 自有 `/auth/idp/login`（ia-agentui client，`BFF_IDP_ISSUER/CLIENT_ID` 产线已配） |
| 依据 | — | auth IdP 已有全局会话（sid），authorize 直接 302 code，用户无感；D2-3 立项即此形态 |
| 风险 | team 仓改动 + 网关经手 IdP token 安满面扩大 | 一次登录双跳转（仅首次，落已换标记防重复） |

实现注记（评审 §8-F4）：复用既有深链机制——SSO 回调取 `OAUTH_RETURN_TO_COOKIE`/state
解析出的 returnTo（auth.ts:1590-1596），把 returnTo 作为并行流的落地参数：
`callback → 302 /auth/idp/login?return_to=<returnTo> → /auth/idp/callback 落 store →
redirect returnTo`。幂等标记按会话记录（如 imt-session-map 同款），IdP 会话已过期时
 authorize 会真实弹出登录页——此时**降级放行**（继续 header 通道，不阻塞登录），仅告警。
密码登录（`POST /api/members/login`）账号无 IdP 会话，不在断言链覆盖内，其 identity
闭环=Phase 1 数据绑定 + header 通道（边界如实登记）。

### 4.2 BFF 断言注入扩面（带在位探测，评审新增）

现注入点仅 `/uid/*`（自签）与 `/proxy/v1/*`（换取）；adapter 主链路
（intellect-rag-adapter.ts:447-454）反而剥除断言。改动：

- adapter/kb 注入路径在写入五头时，exchange 链可用则同位注入 `resolveUidAssertion`
  结果（env `BFF_ASSERTION_INJECT_RAG=true` 门控，缺省关）；
- client 级注入复用同一 `resolveUidAssertion`（(sessionKey,aud) 已缓存），调用方已
  提供断言时跳过（防双解析）；
- **在位探测（评审新增）**：注入前按会话探测 uid 身份在位（经既有 `/uid/*` 面查
  `/api/me/summary` 一次，会话级缓存）；未绑定用户**不注入仅告警**——断言一旦发出，
  消费端 fail-closed（kb ResolveUserID miss=401，middleware.go:234-239），而 BFF 侧
  降级安全（rag/mem legacy 头缺省放行）。这保证灰度期断言只发给"身份已就绪"的会话。

### 4.3 部署清单（发版窗一次带齐）

| 键 | 面 | 现状 | 动作 |
|---|---|---|---|
| `UID_SIGNER_EXCHANGE_SECRET` + `BFF_IDP_TOKEN_STORE_KEY` | BFF ← Secret `agentui-secrets`(optional) | 未证实已建 | **实建**（缺任一 exchange 静默回退） |
| `BFF_IDP_CLIENT_SECRET` | BFF | 清单无 | PKCE 可不配，建议补 |
| `UID_TENANT_ORG_MAP` | BFF | 空（非'0'租户 403） | 按租户→org 配置 |
| `DSL_UID_ASSERTION_PUBLIC_KEY/EXPECTED_ISS/AUD` | dsl | 代码就绪未下发 | 随批发（guard 批 provision 脚本 8→9 键路径已备） |
| `KB_UID_ASSERT_*`、`RAG_UID_*`、`MEM_UID_*` | kb/rag/mem | 已配 | 复核 iss=signer URL（铁律 1：默认 `uid` 与现网不符） |
| signer `UID_SIGNER_ALLOWED_AUDIENCES` | signer | 含 kb-app | 保持全场单 aud=`kb-app` 口径 |

### 4.4 灰度与验收

顺序＝**先服务侧武装（公钥/iss 下发，nil verifier 无害），后 BFF 开注入**；灰度＝单租户
→ 实测一条真实登录流量（铁律 2：带断言请求验签失败必拒，必须实测）；故障对照断言链
手册 §5（`uid_assertion_invalid`=iss/aud/时钟、`identity_unknown_user`=投影缺行→回
§3 回填勿删闸）；回滚各服务 env 独立可退（手册 §6）。

## 5. Phase 3：#20 人工行并档（评审重排：3a/3b/3c）

**评审修正要点（§8-F1/F2）**：原"owner 短期落 `kb_membership_ext.role_local`"不成立——
生效视图明确"本地扩展只能收紧，不能提权"（conflict.go:18-25 roleEscalates + 
identity_membership_effective 视图 CASE + sync.go add() 三处一致）；且 1303027 的 uid
派生档仅 team member→tenant normal，直接停用人工行=owner 跌 normal 权限事故。
故 owner 上游化提级为并档**硬前置**，并档拆三步。

### 5.1 Phase 3a：身份统一（随 Phase 1 完成，纯数据）

4 关键人 uid 行齐备、断言身份可用（登录→断言→kb 解析命中）；人工行**保留不删**
（detectForeignRows 持续记账=预期）；只完成"身份统一"，不完成"权限统一"。

### 5.2 Phase 3b：tenant owner 角色上游化（uid+kb 代码批）

uid 主数据承担 owner（对齐 P1 原文"改由 uid 主数据承担 owner 角色"分支）：

- uid 侧最小载体二选一：person 级 `tenant_role` 字段（admin API 可写，syncfeed
  personEntry 暴露）或新 `/api/sync/tenant-memberships` 同步对象（role∈owner/admin/normal）。
  推荐 person 字段（面最小；tenant-membership 对象留给后续多租户演进）；
- kb 侧消费：uid_source personEntry 解析角色 → 租户档种子；`normalizeUpstreamRole(
  ScopeTenant,"owner")` 直通已在位（conflict.go:31-35），管道只欠喂数；
- 需产品决策：uid 主数据中谁是 owner（建议首批=现 4 人工行对应人，经 admin API 显式
  写入，不自动推断）。

### 5.3 Phase 3c：人工行停用销账（依赖 3b，数据动作）

前提：owner 经 uid 同步在 uid 行生效并抽查验证。

1. 备份 identity_user/identity_link/identity_membership/identity_tenant/kb_user_ext/
   kb_membership_ext；
2. 停用人工行：4 条 `source='local'` 行 `kb_user_ext.enabled_local=0`（评审 §8-F5 修正：
   `identity_user_effective.enabled = enabled_upstream AND enabled_local`，本地禁用语义
   正确且可逆；enabled_upstream 列留给上游语义）＋对应 `source='local'` tenant owner
   成员行软删（该 source 不在 disableObsoleteMemberships 对账范围，必须人工）；
3. 销账：`identity_conflict SET resolved=1 WHERE local_id IN (4 人工行)`（现无 resolve
   工作流，本步即外部流程落地）；
4. 验证：F-UI-01 全链回归（登录→建库→解析→检索）＋mem db 档/dsl Mode A 对 4 人抽查
   ＋detectForeignRows 下一轮零新增＋断言链一条实测；
5. 防回归条款（进运维手册）：identity 投影表禁止人工直插；修复一律走 uid 主数据 +
   本 runbook；detectForeignRows/`foreign_source_row` 为巡检闸（已在位）。

## 6. 另批登记（本方案边界外）

| 项 | 仓 | 说明 |
|---|---|---|
| `sub=principal_uuid` 切换 | uid+四端 | A10 I-3 双解析窗口（kb 已原生支持 principal_uuid 列；rag/mem 需核对） |
| aud 按面细分 | BFF+signer | rag/mem/dsl 各 aud（signer 允许表已在位） |
| R-14 member.ensure | team | uid 推送 404 unknown_member 的根治；绑定回填后推送自然收敛，ensure 仅在"uid 建队带新人"场景必需 |
| header 裸头收敛（A1 R-13） | 全端 | 断言全量切换后移除（BFF `*_LEGACY_HEADERS_ENABLED` 家族） |
| tenant-membership 同步对象 | uid | 3b 选 person 字段时留给多租户演进的完整形态 |
| uid↔team 双开推送+team 源键耦合 | uid/kb | A7 预告，现网未同开，维持登记 |

## 7. 风险与边界

- **password-only 账号**无 IdP 会话，永远进不了断言链——闭环=Phase 1 数据绑定+header
  通道，边界如实登记，不影响 SSO 账号主链路。
- **回填顺序敏感**：3.2 依赖 3.1（认领后才有人行可匹配）；3a 依赖 3.4 配对在账；
  3c 依赖 3b。
- **双跳转 UX**（方案 B）仅首次组合出现；IdP 会话过期时降级放行不阻塞登录。
- **account_name 唯一性口径**（3.3）：按存储层唯一索引实现归一（lower 唯一则查询归一），
  上线前以 Phase 0 ② 实测数据复核。
- **uid 库侧 CAS 首登自动收编**（2026-12-08 文档 §1）与 3.3 自绑并行运行：两者匹配键
  不同（CAS 收编按 Cas 链、自绑按 idp_sub），互不冲突但验收时分别取证。
- **mem_xxx header 账号**永不入投影（by design）；header 收敛后退出消费视野是目标态
  非缺陷。

## 8. 评审记录（2026-12-21，一轮）

**方法**：载重结论逐条亲验（四足探查代理结论中未亲验的四处）+ 全方案逻辑复查。
**实质修正 2 项**：

- **F1（Phase 3 推翻重排）**：原方案"owner 短期落 kb_membership_ext.role_local"不成立
  ——conflict.go:18-25 `roleEscalates`（"有效角色仍取上游（更严者），本地提权不生效"）+
  identity_membership_effective 视图 CASE（local rank < upstream rank 才取 local）+
  sync.go add()（"本地更严的角色合法；本地更高则是提权尝试 → 记冲突，有效角色仍取上游"）
  三处一致。→ owner 上游化提级为 3b 硬前置，并档拆 3a/3b/3c。
- **F2（权限回归风险）**：1303027 uid 派生档=team member→tenant normal（非 admin），
  直接停用人工行=owner 跌 normal。→ 3c 前置 3b，停用动作移入 owner 生效验证之后。
  
**语义/实现修正 3 项**：

- **F3（3.3 两段式）**：uid 代码注释"登录名不唯一，不能作为绑定依据"（identity.go:88-90）
  与按 account_name 匹配存在表面张力——处置：两段式查询（先 idp_user_uuid 后
  account_name），保留 ErrAmbiguous fail-closed 语义；idp_login 仍不参与绑定。
- **F4（4.1 实现注记）**：BFF SSO 回调亲验（auth.ts:1545-1596）确认不写 idp token
  store、token 直接取 cbData.token、深链 returnTo 机制在位——并行流按
  `callback→/auth/idp/login?return_to=→callback→returnTo` 串接，IdP 会话过期降级放行。
- **F5（3c 落点）**：停用人工行落 `kb_user_ext.enabled_local=0`（视图
  `enabled = enabled_upstream AND COALESCE(enabled_local,1)`，本地禁用语义），非
  enabled_upstream。

**佐证/增强 2 项**：

- **F6**：kb `UserAuthVersion` 注释（store_sync.go:150-153）明示"sub 是上游主体标识
  （A10 §2.7：principal_uuid；签发方可能优先 IdP unified_id）"——kb 作者已预期 signer
  的 sub 口径，G1 结论（零 kb-app 解析改动）获设计侧双重印证。
- **F7**：autoBindIdentity 全部前置条件逐条核实无误（sub 形态、idp_sub 必填、唯一命中、
  active、未绑其它成员键、并发唯一索引归一），条件链原样保留。

**锚点抽查清单（本轮亲验）**：uid cmd/signer/handler.go:323-326（sub=unified_id 优先）、
internal/idp/idp.go:31（AddUser 返回 user.Id）、internal/app/outbox.go:626-663（建号
Name/Cas/ExternalId 与接管）、internal/app/person_idp_claim.go:254-262（认领三元组）、
internal/app/identity.go:87-143（自绑全条件）、internal/store/sql_portal.go
（FindPersonByIDPSubject 精确匹配）、kb internal/identity/store_sync.go:146-204
（ResolveUserID/UserAuthVersion 三列）、kb internal/identity/conflict.go:1-48（roleRank/
roleEscalates/normalizeUpstreamRole）、kb internal/identity/sync.go:755-790（escalation
记账不生效）、kb internal/dao/migrate_identity.sql:150-260（kb_membership_ext/两视图/
enabled 语义）、agentui bff/src/routes/auth.ts:1545-1600（SSO 回调无 store 写入）。

**评审结论**：通过（含上述 5 项修正）。门禁遗留=Phase 0 产线 SQL（G5 在位率、G2 终核），
不阻塞方案成立，阻塞 Phase 1 执行。
