# REPORT-uid-identity-backfill（登录账号 uid 身份缺口·uid 仓回填批）-2026-12-21

> 九步交付。依据=agentui/docs/uid-identity-gap-remediation-plan-2026-12-21.md §3 +
> spec/uid-identity-backfill-spec.md（批准门=用户指令即批，REPORT-uid-sync-guard 先例）。
> 仓=intellect-uid（main，检点 4e734b8 → **b5f0b0c**）；资产=agentui/tests/e2e-tests/。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| F-UIB-01 autoBind 两段式（P0） | ✅ 第一段 `idp_user_uuid`（现行为保留），ErrNotFound 回落 `FindPersonByAccountName`（新 Repo 方法，SQL `lower(account_name)=lower(?) LIMIT 2` 歧义探测 + 内存实现，空串未命中）；idp_login 仍不参与绑定 |
| F-UIB-02 bind-idp 扩描（P1） | ✅ `--all-unbound`（SurveyOption.IncludeUnboundActive）：active 无三元组人员纳入，新类别 `active_unbound`（adoptable/no_candidate 在 active 语义下归一） |
| F-UIB-03 active 存量认领（P1） | ✅ `--allow-active`（ClaimIDPInput.AllowActive + claimablePersonFor）：其余校验全保留；**评审 P1 收口**——管理接口面 `ClaimPersonIDP` 强制剥离 AllowActive，扩展面仅 CLI 通道 |
| F-UIB-04 bind-member CLI（P0） | ✅ `uid bind-member`：team identities（UID_BIND_MEMBER_TEAM_DSN 只读排除 provider='uid' / --members-file）→ 链①account_name ②unified_id/学工号 ③--resolve-cas 桥接 ④弱链只报告；七类分类；`--apply --person-ids` 白名单绑定 external_identity（审计 cli:bind-member、幂等、跨键/离职/歧义拒绝） |
| 单测 | ✅ 新增 20 例全过（autobind 两段 6 / 扩描与 active 认领 4 / 成员绑定 10）+ identity/claim/store/cmd 全量回归绿（11 包 ok） |
| 构建三闸 | ✅ go build ./... / go vet ./... / gofmt 零输出全绿 |
| CLI 冒烟 | ✅ 缺数据源→exit 1 带指引；--apply 缺白名单→exit 2 用法错误 |
| 提交 | ✅ b5f0b0c（13 files，+1391/−10），未推送 |

## 1. 关键实现

- store：`FindPersonByAccountName`（store.go 接口 + sql_portal.go + memory_portal.go，
  lower 归一与 uk_account_name 同口径）。
- identity.go：autoBindIdentity 两段式（G2 断点根治：现网 idp_sub=登录名≠user.Id）。
- person_idp_claim.go：SurveyOption.IncludeUnboundActive / IDPClassActiveUnbound /
  ClaimIDPInput.AllowActive / claimablePersonFor（两处校验点统一）。
- person_member_bind.go（新）：SurveyMemberBindings / BindMemberIdentityAs（校验与
  BindExternalIdentity 全量同款，RBAC 门禁换 CLI 审计主体）。
- cmd/uid/bindmember.go（新）+ bindidp.go 扩旗 + main.go 注册。

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| TC-UIB-1-x（autoBind 两段） | 6 | PASS | 1-3 改口径为「写层唯一强制」钉（见 R-UIB-07） |
| TC-UIB-2-x（扩描/active 认领） | 4 | PASS | 2-2b 为评审收口回归钉 |
| TC-UIB-3-x（bind-member） | 10 | PASS | 3-5b 同 1-3 改口径；3-9 受限（R-UIB-03） |
| 回归（identity/claim/portal/store/cmd 全量） | 全部 | PASS | 既有 TestAutoBindIdentityByIDPSubject 等语义不变 |

## 3. 受限注记（R6）

- **R-UIB-01**：Phase 0 产线 SQL 未执行（本环境无集群凭据）。`bind-idp --apply` /
  `bind-member --apply` 的产线实跑以其结果为前置（person 三元组在位率/Name≠Id 终核/
  identity_conflict 配对清单）。
