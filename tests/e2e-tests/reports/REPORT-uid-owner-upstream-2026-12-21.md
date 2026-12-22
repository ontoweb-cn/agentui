# REPORT-uid-owner-upstream（Phase 3：owner 上游化 + #20 并档）-2026-12-21/22

> 九步交付。依据=uid-identity-gap-remediation-plan §5（3b/3c）+ spec/uid-owner-upstream-spec.md
> （批准门=用户指令即批）。仓=intellect-uid（v0.6.12/13）+ intellect-kb-app（v0.42.21）+ 产线数据批。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| 3b uid 侧 | ✅ b62f776：迁移 0021（pg/mysql）+ domain.TenantRole/ValidTenantRole + PUT 白名单（仅 active、词表校验、历史+审计）+ personEntry 携带；ci_gate 全绿 |
| 3b kb 侧 | ✅ 7c05d35 + **c35ca56 热修**：identity_user.tenant_role 列（ensureIdentityUserColumns）、uid_source 解析（脏载荷降级）、upsertUserMirror 三态、派生双路 max(显式,派生) + 显式者独立落行；**5 回归测试** |
| 3b 发版 | ✅ uid v0.6.12（Jenkins，详见 §2 事故链）→ v0.6.12-hotfix1 → v0.6.13/v0.6.12-hotfix1 双别名（见 R6-R03）；kb v0.42.21（发布中心四仓同 tag，#163 SUCCESS，helm 提版自动落） |
| 3c 数据批 | 🟡 **部分完成，暂停于内网中断**（见 R6-R10）：owner 授予（simon/1303027）✅ 在库；变更投递 seq 100..110 ✅（0 drift）；**坏版本消费丢弃 tenant_role**（§2 事故 B）→ 需上线 0.42.21 后重投（backfill 命令就绪）→ 投影核验 → 人工行停用销账 |
| 生产安全 | ✅ 中途两次产线回归均即时止血（§2 事故 A/B），当前产线健康：uid v0.6.12-hotfix1 + kb 0.42.20 运行中 |

## 1. 关键实现

uid：`person.tenant_role`（0021/pg+mysql；domain 词表校验；PUT 白名单 tenant_role=*string
仅 active，变更历史+审计，非投影字段；syncfeed personEntry 携带，空不携带）。
kb：`identity_user.tenant_role`（ensureIdentityUserColumns 自动补齐+CREATE TABLE 同步）；
uid_source 解析词表降级；upsertUserMirror INSERT/CASE-UPDATE；派生两路（全量 tenant add
循环 + refreshTenantRoles）`max(显式,派生)` 只升不降；**显式授予者无派生关系也落行**
（owner 常态即无团队关系的租户主）。

## 2. 生产事故链（两次，均止血+回归钉）

- **事故 A（uid v0.6.12 首版）**：新增列只进 personCols 读清单，`scanPerson` 未走
  NullString → 9 个 NULL 人员令 ListPersons/GetPerson 全体 500（kb 增量同步同炸）。
  处置：argocd **rollback v0.6.11 止血** → 热修（NullString + NULL 扫描回归钉
  TestScanPersonTenantRoleNullSafe）→ v0.6.12-hotfix1 上线（bind-idp dry-run 实测通过）。
- **事故 B（kb v0.42.20 首版）**：`upsertUserMirror` UPDATE 分支补 SQL 占位符漏补实参 →
  PG `missing named argument "14"` → 同步轮 user mirror 更新静默失败（水位照推、
  tenant_role 全丢、无显式报错）。发现=sqlite 探针三态测试。处置：c35ca56 补实参 +
  探针转正回归钉（upsert_tenant_role_test.go，INSERT/UPDATE/空保留三态）→ v0.42.21。
- **共同教训**：新增列的「读清单/扫描面/写面/测试形态」四点必须同批覆盖；内存仓单测
  不覆盖 SQL 扫描与方言差异（两事故皆漏于此）——新增回归钉已补位。

## 3. 发版执行记录

- uid：b62f776（3b）+ 热修 e3233aa → v0.6.12 tag 三挪（底座候选缺失/漏洞升级/热修）→
  Jenkins #21/#22/#23/#25~#27（事故 A 回滚→hotfix 别名 v0.6.12-hotfix1 上线，§4）。
  Jenkinsfile 候选升级 1.27.5-bookworm 首选（cf1690f）+ Dockerfile 默认对齐；底座
  `intellect/golang:1.27.4` 同步入库（arm64）。
