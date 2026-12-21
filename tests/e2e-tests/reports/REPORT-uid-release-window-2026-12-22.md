# REPORT-uid-release-window（发版窗执行序+backfill 收尾批）-2026-12-22

> 九步交付执行批。用户令：实施「发版窗执行序（provision→helm upgrade）与 backfill 批的
> 实施落码」。调研结论=Phase 3b 落码已由并行会话完成（uid b62f776/v0.6.12-hotfix1、
> kb c35ca56/v0.42.21、BFF 4039cf0b）；本批=执行序收尾+一处真缺陷发现+一次安全回滚。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| A1 provision 残段（R6-UG-01 清除） | ✅ 脚本产线 host 实跑：dsl-service-secrets 8→**9 键**（DSL_UID_ASSERTION_PUBLIC_KEY 从 rag-go-secrets 同 signer 复制）；dsl+combined 双 Deployment 重启收敛（token 轮换触发）→ dsl pod env 三键实证+combined→dsl token 通道 healthz 200+本地 healthz ok |
| A1 发现 F-UDS-05 实锤 | ⚠️ provision 脚本「缺任一键→delete+recreate+token 轮换」——增量分支为死代码（仅全键已在时可达=永不去重）；本次加公钥键即触发轮换（R-DSS-07 双重启被迫执行）。**双会话合流修复=b8e43f1**（缺键→增量 patch，重建仅限首建/token 丢失）；增量路径活体验证：删公钥键→重跑→补写且 token 前缀不变（61ef7cf9） |
| A2 tenant_role 重投 | ✅ backfill-sync person ×2（121→132→143，0 drift 双轮）→ kb 0.42.21 增量轮消费（users=11）→ **identity_user.tenant_role=owner 落库**（Simon Gu/刘俊） |
| A3 Phase 3c 执行+回滚 | ⚠️ 三步变更执行（ext enabled_local=0 ×2/membership 19,20 软删/冲突销账 ×2）→ **发现早于 owner 物化=F2 权限回归风险实际发生**（两用户暂跌 normal）→ **立即回滚停用段**（ext enabled_local=1+membership 恢复）→ owner 特权恢复实证（effective 视图 owner ×2） |
| owner 物化阻塞（F-UOU-01 实锤+修正） | ⚠️ **uid 模式 `if !fullSnapshot { return refresh }` 短路使 full-mode sweep 成死代码**；0.42.21 的 refreshTenantRoles 无 sweep → 显式 holder 在增量/全量轮均不物化。修复已合入 **b8e43f1**（refresh sweep+并集覆盖，v0.42.22 tag 含）；**v0.42.22 镜像未出图**（Jenkins tag webhook 失效，四镜像 pull-test 全 ImagePullBackOff 实证） |
| Phase 2 部署清单 | ✅ 并行会话已全部实建（agentui-secrets 三键+BFF env 交换链+signer 配对全实证）——仅剩 BFF_ASSERTION_INJECT_RAG=true 翻转（依赖 agentui 0.8.7 班车，R6 登记） |
| 回归 | ✅ 登录会话三端点探针（datasets/models/memories）全 200；owner 特权恢复后 effective 视图正确 |

## 1. 执行记录（产线操作全留痕）

- 通道：ssh -p 2215（既有转发，跳板 10.99.24.15 仍断=R6-R10 同源）；脚本 scp 至产线
  host 执行（host 有 kubectl/python3/openssl）。
- A1 时序：scp provision → 实跑（缺键→重建轮换，PROVISION-OK 9 键）→ 双 Deployment
  restart → 收敛验证（CONVERGED）→ 三键+token 通道实证 → 脚本缺陷修复（b8e43f1 合流）
  → 增量路径活体验证（删键→补写→token 不变）。
- A2：backfill-sync dry-run（121/11 行）→ apply（→132，0 drift）→ 消费轮 users=11 →
  二次重投（→143）→ 消费轮 users=11 → tenant_role=owner 落库（updated_at 实证）。
- A3：pg_dump 七表备份（pod /tmp/bak-*.csv）→ 三步变更 → 验证发现 owner 未物化 →
  回滚停用段 → 特权恢复。
- pull-test：四镜像 throwaway pod 验证（ImagePullBackOff 全数=0.42.22 未出图实锤）。

## 2. 受限注记（R6）

- **R6-RW-01（已解除——诊断修正）**：v0.42.22 镜像实际**已出图**——三 job
  （kb-app-release #166/dsl-go #73/mem-go #79）全部 SUCCESS 且 TAG_NAME=v0.42.22
  （Jenkins API 实证）；初次 pull-test 跑在 kb-app-release #166（22min 构建）完成
  之前=误判"webhook 失效"。用户选择 ① SSO 直点，实际无需触发（构建已在飞）。
  经验：pull-test 前先查 job lastSuccessfulBuild 的 TAG_NAME（参数形态
  TAG_NAME/RELEASE_TAG 双键）。
