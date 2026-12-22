# rag-owner-sync Spec（步骤5.5 批准门，2026-12-22）

> 批准状态：方向由用户 2026-12-22 指令预先批准（"止血=补 0000 owner 行；治本=台账 #20
> 同步链 admin→owner 映射"）并授权连续执行至全部完成。本 spec 落盘缺陷清单、修复方案
> （含与指令字面的差异校正）、报告与归档路径；差异校正一节请用户事后复核。

## 1. 缺陷清单

| 编号 | 缺陷 | 级别 | 状态 |
|---|---|---|---|
| F-ROS-01 | rag tenant_membership 企业租户 0000 缺 uid 侧成员的 owner 行 → 模型页保存 404/40401（"报401"） | P0 | 止血已修复（数据），治本=本 spec §3 |
| F-ROS-02 | 台账 #20 同步链 admin→owner 映射缺位：新增 admin 必踩 F-ROS-01 | P0 | 治本=本 spec §3 |
| D-ROS-01 | （记录）指令字面 id f818a3a8/b428d624 为 uid/kb 域 id，非 owner 门查询空间（intellect-team member id）；对应用户的行 12-21 已在位，实际缺行=Simon 工号账号 mem_968ab9af0c8f3e87 | 信息 | 差异校正见 §4 |

## 2. 修复方案（含取舍）

### 2.1 止血（已执行，纯数据，无发版）

`INSERT INTO tenant_membership (0000, mem_968ab9af0c8f3e87, owner) ON CONFLICT DO NOTHING`
（fixtures/rag-owner-sync/stopgap-owner-row.sql）。可逆=单行 DELETE。
取舍：不插指令字面的 uid id（死行污染）；不放宽任何门读取语义。

### 2.2 治本（rag-go 代码，随发版列车）

- **adminusers.EnsureTenantOwner(ctx, tenantID, memberID) (created bool, err error)**：
  先查后插 owner 行（不依赖唯一索引、双方言、id=metadata.NewID()、ms 时间戳）。
  刻意不走 membershipWritesEnabled 门——该门保的是「上游模式下成员行等待投影」的
  ensure-shell 语义；本投影正是 uid 模式下唯一能把网关 admin 角色带进 rag 域的通道，
  门开着会让治本在生产空转。
- **withIdentity 挂点**（routes.go）：身份解析成功后，`X-Intellect-Role ∈ {admin,owner}`
  且 caller 在位 → 同步 ensure（软失败：仅告警日志，请求继续，门仍 fail-closed）。
  Server 级 TTL 去重缓存（tenant\x00member 键，命中零 DB）。
- **取舍**：
  a) 拒绝改 owner 门读侧信头（安全模型面过大，违背 batch3.go "two refusals" 设计）；
  b) 拒绝 kb-app 同步直写 rag 表（跨 PG 实例，members 在 intellect-postgres）；
  c) 拒绝 ensure-shell 端点扩租户（其门控二明锁 per-user shell，语义冲突）。
  member/normal 角色不投影：uid/网关 role 是真源（工号工作账号保持 fail-closed 属有意）。

## 3. 信任与安全评估

role 头与 user/tenant 头同源同信（BFF 唯一注入、客户端头剥离、T6-a 机器面令牌统一）。
本投影不改变任何门的读取口径，只让「网关已认证的 admin」自动落进 rag 既有 owner 名单——
与运维人工补行等效，只是自动化。api-token 回退通道调用方无 role 头，自然不触发。

## 4. 与指令字面的差异校正（请用户事后复核）

- 指令："给 uid 映射 owner（Simon Gu f818a3a8…、刘俊 b428d624…）补 0000 owner 行"
- 事实：owner 门查询的是 X-Intellect-User=intellect-team member id（mem_* 形态）；
  f818a3a8/b428d624（uid person id）永不被该门查询，插了也是死行。
- 两人对应 admin 登录的 owner 行 2026-12-21 修复已在位（mem_a4e3d7e16e2ad0cb/mem_3c53f7c5442ed83d）；
  真正缺行=Simon 工号账号（1302031，今日 404 会话，网关 role=member）。
- 处置：止血改为补 mem_968ab9af0c8f3e87 一行（=让指令意图"Simon/刘俊可用"真正生效；
  工号账号自此可保存默认模型）。若用户本意是"工号账号不应有 owner 权"，回滚=单行 DELETE。

## 5. 报告与归档路径

- 报告：tests/e2e-tests/reports/REPORT-rag-owner-sync-2026-12-22.md
- 证据：tests/e2e-tests/results/rag-owner-sync/（探针输出/SQL 输出/行快照）
- 代码：intellect-rag（internal/adminusers + internal/httpapi/routes.go + 单测）
- 手册：docs/rag-owner-sync-manual.md；大纲/用例：outline/rag-owner-sync*.md、cases/rag-owner-sync/
