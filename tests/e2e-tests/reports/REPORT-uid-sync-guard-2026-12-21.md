# REPORT-uid-sync-guard（identity 域双源/双身份防护批）-2026-12-21

> 九步交付。依据=agentui docs/uid-team-sync-mechanism-and-conflict-analysis-2026-12-21.md
> §7 建议可代码化四项。仓=intellect-kb-app（main 检点）+agentui（资产）。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| C3 ensureTenant fail-closed（F-UDS-03，P1） | ✅ 新 env `KB_IDENTITY_EXPECTED_TENANT_ID`：租户缺失时按期望 id 建行（拒绝随机 NewID，A1 R-04 落码）；已有行与期望不一致报错；无期望照旧（向后兼容+WARN 提示）。`createTeamTenantWithID` 替代随机建行（唯一调用方迁移） |
| C1 detectForeignRows（F-UDS-01，P2） | ✅ 每轮扫 `identity_user WHERE source <> s.source`：逐行 WARN+`foreign_source_row` 记账（recordConflictOnce 幂等）；产线 #20 类人工行从此进冲突台账 |
| C2 跨源同身份记账（F-UDS-02，P2） | ✅ 同 sweep 内对本轮 members 按 email/display 匹配 → `cross_source_identity`（带 upstream_external 供并档）；只记不并（与 email_duplicate 同口径） |
| C4 dsl 断言键（F-UDS-04，P2） | ✅ values-aiwust dslService.env 增 DSL_UID_EXPECTED_ISS（signer URL）+DSL_UID_EXPECTED_AUD=dsl（Helm env secret 渲染）；provision 脚本增/重建双路径补 DSL_UID_ASSERTION_PUBLIC_KEY（从 rag-go-secrets 同 signer 公钥复制，缺失 fail-fast 带指引） |
| helm 渲染 | ✅ template exit 0：KB_IDENTITY_EXPECTED_TENANT_ID=254da14c… + dsl env secret 两键 + deployment secretKeyRef 引用全实证 |
| 单测 | ✅ 7 例新测全过（ensureTenant 四分支/检测记账/幂等/干净投影/lookup 失败语义钉）+identity 全量套件 ok+既有 4 处 NewSyncer 调用点接线（server×2/uid_source_test/migrate_integration/sync_integration/migrate.go） |
| 构建三闸 | ✅ go build ./... / go vet ./... / gofmt 零输出全绿 |

## 1. 关键实现

- sync.go：Syncer 增 expectedTenantID 字段；ensureTenant 四分支；detectForeignRows
  （挂 syncAll 尾 detectEmailConflicts 旁，同事务内）。
- store_sync.go：createTeamTenant→createTeamTenantWithID（期望 id 必填，空串报错）。
- config.go/server.go/migrate.go：KB_IDENTITY_EXPECTED_TENANT_ID 取值与三处接线。
- helm：values.yaml identity.expectedTenantID（非空才渲染）+env.yaml 渲染块+
  values-aiwust seed=254da14c…；dsl env 两键（gitops 面）。
- ci/provision-dsl-service-secrets.sh：NEED 数组+增量 case+重建分支三处同步
  （键数 8→9，头注释同步）。

## 2. 受限注记（R6）

> 五项注记逐条深挖分析=docs/uid-sync-guard-r6-notes-analysis-2026-12-21.md
> （UG-01/UG-03 已按该分析精化；lint 怪癖=预存工具层缺陷）。

- R6-UG-01：**产线 provision 实跑与 helm upgrade 留发版窗**（spec §2 预裁定：避免与
  v0.8.7/下一班列车窗口冲突）。部署顺序=先 provision 后 helm upgrade。精化（终审）：
  ISS/AUD 两键在 Helm env secret 内**同 release 原子渲染**（dslService.env→
  dsl-service-env 同 chart 同值源，无先后风险）；真正约束=dsl-service-secrets 在
  helm 之外（provision 管），envFrom 整挂无键级缺失失败面，pubkey 后到只是
  "多一次重启才武装"（nil verifier=旧头姿态零破坏）；删除+重建共享 secret 才是
  R-DSS-07 双 Deployment 重启纪律的真实触发面。
- R6-UG-02：helm lint 报错=预存怪癖（rag-go.yaml 多文档分隔符，stash 验证与本批无关）；
  本批以 template 渲染为闸。
- R6-UG-03：detectForeignRows 跨源匹配在增量轮只覆盖增量批次成员。覆盖修复事实
  （终审补）：uid 模式 NewScheduler(fullEvery=0) 兜底 defaultFullEvery=**24h 周期
  全量**（scheduler.go:11,32）——跨源对最迟 24h 被记账，非永久漏检；spec §1 已知
  限制表述按此精化。
- R6-UG-04：detectForeignRows 记账失败不 fail 同步轮（lookup 失败只记日志）——语义钉
  TestDetectForeignRowsSkipsOnConflictLookupFailure；防未来误改 fail-closed 拖死整轮。
- R6-UG-05：本批为后端批，UI 手册/浏览器 E2E 不适用；设计底档=分析文档+本 spec
  （九步步骤 2/3 以此承担）。
- R6-UG-06：P1 建议"登录账号 uid 身份缺口根治"（断言链启用+person 绑定回填）与
  人工行并档=产线数据/uid 侧动作，不在本批代码范围（登记至台账 #20 邻域）。

## 3. 遗留建议（不阻塞）

- identity_conflict 增加"同工号跨 source"自动对账报告（当前仅 foreign/cross_source
  两 kind 记账，人工审核在库即可）。
- uid 治本面：external_identity 绑定回填（S-3/R-02）+member.ensure（R-14）=uid 仓
  另批。

## 4. 九步闭环声明

调研（sync/conflict/ensureTenant/构造器/helm/provision 六缝精读+夹具形态确认）→
spec（批准门=用户指令即批）→实施 C1-C4→单测 7 例+既有调用点接线→构建三闸+helm
渲染验证→回归（identity 全量 ok）→REPORT+台账+记忆。受限注记六条如实登记。