- **R6-RW-02**：3c 停用段已回滚=**3c 未完成**（本地行恢复 effective；foreign_source_row
  冲突记录保留 unresolved——重跑时一并销账）。重跑前置=owner 物化核验（本 REPORT §0
  A2 已预验 tenant_role 在档，物化只欠 0.42.22 消费）。
- **R6-RW-03**：BFF 灰度键翻转依赖 agentui 0.8.7 班车（0.8.6 镜像无 uid-inject 代码，
  翻转=惰性）；Secrets 三键已实建（并行会话）。
- **R6-RW-04**：provision 轮换事故复盘——本批首次实跑触发 token 轮换（脚本缺陷 F-UDS-05
  死代码分支），401 窗口由双重启收敛关闭；重跑验证+增量路径修复已闭环（b8e43f1）。
- **R6-RW-05**：detectForeignRows 产线首证——每轮 WARN 4 foreign rows+cross_source
  记账 ×2（01:48 轮），guard 批检测在产线活体运行 ✓。

## 3. 遗留建议（不阻塞）

- rag/dsl/mem 的 v0.42.22 Jenkins job 需人工核对（tag webhook 失效族）。
- simon 双成员键解析口径（Phase 2 遗留）随 Phase 3 并档终审。
- provision 脚本考虑 --no-rotate 显式旗标（当前缺键=补写、token 缺失才轮换的新语义已够）。

## 4. 九步闭环声明

调研（backfill 资产全读+产线盘点+双会话工作面勘验）→ spec（执行批=批准门即批）→
执行（A1 provision/重启/收敛 → A2 重投/消费/核验 → A3 三步+回滚 → A4 盘点）→
发现（F-UDS-05 死代码分支实锤+F-UOU-01 修正定性）→ 验证（三键/token 通道/owner
落库/特权恢复/回归探针）→ REPORT+台账+记忆。执行批无新增代码（双会话合流 b8e43f1
已含全部修复；本批=执行+发现+安全处置）。


---

## 终态更新（2026-12-22 当日收口，全部完成）

| 项 | 结果 |
|---|---|
| R6-RW-01 解除 | ✅ 三 job v0.42.22 构建 SUCCESS（#166/#73/#79）→ 四镜像 pull-test 复核：rag-go Running、combined/mem/dsl "Failed"=拉取成功容器退出（与 ImagePullBackOff 本质区别——镜像在位） |
| 提版 | ✅ combined/rag-go/mem 三锚点+Chart appVersion 已由发版管道自动落（main 749eefa/4eecd31）；dslService 补提版 ddd65d1（v0.42.19→v0.42.22-arm64，已知锚点欠债的补齐） |
| ArgoCD sync | ✅ admin 密码通道（argocd-initial-admin-secret）+ argocd-server pod CLI → intellect-kb-app-prod sync → **三 rollout 全落**（combined 0.42.22/dsl v0.42.22-arm64/mem v0.42.22-arm64，2/2+1/1 Running） |
| **owner 物化** | ✅ 0.42.22 refresh sweep 产线首证：Simon Gu/刘俊 **uid 行 tenant owner enabled=1**；刘俊旧 normal 行被 refresh 正确停用（max 只升不降+旧行 disable 语义全对） |
| **Phase 3c 完成** | ✅ 重跑停用段：两条人工行 ext enabled_local=0+membership 软删+冲突销账维持 → effective 终态=**owner 全由 uid 行承载**（Simon Gu/刘俊 uid=owner enabled；1303027/simon local=disabled 可逆；Admin/intellect 系统行保留 per R6-R11） |
| provision 双缺陷修复链（F-UOU-03） | ✅ 第二实锤：增量补写 patch 的 payload 经 shell 双层引号展开被撕碎（invalid character 'd' BadRequest，set -e 退出被输出截断掩盖）+ PEM→base64 换行二次断裂——修复=tempfile payload（R-DSS-07 纪律）+ base64 -w0；实跑 PROVISION-OK 增量路径+9 键+PEM 在位+dsl pod env 三键（重启消费） |
| 全链回归（0.42.22） | ✅ 登录会话探针 datasets/models/memories 全 200 + **建库→删库全链**（e2e-owner-verify-1222：create 200→delete 200→归零）——owner 全由 uid 行承载、人工行停用态下端到端无感 |
| dsl healthz | ✅ boundary JSON 200（v0.42.22 + 断言三键武装态） |

### #20 双身份冲突终态

owner=uid 主数据行（Simon Gu/刘俊）enabled；两条人工行 kb_user_ext.enabled_local=0
（可逆）+membership 软删+冲突销账 resolved=1；Admin/intellect 系统行保留（R6-R11）。
**结构性结论：#20 人工行并档完成——uid 主数据承担 owner，人工直插通道退役。**
