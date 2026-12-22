# rag-owner-sync 测试大纲（2026-12-22）

模块：模型默认设置 owner 门（rag tenant_membership）止血+治本。
关联手册：docs/rag-owner-sync-manual.md；调研：outline/rag-owner-sync-research.md。

## 通用声明

- **截图目录**：results/rag-owner-sync/（本模块为后端/数据面，证据=探针输出存档+DB 快照，
  浏览器截图仅在用户自助登录补录时归档）
- **原生弹窗**：不涉及
- **R6 现状口径**：生产 IdP 挡浏览器自动化登录（既有约束，见 dev-runtime-state 记忆），
  owner 门行为取证采用「API 探针」替代：以 BFF 同构的身份头直打 rag-go
  （X-Intellect-User/Tenant/Role + X-Intellect-Service-Token，均为 BFF 注入头的忠实复刻）。
  PATCH 探针一律**回选同值**（零净变化），并以 GET 前后对拍证明无漂移。
  浏览器级最终验收（用户点选模型不报错）留待用户自助补录，不阻塞交付。
- **隔离**：探针只触碰租户 0000 的模型默认列且值回写不变；测试数据零新增
  （owner 行为授权数据而非用例数据，落库前由 spec 批准）。

## 用例矩阵

| 编号 | 主题 | 优先级 | 类型 |
|---|---|---|---|
| TC-ROS-1 | 止血 owner 行落位与幂等 | P0 | 数据 |
| TC-ROS-2 | owner 门放行探针（工号账号，修复前 FAIL→止血后 PASS） | P0 | API 探针 |
| TC-ROS-3 | 非 owner 负例（成员账号仍拒） | P0 | API 探针 |
| TC-ROS-4 | GET 默认模型零漂移 | P0 | API 探针 |
| TC-ROS-5 | 治本：EnsureTenantOwner 单测（幂等/双方言/role 过滤） | P0 | 单测 |
| TC-ROS-6 | 治本：withIdentity 挂点单测（admin 触发/member 不触发/软失败不阻断） | P0 | 单测 |
| TC-ROS-7 | 治本产线验证（新镜像：admin 探针幂等不重建+日志可观察） | P1 | API 探针 |
| TC-ROS-8 | 手册三方一致性终检 | P1 | 检视 |

## 执行顺序

TC-ROS-4（基线）→ TC-ROS-3（负例基线）→ TC-ROS-2（修复前 FAIL 取证）→
TC-ROS-1（止血落库）→ TC-ROS-2/3/4 重跑（放行+负例仍拒+零漂移）→
TC-ROS-5/6（治本单测，随步骤6）→ TC-ROS-7（随步骤7 部署）→ TC-ROS-8（随步骤9）。
