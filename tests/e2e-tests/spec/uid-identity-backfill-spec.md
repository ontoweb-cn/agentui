# spec：uid-identity-backfill（登录账号 uid 身份缺口·uid 仓回填批）2026-12-21

> 九步交付。依据=agentui/docs/uid-identity-gap-remediation-plan-2026-12-21.md §3 +
> outline/uid-identity-backfill-research.md + cases/uid-identity-backfill/TC-UIB.md。
> 仓=intellect-uid（main @ 4e734b8 检点）；资产=agentui/tests/e2e-tests/（先例同构）。
> 批准门=用户指令即批（"调用九步交付技能实施 …plan-2026-12-21.md"，REPORT-uid-sync-guard 先例）。

## 0. 范围

Phase 1 可代码化三项（方案 §3.1/3.2/3.3）；§3.4 kb 重同步与产线执行=发版窗动作
（受限注记）。Phase 2/3 属后续批不在本 spec。

## 1. 缺陷/未实现清单（执行基线=既有全绿，本批为功能缺口）

| 编号 | 项 | 优先级 | 对应 TC |
|---|---|---|---|
| F-UIB-01 | autoBind 匹配键断点：idp_sub=登录名 ≠ idp_user_uuid（Casdoor user.Id），自绑永不命中 | P0 | 1-1~1-6 |
| F-UIB-02 | bind-idp 扫描只覆盖 pending_account，active 无三元组存量不可见 | P1 | 2-1 |
| F-UIB-03 | active 人员无法认领（claimablePerson 状态门），Phase 0 发现存量后无工具可回填 | P1 | 2-2 |
| F-UIB-04 | external_identity 批量回填工具缺位（A1 R-02"批量绑定脚本"缺口；14 用户仅 2 绑定的结构性原因） | P0 | 3-1~3-10 |

## 2. 修复方案（含取舍）

1. **F-UIB-01**：`autoBindIdentity` 两段式——先 `FindPersonByIDPSubject`（idp_user_uuid，
   兼容未来 sub 口径收敛），ErrNotFound 再按新 Repo 方法 `FindPersonByAccountName`
   （org+lower(account_name)，LIMIT 2 歧义探测，ErrAmbiguous fail-closed）。取舍：
   不做 OR 合并查询（保留"多命中即放弃"语义）；`idp_login` 仍不参与绑定（identity.go:21-24
   生产同名实证）；不改 Casdoor sub 口径（auth 仓另批登记）。
2. **F-UIB-02**：`SurveyOption.IncludeUnboundActive`——active 且 idp_user_uuid 为空的
   人员纳入扫描，新类别 `active_unbound`（reason 注明需 --allow-active）。
3. **F-UIB-03**：`ClaimIDPInput.AllowActive`（CLI `--allow-active` 透传）——放行
   active 状态认领，其余校验（无主账号、cas/externalId 归属、account_name 空闲、
   0020 唯一索引、佐证/confirm_merge）**全部保留**；active 认领不改状态（已 active）。
   取舍：不做独立回填方法（复用 claim 全链路=同审计、同幂等、同回滚）。
4. **F-UIB-04**：新 CLI `uid bind-member` + app 层
   `SurveyMemberBindings(ctx, org, rows, opt)` / `BindMemberIdentityAs(org, actor, personID, memberID)`
   （审计主体 `cli:bind-member`）。匹配链：①sub=account_name ②sub=unified_id/学工号
   ③--resolve-cas 经 IdP 桥接 ④弱链只报告。team 行来源=UID_BIND_MEMBER_TEAM_DSN 只读
   （排除 provider='uid'）或 --members-file。取舍：app 层只收 `[]MemberRow`（team DSN
   解析留 CLI 层，可测性/分层）；不做批量 SQL 直插（复用 BindExternalIdentity 校验+审计）。

## 3. 测试与验收门

- 单测 20 例（TC-UIB-1-1~3-10）+ 既有 identity/claim 全量回归；
- 构建三闸：go build ./... / go vet ./... / gofmt -l 零输出；
- 用户级验收（发版窗）：dry-run 报表→--apply 分批→审计行核查→kb 重同步→真实登录
  流量断言链一条实测（方案 §4.4）。

## 4. 报告与归档路径

- 报告：agentui/tests/e2e-tests/reports/REPORT-uid-identity-backfill-2026-12-21.md
- 手册：intellect-uid/docs/ops/identity-binding-backfill-runbook.md
- 记忆：uid-identity-gap-p1-remediation 更新批次状态

## 5. 受限预告（报告专节展开）

Phase 0 产线 SQL 未执行（本环境无集群凭据）；§3.4 kb 重同步、bind-member --apply
产线实跑、发版窗部署均登记为发版窗动作；同名 IdP 用户 sub 不可区分=auth 仓另批。