- **R-UIB-02**：方案 §3.4 kb 重同步与断言链验证=发版窗动作（先 migrate 后滚动，绑定
  写入无 schema 变更，无独立迁移）。
- **R-UIB-03**：TC-UIB-3-9（team DSN 读取排除 provider='uid'）属 CLI 层 SQL，单测不
  覆盖；`readTeamIdentities` WHERE 子句代码直证，真实 team 库联调留发版窗。
- **R-UIB-04**：同名 IdP 用户（生产已存在）下 `idp_sub=登录名` 不可区分，0020 唯一索引
  兜底 fail-closed（第二人绑定必拒）——auth 仓 sub 口径（FR3）另批登记。
- **R-UIB-05**：部署真源未更新（本批未推送/未发版），「从产物反查新代码生效」留发版窗
  执行（R6-UG-01 家族纪律）。
- **R-UIB-06**：bind-member 七类分类中 `ambiguous` 的「脏数据多行」分支在内存仓不可构造
  （写层唯一强制），由 SQL 实现直证 + 写层强制测试钉承担；R-UIB-07 同因。
- **R-UIB-07**：TC-UIB-1-3/3-5b 由「多命中 fail-closed」改钉为「写层唯一性强制」——
  memory 仓 UpdatePerson 拒绝重复 account_name（实证：`account name conflict`），运行时
  歧义只可能来自 SQL 脏态。

## 4. 遗留建议（不阻塞）

- bind-member 可加 `--dry-run --json` 结构化输出，供台账脚本消费。
- `active_unbound` 与 `claim_by_cas` 在 active 人员上的 reason 注记可再区分覆盖率口径。
- SurveyMemberBindings 弱链 email 撞多行时逐行列出（当前合并一行）。

## 4b. 评审清理随手批（2026-12-21，质量+安全评审后跟进）

> 评审=代码质量+安全双维（P2×1、P3×6、安全面通过）。修复七项、登记一项：

| 评审项 | 处置 | 落点 |
|---|---|---|
| Q2(P2) survey 非 resolveCas 路径不可取消 | ✅ 每行迭代前 `ctx.Err()` 检查 | person_member_bind.go |
| Q5(P3) autobind 审计缺命中段 | ✅ summary 增补 `matched_stage=uuid\|account_name` + 双向断言 | identity.go + autobind_stage2_test |
| Q2配套(P3) 同人多 bindable 行中途失败 | ✅ survey 期同人聚合：行序首条保留，余转 conflict 注明在先键（TC-UIB-3-11） | person_member_bind.go |
| S-2(P3) team DSN 未强制只读 | ✅ `readOnlyTeamDSN` 追加 `default_transaction_read_only=on`（显式设置不覆盖）+ 内测四态 | cmd/uid/bindmember.go |
| S-3(P3) --members-file 无上限 | ✅ 8MB 上限（对齐 uid 导入面）+ 内测 | cmd/uid/bindmember.go |
| Q4(P3) MySQL parity 差异 | ✅ 登记 runbook §4 铁律 5（索引形态+collation 语义，fail-closed 方向） | runbook |
| Q1/Q3 余项（claimablePersonFor 双调用、弱链双循环/Email 未 trim） | 登记，随下次触碰顺手清 | 本 REPORT 即登记 |
| S-3 附带 | runbook 数据来源节同步补只读/8MB 口径 | runbook §3 |

回归：新增用例 TC-UIB-3-11/4-1/4-2/4-3 全过，identity/store/cmd 三包 + 全仓回归绿，
构建三闸零输出。提交：随手批随本次 HEAD（见 git log）。

## 5. 九步闭环声明

调研（bind-idp/access/store/idp/team identities 六缝精读+锚点落表）→ runbook（运维
手册，双向检视修订：七类分类口径/错误路径对照）→ 检视（手册↔代码逐条，差异=分类计数
表述，已修订）→ 用例（TC-UIB 20 例矩阵）→ 执行（基线绿→缺陷=F-UIB-01~04 入 spec）→
批准门（用户指令即批）→ 实施（四项全落地+评审 P1 收口 AllowActive API 剥离）→ 审查+
构建（diff 自审+CLI 冒烟+三闸零输出）→ 回归（全量 11 包 ok）→ REPORT+记忆。受限注记
七条如实登记。
