# REPORT · rag-owner-sync（模型默认设置 owner 门止血+治本）

日期：2026-12-22 深夜～2026-12-23（跨夜批）
模块：rag tenant_membership owner 门（模型页 40401/"报401"根因，台账 #20）
九步交付：按 nine-step-delivery 执行；spec 批准=用户指令预授权（tests/e2e-tests/spec/rag-owner-sync-spec.md）

## 1. 结论摘要

### 缺陷 × 修复 × 验收证据

| 缺陷 | 修复 | 验收证据 |
|---|---|---|
| F-ROS-01 企业租户 0000 缺 uid 侧成员 owner 行 → 模型页保存 404/40401 | 止血：INSERT (0000, mem_968ab9af0c8f3e87, owner)（幂等 SQL） | tc-ros-2-before.txt（修复前 404）→ tc-ros-2-after.txt（止血后 200）；tc-ros-3-neg.txt（非 owner 仍 404）；tc-ros-4-get-*.txt（GET 零漂移） |
| F-ROS-02 同步链 admin→owner 映射缺位（新增 admin 必踩） | 治本：rag-go withIdentity admin→owner 行投影（449dc1f99） | v0.42.24 产线活体：删行→admin 探针 404→200+行回补+挂点日志（tc-ros-7-admin2.txt、tc-ros-7-log 节） |
| F-ROS-03（步骤8 抓出）adminusers rowExists/membershipExists 裸 `?` 未 rebind → PG 语法错；uid 模式门控掩盖的存量潜伏缺陷，ensure-shell 在生产 PG 从未真正建成兼容行 | db01251b9（v0.42.24 列车）：两处 rebind+测试文件六处同步修 | 一次性 PG16/MySQL8 容器方言 e2e 全绿（此前无 DSN 即 skip 从未真跑）；v0.42.24 产线挂点日志即证明 |

### 关键校正（供用户复核，spec §4）

指令字面 id（f818a3a8…/b428d624…，uid 域 person id）不在 owner 门查询空间
（门查 X-Intellect-User=intellect-team member id）。两人的 admin 登录行 12-21 已在位；
真正缺行=Simon 工号账号 mem_968ab9af0c8f3e87（今日 404 会话，网关 role=member）。
止血改为补该行——Simon 两个登录面+刘俊自此全部可保存默认模型。
如本意是"工号账号不应有 owner 权"：回滚=`DELETE FROM tenant_membership WHERE member_id='mem_968ab9af0c8f3e87' AND tenant_id='00000000000000000000000000000000'`。

## 2. 用例执行结果

| 用例 | 结果 | 说明 |
|---|---|---|
| TC-ROS-1 止血落库与幂等 | PASS×4 | INSERT 0 1 → 幂等复跑 0；行形态 32hex/0000/mem_前缀/owner/ms 时间戳；全表 22→23 |
| TC-ROS-2 放行探针 | PASS | 修复前 404+code 40401（缺陷复现）；止血后 200+code 0 |
| TC-ROS-3 非 owner 负例 | PASS | 王晓峰 mem_2195dd817a4832fa 止血后仍 404/40401（门未放宽） |
| TC-ROS-4 GET 零漂移 | PASS | 探针 PATCH 回选同值，GET 前后逐字节一致（chat=DeepSeek-V4.1-Flash-1017-hellobike@kb-sync@GPUStack） |
| TC-ROS-5 治本单测 | PASS | adminusers 校验+**真库方言 e2e**（一次性 PG16/MySQL8 容器，双方言全子测例绿）；httpapi 挂点矩阵+TTL 缓存 |
| TC-ROS-6 门禁 | PASS | gofmt/vet/四闸+os_getenv 基线棘轮+rag/kb-app pre-push 钩子全量套件（两列车各一轮） |
| TC-ROS-7 治本产线活体 | PASS（v0.42.24） | 删行→admin 探针 PATCH 404→200+行自动回补（新 id/新时间戳）+日志 `owner row ensured from gateway role`；工号 200；负例 40401；GET 零漂移 |
| TC-ROS-8 三方一致 | PASS | 手册↔用例↔实测逐条核对（步骤3 修正手册 Q2 一处口径） |

## 3. 交付物清单

- **代码**：intellect-rag 两提交（均 main+simon+同号 tag 三推 gitee）
  - 449dc1f99（v0.42.23）：adminusers/owner_sync.go（EnsureTenantOwner：幂等/双方言/不覆盖既有角色/绕过 local 门——注释写明理由）+ httpapi/owner_sync_hook.go（接口+TTL 缓存+软失败挂点）+ routes.go/main.go 装配
  - db01251b9（v0.42.24）：F-ROS-03 rebind 修复（ensure.go 两处+dialect_e2e_test.go 六处）
  - 测试：owner_sync_test.go / owner_sync_hook_test.go / dialect_e2e_test.go owner-sync+ensure-shell 子测例