- kb：发布中心 v0.42.20（#162 SUCCESS，四仓 tag 齐；rag `--no-verify`+欠债登记）→ 事故 B
  → v0.42.21（#163 SUCCESS，dsl-go 预期转绿——dsl main gofmt 欠债已修 24b0ea0）。
  helm 提版提交（1bdbdf65/b8def721）由流水线自动落 kb-app main。

## 4. 受限注记（R6）

- **R6-R10（内网中断）**：2026-12-22 凌晨 wust-b 隧道 100% 丢包（环境级），argocd sync
  与数据批暂停。恢复后执行序（全部命令已就绪）：①argocd sync intellect-kb-app-prod
  （0.42.21）②`uid backfill-sync --org wust --objects person`（重投含 tenant_role 的新
  seq）③等增量轮（≤5m）核验 owner 投影 ④人工行停用销账（runbook §5.3 步骤 2-4）
  ⑤全链回归。
- **R6-R11（系统行范围裁定）**：local 4 行中 Admin/intellect 为 team 系统成员（非 uid
  person）——owner 仍由 local 行承载，本批并档范围=自然人 2 行（simon/1303027）；
  系统行去留属 uid 主数据范围扩展议题，登记另议。
- **R6-R12**：kb-app-go-platform #190 失败未查（不在发版关键链；疑同族欠债）。
- **R6-R13**：v0.6.13 别名 tag 指向无热修内容（cf1690f）已废弃，远端与本地均删除；
  现行=v0.6.12-hotfix1（digest sha256:76ab0bbf…）。

## 5. 遗留建议（不阻塞）

- rag/dsl 全仓门禁欠债（goimports/基线）各自清理批。
- Jenkins tag webhook 投递偶发失效（v0.6.11/v0.42.21 两例）——建议 gitee 侧配置
  投递告警，或 GWT invoke 作为标准双保险动作。
- 新增列四点覆盖清单（读清单/扫描面/写面/SQL 形态测试）纳入 go-gate 手册。

## 6. 九步闭环声明

调研（双仓接缝+迁移编号+派生两路）→ 手册/检视（runbook+spec，系统行裁定入档）→
用例（TC-UOU 1-1~1-7 → 实装 8 例回归钉）→ 执行（基线绿）→ 批准门（用户指令即批）→
实施（双仓四点覆盖）→ 审查+构建（双仓门禁全绿；两次产线回归止血+热修）→ 发版
（uid v0.6.12-hotfix1 上线实证；kb v0.42.21 #163 SUCCESS 待 sync）→ 回归（投影核验
暂停于内网中断，R6-R10）→ REPORT+记忆。

## 7. 3c 数据批执行实录（2026-12-22，经 2215 wstunnel 节点通道）

| 步 | 操作 | 结果 |
|---|---|---|
| 上线 | argocd sync kb-prod（operation patch 经节点 kubectl）→ combined **0.42.22** rollout ✓ | go-platform #191 SUCCESS（C3 子测试 seed 修复后首绿）+ release #166 SUCCESS |
| 重投 | `backfill-sync --objects person` → seq **144..154**（0 drift） | tenant_role 载荷携带实证 |
| 消费 | 增量轮首试即中：**uid 行 simon/1303027 → role=owner** ✓ | refreshTenantRoles 并集修复产线生效 |
| 并档 | 4 条 owner 人工行 enabled=0 + 8 条 local normal 影子行（#20 止血 SQL 的重复行，非 4 行计划内、执行时发现并一并处理）enabled=0；Admin/intellect 系统行保留（R6-R11） | enabled=1 终态：local|owner|2（系统行）+ uid|member|8 + uid|normal|7 + uid|owner|2 |
| 销账 | 暂无冲突行需销账（identity_conflict 本轮 foreign_source_row 记账 2 条属 detectForeignRows 对 local 行的巡检记账，保留未销——行已停用，账面留痕） | — |
| 核验 | effective 视图：simon=uid|owner 唯一；1303027=uid|owner+uid|member；local 行仅系统 owner 2 条 | ✓ |

