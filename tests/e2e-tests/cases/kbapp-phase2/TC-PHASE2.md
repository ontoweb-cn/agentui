# 用例：kbapp-phase2（Phase 2 身份/租户管理替换，U6–U13）

- 截图目录：无（本批为后端/路由单测与门禁；U11 UI 以 jest 断言，真实浏览器走查留发版后）
- 前置依赖：kb-app / rag-go / agentui 工作区；SQLite 内存夹具（Go）/ jsdom（jest）
- 隔离声明（R3/R5）：单测夹具均临时库/内存库（`t.TempDir()`/`file:tenantapi_test`/`:memory:`），用例结束自动清理，无共享数据写入；无生产调用。
- R6 现状口径：本批未部署/未做生产实测；开关默认关闭保持现网行为（详见 REPORT §4）。

| 编号 | 目的 | 前置/数据 | 预期 | 结果 |
|---|---|---|---|---|
| TC-P2-01 | rag OffboardUser 处理活跃账号 | `newCascadeFixture` + `u-owner` is_active=1 | 先停用再完整级联：user/tenant/knowledgebase/api_token 全清；重复调用 not_found | PASS |
| TC-P2-02 | rag OffboardUser 拒绝超管 | 插入 `u-root` is_superuser=1 | status=refused，message 精确，行保留 | PASS |
| TC-P2-03 | rag 按 email 解析与缺失 | `other@example.com`；不存在的 id/email；空目标 | deleted（回 user_id）；not_found；not_found | PASS |
| TC-P2-04 | rag 停用先于级联失败 | 活跃 `u-other` + 重复 email 触发级联拒绝 | 返回 failed 且 DB is_active=0（重试不再活跃） | PASS |
| TC-P2-05 | rag offboard 路由门控与载荷 | 无钥匙 / 错令牌 / 缺令牌 / 正常 / 空体 / 51 目标 | 503 / 401 / 401 / 200 results / 400 / 400（store 未被调用） | PASS |
| TC-P2-06 | kb-app Offboard 本地清理+下游 | 种子 identity_user/kb_user_ext/membership/api_token（本地+legacy+他人）/legacy user（含超管）/fake Rag+Mem | kb_user_ext→0、membership→0、本地+legacy token 删、他人 token 保留、legacy user 停用（超管不动）、rag 收候选 id+精确 legacy 邮箱、mem 按候选清理 | PASS |
| TC-P2-07 | kb-app Offboard 错误记录 | fake Rag/Mem 均报错 | Result.OK=false，errors 含 rag/mem；本地清理仍完成 | PASS |
| TC-P2-08 | 队列重试至成功 | Enqueue（含重复）→ Drain 失败（pending/attempts=1/last_error）→ 下游恢复 → Drain（done/attempts=2）→ 再 Drain 为空 | 全程符合；行数幂等=1 | PASS |
| TC-P2-09 | OnSyncEvents 入队+drain | 单事件 missing | 队列 status=done、reason=missing | PASS |
| TC-P2-10 | Syncer 迁移上报 | ext1 deleted、ext2 pending、ext3 已停用；第二轮同输入 | 第一轮 2 事件（deleted/disabled，含 email）；第二轮 0 事件；enabled_upstream 落 0 | PASS |
| TC-P2-11 | Reconcile 报告只读 | local 3 活跃 + 1 未链接；live 2 persons/1 team/1 project（含 missing） | orphans/missing/unlinked 精确；Applied=false；DB 未变 | PASS |
| TC-P2-12 | Reconcile apply | 同上 apply=true + hook 记录 | orphan user 停用+墓碑+offboard 事件(missing)；超管/活跃不受影响；orphan team/project archived=1；第二轮无 orphan | PASS |
| TC-P2-13 | UIDSource FullLiveCodes | fake uid 分页 persons/teams/projects（含 deleted 覆盖） | live 集正确（最后一条为准）；`sinceSeq` 仍 0（水位不变） | PASS |
| TC-P2-14 | reconcile 路由门控与 apply 参数 | 无令牌/错令牌/正常/apply=true | 501 / 401 / 200 applied:false / 200 applied:true 且 DB 停用 | PASS |
| TC-P2-15 | tenantapi 读投影 | fixture identity_user+kb_user_preferences+membership | GET /tenants、/tenants/{id}/users 展示 display_name/email/avatar/is_active/update_date；邀请/移除等写路由契约不变 | PASS（全量套件） |
| TC-P2-16 | searchapp 读投影 | fixture identity_user+kb_user_preferences+search | 列表/详情 owner 昵称头像来自投影；既有契约（建/改/查/权限）全绿 | PASS（全量套件） |
| TC-P2-17 | 写面冻结矩阵 | frozen=true；12 条路径（/admin/v1 写/读、/api/v1/admin/users 写/读、keys 两路、/services） | 写 403、读 200、keys 200、services 200 | PASS |
| TC-P2-18 | 写面默认不冻结 | frozen=false | /admin/v1/users、/api/v1/admin/users、/admin/v1/sync 均 200 | PASS |
| TC-P2-19 | 内部 sync 路由门控 | 未配令牌/错令牌/缺令牌/好令牌 incremental | 501/401/401/200（body 含 users:1） | PASS |
| TC-P2-20 | U11 迁移提示与跳转 | MemoryRouter /legacy → PortalMigrated('/uid/org') | 渲染提示；1600ms 后跳到 /uid/org；点击按钮立即跳 | PASS |
| TC-P2-21 | 门户旧路径重定向回归 | portal-route-redirects 套件 | 12 例仍通过（U11 未破坏门户映射） | PASS |
| TC-P2-22 | 全量门禁 | kb-app `scripts/go-gate.sh`；rag `scripts/lint_gate.sh`；agentui `tsc` | 全绿（存量计数未增长；golangci-lint 0） | PASS |

> 回归说明：所有断言以各仓实际单测/门禁输出为依据；未执行项=生产部署/真实浏览器（R6-P2-01/08）。
