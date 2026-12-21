# REPORT-uid-smtp-forgot-closure（R6-PR-02/03 核验+忘记密码闭环评估）-2026-12-22

> 九步交付核验+评估批。用户令：继续实施 R6-PR-02/R6-PR-03+评估忘记密码闭环。
> 调研结论=R6-PR-02/PR-03 的"缺口"均已被并行会话提前实现——本批=产线活体验证+
> 忘记密码闭环代码级评估（含两处产线配置实锤）。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| **R6-PR-02（SMTP 设置页）** | ✅ **已实现且产线活体验证**：门户 系统设置→邮件通知 TAB（portal/settings.tsx 收敛三入口，nav 门控 role:admin+orgScope）——SMTP 表单（主机/端口/认证/from/加密方式）+发送测试+通知模板预览+**最近通知统计（已发送 9/未发送 0/失败 0）**=邮件通道运营中（回填轮建号/重置通知实际送达）；UID_SMTP_* env 回落语义在页内明示 |
| **R6-PR-03（角色授权可管理化）** | ✅ **已实现**：RoleEditor（roles.tsx 1155 行）含权限网格（permissionMeta 目录+grantable=操作者权限集+保存 upsert POST /api/roles {permissions}）；role-detail 复用 RoleEditor；platform_admin 已含 person:password:reset（scope_all）——管理员可经门户把重置权限授予任意角色 |
| **B3 忘记密码闭环评估** | ⚠️ **代码链路在位、产线配置双缺口**——①auth（Casdoor fork）forget-password 全链在位（verification.go Forget 验证码+重置链+登录页"忘记密码?"项可见性配置）；②**缺口一=auth 库 provider 表 0 条 SMTP provider**（自服务忘记密码邮件发不出）；③**缺口二=账号 email 数据质量**（25 用户有 email；但 simon 同名双账号其一 email 为空、1302031 的 email=simon@wust.edu.cn 错挂）——重置邮件会发往错误/空邮箱 |
| 邮件通道双轨 | ✅ uid SMTP（门户可配，9 封已发）服务 uid 自有通知（建号/管理员重置）；auth SMTP（Casdoor provider）服务自助找回——**两轨独立，门户 SMTP 配置不覆盖忘记密码**（配置错位=常见误解，本批澄清） |

## 1. 忘记密码闭环评估（B3 详析）

### 1.1 两条密码恢复通道

| 通道 | 链路 | 依赖 | 现状 |
|---|---|---|---|
| **管理员重置**（门户） | 门户 person-detail 重置 → uid IdP SetPassword（一次性密码+强改）→ uid SMTP 邮件 **或** 门户单次展示 | uid SMTP（**已配置**，9 封已发） | ✅ 本批闭环（重置动作 0.8.7 上线后全通） |
| **自助忘记密码**（登录页） | 登录页"忘记密码?"→ auth forget 验证码（邮件）→ 重置表单 | auth SMTP provider（**未配置**，0 条）+ 用户 email 在位（25/有但质量参差） | ❌ 邮件发不出=断链 |

### 1.2 自助通道打通清单（运维/数据面动作，非代码缺失）

1. **auth SMTP provider 配置**：Casdoor 管理面建 SMTP provider 并绑组织/应用（Provider 表 0 条实证）；
2. **email 数据治理**：同名双账号（simon×2 其一无 email）与错挂 email（1302031→simon@wust.edu.cn）对齐——与 uid person.email 主数据核对后修 Casdoor user.email；
3. **"忘记密码?"登录项可见性**：Casdoor 应用 signinItems 配置核验（代码检查点=verification.go:216）；
4. **验收**：真实用户邮箱实测一条验证码邮件+重置登录。

### 1.3 过渡期运营口径

自助通道未打通前，**忘记密码的用户走管理员重置通道**（门户 person-detail→重置密码→
邮件/单次展示交付）——本批重置动作上线后该通道即闭环；自助通道按 §1.2 清单打通后
双轨并行。

## 2. 受限注记（R6）

- **R6-SF-01**：B1/B2 的"实施"均为核验性质（并行会话已实现）——本批无新增代码；
  产线 UI 验证=浏览器实查（settings smtp TAB 渲染+表单齐全实证）。
- **R6-SF-02**：auth SMTP provider 的配置入口=Casdoor 管理面（intellect-auth 自有
  UI/API），不在 agentui 门户范围——配置动作归 auth 运维。
- **R6-SF-03**：email 数据治理涉个人数据修正，执行需主数据核对（uid person.email
  为权威源），本批只登记不改动。

## 3. 九步闭环声明

调研（uid SMTP 端点/SPA 形态/agentui 侧现状/role-detail/忘记密码链五点）→ 发现
（R6-PR-02/03 已实现）→ 产线验证（浏览器 settings TAB 实查+SMTP 统计+auth DB 三查）
→ 评估（忘记密码双通道矩阵+自助打通清单+过渡口径）→ REPORT+台账+记忆。