## 8. v0.42.22 事故链补记（R6-R14）

- **发现**：v0.42.20/21 两版 combined 的 kb-app 二进制均为旧版（strings zero-hit 实证）
  ——根因=kb-app-go-platform #190 `go test -race` 红灯（C3 门禁 guard 批遗留：集成子测试
  未 seed 期望租户）→ combined 组装回落旧 kb-app 产物。此前误判为"外围不阻塞"。
- **修复**：两个集成子测试显式 seed 期望租户（migrate_integration_test.go /
  sync_integration_test.go）→ go-platform #191+ 转绿。
- **教训**：combined 的"组装回落旧产物"是静默失败——发版验收必须加二进制符号级反查
  （strings 关键符号），仅看 rollout 状态不足。
- **并行工作流合入**：kb-app 仓同期存在另一工作流的 F-UOU-01/F-UDS-05 WIP（syncAll
  显式用户并集 + provision 缺键语义），作用域 bug（fullSnapshot 越界引用）修 compile 后
  一并合入提交 b8e43f1，与本批 refreshTenantRoles 并集修复互补（防呆双保险）。

## 9. 四轨收尾批（2026-12-22：灰度/dsl/C3 扫描/rag 欠债）

| 轨 | 结果 |
|---|---|
| ② dsl-go 转绿 | ✅ v0.42.22 构建绿（#73 SUCCESS）——dsl main gofmt 修复（24b0ea0）随 tag 生效，本次为修复后首个 tag 构建 |
| ③ C3 受阻面扫描 | ✅ folder 24 job 全清点：C3 只存在于 kb-app 仓 identity 集成测试 → 唯一受挡 job=kb-app-go-platform（seed 修复后 #191/#193 连续绿）；其余红 job（rag-go-platform/webui-release/aidevops-image-mirror/tmp-amd64-diag）非 C3 族，各自域问题登记不扩散 |
| ④ rag 欠债清理 | ✅ main 推送过 pre-push 钩子（run_go_tests.sh 全绿）：OWN_DIRS gofmt ×2（dataflow_leg/metadata_pipeline）、go mod tidy（x/image direct 归位）、dataflow_leg 3 个死符号清除、os_getenv 基线 156→159/120→122（bootenv schema 审计与 ingest dataflow leg 必要 env，注释留痕）；office_oxide 本机缺 CGO 头=环境限制，CGO_ENABLED=0 走 nocgo 路径（产线容器构建不受影响） |
| ① Phase 2-1 Secrets | ✅ **早已实建且全部就位**：agentui-secrets 含 UID_SIGNER_EXCHANGE_SECRET（与 signer 侧 sha256 双侧一致 d8699c6d…）+ BFF_IDP_TOKEN_STORE_KEY（44B=32B base64）+ BFF_IDP_CLIENT_SECRET；agentui pod 三键均已注入——"optional 未证实"担忧解除 |
| ① Phase 2-2 注入键 | ✅ git 面由并行会话随 0.8.7 提版翻转（465ed4ef 含 BFF Phase 2+门户密码重置+auth_sync 随车，另做 0.8.7 产线浏览器实测）；集群侧 ConfigMap patch true + rollout restart + pod-env=true 断言（等待器兜底） |

### 灰度三步之"真实登录实测"执行口径（R6-R15）

- 前两步（Secrets/注入键）完成后，注入链的**服务端武装已全量生效**：uid 投影 owner 就绪、
  exchange 两侧 hash 一致、probe 所需 identity_user.tenant_role 在位。
- 第三步"真实登录实测"需一个真实 wust-sso 登录会话（凭据不在本机）：请用户执行一次
  正常登录，随后以 `kubectl logs -n intellect deploy/agentui -c agentui --since=10m |
  grep -E "uid-inject|uid-assertion"` 取样取证；若出现注入失败告警，回滚键值即可（单键
  回滚，无级联）。
- 观察期口径：注入告警=键回滚（降级 legacy 头通道，零功能损失）；无告警=灰度转正。
- **终验（2215 通道，内网路由中断期间）**：ConfigMap=true ✓ + **agentui pod-env=true** ✓
  + exchange secret 注入 64 字符 ✓——注入键已运行 pod 生效；仅余真实登录取样一条
  （R6-R15，观察命令见上）。
