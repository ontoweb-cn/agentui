# uid-identity-backfill 调研笔记（九步步骤 1，2026-12-21）

> 依据=agentui/docs/uid-identity-gap-remediation-plan-2026-12-21.md §3（Phase 1）。
> 仓=intellect-uid（main @ 4e734b8，clean）；资产=agentui/tests/e2e-tests/（先例同构）。
> 后端批：步骤 2/3 以运维 runbook+spec 承担（R6-UG-05 先例）；无 UI 面。

## 1. 实施面定位（代码直证锚点）

| 缝 | 现状 | 锚点 |
|---|---|---|
| 自绑匹配键 | `FindPersonByIDPSubject(org, idp_sub)` 按 `idp_user_uuid` 精确匹配，双命中 ErrAmbiguous fail-closed | internal/app/identity.go:87-143、internal/store/sql_portal.go:37-64 |
| idp_user_uuid 来源 | 建号=AddUser 返回 user.Id（outbox.go:626-649, idp.go:31）；认领=existing.Id（person_idp_claim.go:260）；**OIDC sub=user.Name≠Id**（auth object/token_jwt.go:605-640 FR3） | G2 断点 |
| 扫描谓词 | SurveyPersonIDP 只扫 `Status==PersonPendingAccount` | person_idp_claim.go:413-466 |
| claim 状态门 | `claimablePerson`: 仅 pending_account 且无 idp 绑定 | person_idp_claim.go:85-91 |
| CLI 模式 | options/parse/run 三段式，退出码 0/1/2；`migrateEnv()`=UID_DSN+UID_DB_DRIVER 最小面；缺省 dry-run、--apply --person-ids 白名单 | cmd/uid/bindidp.go |
| 绑定 service | `BindExternalIdentity(actor)` 需 identityAdmin principal（PermRoleAdmin+Scope.All）；审计 identity.bind；left/graduated 拒绝、pending 可预绑 | internal/app/access.go:141-186 |
| CLI 审计主体先例 | `ClaimCLIActor="cli:bind-idp"` 字符串主体，绕 principal 门禁走 `*As` 变体 | person_idp_claim.go:25-26,142 |
| IdP 客户端 | Client 接口 GetUserByID 未命中 (nil,nil)；User{Id,Name,Cas,ExternalId,DisplayName,Groups,IsDeleted,IsForbidden} | internal/idp/idp.go:22-141 |
| account_name 唯一性 | `uk_account_name(org_code, lower(account_name))`（PG+MySQL 同语义） | migrations/0001_init.sql:74 |
| IdP 同名风险 | IDPLogin 注释："IdP 允许同名账号（生产已存在同名用户），登录名不具备唯一性" | identity.go:21-24 |
| store 拆分 | 门户读取路径在 sql_portal.go/memory_portal.go（大文件只降不升门禁） | 文件头注释 |
| 测试基建 | `fakeIdP`（service_test.go:18）+`setup(t)`+`bootstrapAdmin()`（access_ci_test.go:19）+pendingStaff 助手 | app/*_test.go |
| 构建三闸 | go build ./... / go vet ./... / gofmt -l（无 Makefile 强制，先例同闸） | 仓内先例 |

## 2. team 侧 identities 契约（直证）

- 表：`identities(id, member_id, provider, provider_id, email, display_name, raw, metadata, created_at)`，`UNIQUE(provider, provider_id)` + `UNIQUE(member_id, provider)`（20260615000003:30-43, 20261120000001）。
- SSO 绑定键：`lookup_by_identity(provider.id, sub)` / `bind_identity_if_absent(...)`（members_api/sso.rs:484,578）——**provider_id = OIDC sub = Casdoor user.Name**。
- `provider='uid'` 行=uid principal 同步语义（20261206000001:56-61），回填扫描须排除。
- members 表无工号列 → 方案链②（工号直配）无载体，改 **sub↔account_name 精确配**（同源键，更强）。

## 3. 实施决策（对方案的落码修正，均不改变方案结论）

1. **匹配链落码**：①sub=person.account_name（唯一键）；②sub=person.idp_unified_id/学工号回退
   （复用 FindPersonByUnifiedID 语义）；③可选 `--resolve-cas`：IdP.GetUserByID(org,sub).Cas→
   FindPersonByUnifiedID（缺省关，避免逐条 IdP 反查负载）；④弱链 email/name 只报告不绑。
2. **bind-member 数据面**：team 行经 `UID_BIND_MEMBER_TEAM_DSN` 只读直连（raw SQL，
   排除 provider='uid'）或 `--members-file` JSON；app 层只收 `[]MemberRow`（可测性）。
3. **--all-unbound 扩描**：SurveyOption.IncludeUnboundActive——active 且三元组为空人员
   纳入扫描，新类别 `active_unbound`；认领需 `--allow-active`（ClaimIDPInput.AllowActive，
   claimablePerson 放行 active 但其余校验全保留）。active 无三元组是否实际存在=Phase 0 SQL。
4. **autoBind 两段式**（评审 F3 定稿）：先 FindPersonByIDPSubject（idp_user_uuid），
   ErrNotFound 再 FindPersonByAccountName(org, idp_sub)（新 Repo 方法，lower 归一，
   LIMIT 2 探测歧义）；idp_login 仍不参与绑定。
5. **同名 IdP 风险登记**：sub=Name 对同名 IdP 用户不可区分（0020 唯一索引使第二人绑定
   必败 fail-closed）——auth 仓 sub 口径问题，登记另批，本批如实注记。

## 4. 产线事实依赖（不在本批代码范围）

Phase 0 SQL（person 三元组在位率/Name≠Id 实测/identity_conflict 配对）、kb 重同步、
发版窗部署——报告受限注记专节登记。