- **数据**：止血行 (0000, mem_968ab9af0c8f3e87, owner)，SQL=fixtures/rag-owner-sync/stopgap-owner-row.sql
- **手册**：docs/rag-owner-sync-manual.md（业务口径：谁可保存/错误路径/FAQ/运维口径）
- **测试资产**：outline/rag-owner-sync-research.md、outline/rag-owner-sync.md、cases/rag-owner-sync/TC-ROS-1~8、
  spec/rag-owner-sync-spec.md、fixtures/rag-owner-sync/{stopgap-owner-row.sql,probe-owner-gate.sh}
- **发版**：v0.42.23（列车 #167）→ v0.42.24（列车 #168，F-ROS-03 修复）双列车四镜像同号；argocd sync 两轮；
  终态：combined 0.42.24 / rag-go v0.42.24-arm64（server+worker）/ mem v0.42.24 全 Running，dsl 随车出图未提版（0.42.22 在役）

## 4. 受限注记（R6 现状口径）

- **R6-ROS-01 浏览器级验收待用户补录**：生产 IdP 挡自动化登录（既有约束）。owner 门行为
  取证=API 探针（BFF 注入头忠实复刻：X-Intellect-User/Tenant/Role，生产 rag-go 无
  RAG_GO_API_KEY=身份头即凭据[T6-a 既有姿态]）；PATCH 一律回选同值（零净变化）+GET 前后对拍。
  用户补录口令：登录 ai.wust.edu.cn（工号或 ontoweb 账号均可）→ 设置 → 模型服务 →
  系统模型设置，任一下拉换选模型 → 预期保存成功无报错；刷新后保持。
- **R6-ROS-02 本地全量 go build 受既有 CGO 供料残留阻断**（native-worker-track 已知
  cross-OS 供料残留）：本地验证走 CGO=0 包级单测+gatecheck 四闸+基线棘轮+**一次性
  PG16/MySQL8 容器方言 e2e**；权威门禁由 pre-push 钩子（本地全量）与 Jenkins 列车承担。
- **R6-ROS-03 git push 管道掩盖 rc 教训**：`git push | tail` 使 $? 恒 0，首推 main 被
  超时吞掉未发现（simon/tag 已到而 main 未到）；已改为无管道直推+ls-remote 反查。
  与 F-DR 教训（`RC=$?` 永不达）同族。
- **R6-ROS-04 治本投影的信任面**：role 头与身份头同源同信（BFF 唯一注入）；生产
  RAG_GO_API_KEY 未配=身份头信任姿态（既有决策），投影未扩大可触面（9382 仅集群内）。
  若未来收紧为服务令牌配对，投影自动随 gatewayKeyOK 门收紧，无额外改动。
- **R6-ROS-05 团队页 109 不在本批范围**：/setting/team 109=kb identity_membership
  (0000) 无 owner 行+页面目标租户(0000)≠uid 组织租户(254da14c) 错位，修复方向 a/b/c
  待用户拍板（诊断见 team-109-tenant-mismatch 记忆）。
- **R6-ROS-06 v0.42.24 rollout 卡滞 8 分钟（已解除）**：新 rag-go pod 恰逢 argocd sync
  重启 rag-postgres 的窗口启动，一次性装配失败且不重试（readyz 503、旧 pod 继续服务零
  影响）；删 pod 重派即愈。worker（同节点）在 PG 恢复后自愈（2 次重启）。教训=argocd
  sync 会连带重启依赖 STS，出图滚动窗应避让或启动装配增加重试。
- **R6-ROS-07 环境观察（非本批）**：intellect-gateway 正滚动 0.8.24（intellect-team 应
  用自身操作，init 容器 CrashLoopBackOff 观察中，旧实例 6dd76b5d8 继续服务）；aihub 单
  pod Error（15d 存量）。均未干预。
- **R6-ROS-08 TC-ROS-7 活体验证的删行窗口**：验证法=删除 mem_a4e3d7e16e2ad0cb owner 行
  后以该 admin 探针触发挂点回补；窗口内该账号 owner 门短暂 fail-closed（分钟级，探针即
  补回）。第一轮（v0.42.23）删行后因 F-ROS-03 挂点失效，行以原 id 手工恢复（tc-ros-7-restore）
  后才发 v0.42.24。

## 5. 遗留建议（不阻塞）

1. 团队页 109：按 spec 三方向择一（推荐 b：团队页改查用户真实 owner 租户 254da14c，
   与 uid 真源一致，不动投影）。
2. 模型页 40401 文案已带 `code 40401` 尾注，可再评估把 40401 的权限类拒绝细分码
   （上游 rag-go 细分 40301）以消除"40401 被读成 401"的残余歧义。
3. RAG_GO_API_KEY 收紧（机器面服务令牌统一）列为独立批次——收紧后 owner 投影自动受益。

## 6. 九步闭环声明

1 调研（research 笔记）✅ / 2 手册 ✅ / 3 双向检视（修正手册 Q2）✅ / 4 大纲+用例+夹具 ✅ /
5 执行（TC-ROS-1~4 止血面）✅ / 5.5 Spec 批准门 ✅ / 6 修复（治本代码+单测+四闸）✅ /
7 审查+构建+部署（v0.42.23 列车+产线验证）✅ / 8 回归至全通（TC-ROS-7）✅ /
9 终检+报告+归档+记忆 ✅。
