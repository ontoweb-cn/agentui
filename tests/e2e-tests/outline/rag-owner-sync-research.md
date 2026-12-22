# rag-owner-sync 调研笔记（2026-12-22）

模块：rag-go tenant_membership owner 门欠账的止血+治本（模型页 40401 根因，台账 #20 闭环）。
代码仓：intellect-rag（治本）/ 生产 PG intellect_rag（止血数据）。

## 1. 缺陷链（已在同日早前诊断中产线实证）

- 模型页「系统模型设置」选中模型 → 前端 `PATCH /api/bff/proxy/v1/models/default`
  （src/hooks/use-llm-request.tsx:588 → src/utils/api.ts:79）
- BFF 按 RAG_GO_RULES `/api/v1/models → rag-go:9382` 透传（deploy/k8s/agentui.yaml:146）
- rag-go `SetTenantDefaultModel`（intellect-rag internal/metadata/batch3.go:344-367）owner 门：
  `SELECT count(*) FROM tenant_membership WHERE tenant_id=<X-Intellect-Tenant> AND member_id=<X-Intellect-User 原样> AND role='owner'`
  为 0 → `ErrNotFound` → HTTP 404 + 信封 `{code:40401}` → toast「目标不存在，或当前账号无权操作 (code 40401)」被读成"401"
- 产线证据：BFF pod 日志 PATCH→404 ×5（2026-12-22 15:11-15:13 UTC）；rag-go 侧 404、1ms=门短路；同页 GET 全 200

## 2. 身份头链与 id 空间（关键校正）

- `X-Intellect-User` 来源：BFF proxy.ts:84 `resolveMemberInfoFromContext` →
  intellect-team `GET /api/members/me` 的 `data.id`（bff/src/services/member-id-resolver.ts:118）
  = **intellect-team member id（mem_* 形态）**，非 uid/kb person id
- rag-go `identityFromLegacyHeaders`（internal/httpapi/identity.go:268-308）：
  UserID=剥 mem_ 前缀；MemberID=带前缀原样；owner 门取 `MemberID||UserID`
  （metadata/batch3.go:355-358）→ **tenant_membership.member_id 行必须存带 mem_ 前缀原样形态**
- 用户指令中的 f818a3a8…(Simon Gu)/b428d624…(刘俊) 是 kb identity_user.id（uid 域），
  **不是 owner 门查询空间**。 intellect-team members 实测（intellect-postgres）：
  - Simon ontoweb 账号 = `mem_a4e3d7e16e2ad0cb`，role=admin（oidc）→ 0000 owner 行**已存在**（12-21 修复）
  - 刘俊 = `mem_3c53f7c5442ed83d`，role=admin（oidc）→ 0000 owner 行**已存在**（12-21 修复）
  - Simon 工号账号 1302031 = `mem_968ab9af0c8f3e87`，role=member（local）→ **无行 = 今日 404 会话**

## 3. 既有同步链盘点（为何 0000 owner 行无人建）

- kb-app 换票 → rag-go `POST /internal/v1/users/ensure-shell`（kb-app internal/issuance/ragshell.go →
  rag-go internal/httpapi/usershell_routes.go → adminusers.EnsureUserShell）：
  成员行写入被 `membershipWritesEnabled()`（=IdentityMode=="local"）门控，
  **uid 模式生产跳过**（ensure.go:120-123）——per-user 租户行是 python 时代遗物
- ensure-shell 端点门控二锁死 per-user shell（usershell_routes.go:75-79），不是 owner 映射的挂点
- rag-go directory 包 CreateTenant/AddTenantMember 无生产调用方；`sync_membership` 是 python 遗产（已删）
- kb-app uid 同步（"identity sync done" 日志）只写 identity_* 投影表，与 members 分属两个 PG 实例
  （intellect_rag vs intellect-postgres），跨实例 join 不可行

## 4. 治本设计（落点=rag-go 请求链 role→owner 投影）

- 挂点：`withIdentity`（internal/httpapi/routes.go:463-506）身份解析成功后、probeLegacyOnly 旁
- 规则：`X-Intellect-Role ∈ {admin, owner}` 且 caller 身份在位 → 幂等确保
  `tenant_membership(caller.TenantID, memberLookupID, 'owner')`；
  memberLookupID = `MemberID` 非空取之，否则 `UserID`（与 owner 门查询形态逐位一致）
- 信任依据：role 头与 user/tenant 头同源（BFF 唯一注入方、客户端头剥离、GAP-11 服务令牌配对），
  与既有身份头信任模型一致；不放宽任何 owner 门读取语义（读侧零改动）
- 形态：soft-fail（写失败仅告警，请求继续——门仍 fail-closed）+ Server 级 TTL 去重缓存
  （member/tenant 键，首见一笔 SELECT+偶发 INSERT，TTL 内零 DB 开销）+ 成员角色非 admin 零开销
- 存储：复用 `s.cfg.UserShell`（*adminusers.Store，main.go:239 已装配）新增
  `EnsureTenantOwner(ctx, tenantID, memberID string) (created bool, err error)`——
  先查后插（对齐 ensure.go 幂等风格，不依赖唯一索引）、role='owner'、id=metadata.NewID()、
  双方言 rebind/quote、不走 membershipWritesEnabled 门（本投影正是为 uid 模式而设，注释写明）
- 显式不做：member/normal 角色不投影（uid/网关 role 是真源，1302031 类工作账号保持 fail-closed）；
  不动 owner 门读侧；不新增 env（G-CODE os_getenv 基线棘轮不涨）

## 5. 止血设计（生产数据，幂等 SQL）

- 插入 `(00000000000000000000000000000000, mem_968ab9af0c8f3e87, owner)` 一行
  （ON CONFLICT DO NOTHING；id=32hex 随机；create/update 时间戳 ms——对齐 12-21 修复行形态）
- 指令中的 f818a3a8/b428d624 两 id 不插（死行：owner 门永不以此形态查询）；
  两人对应 admin 登录的行 12-21 已在位——止血后 Simon 两个登录面（admin+工号）与刘俊全部放行

## 6. 验证通道

- API 探针（零净变化）：带身份头直打 rag-go PATCH /api/v1/models/default 回选同值
  ——模拟 BFF 注入形态（X-Intellect-User=mem_968…、X-Intellect-Tenant=0000、
  X-Intellect-Role=member、X-Intellect-Service-Token=RAG_GO_API_KEY），
  期望修复前 404 → 止血后 200；GET 前后对拍租户默认模型列零漂移
- 非 owner 负例：王晓峰 mem_2195dd817a4832fa（member）PATCH 仍 404/40401
- 治本单测：adminusers EnsureTenantOwner 单测 + httpapi 挂点单测（fake store 断言只对 admin 触发、
  幂等、软失败不阻断）

## 7. 发版链

rag 仓 main=264b4b77a；生产 rag-go=v0.42.22-arm64；治本随下一列车（tag→Jenkins→ArgoCD）。
止血为纯数据变更，落库即生效，无需发版。
