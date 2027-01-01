# 测试用例：kbapp-profile（Phase 1 个人资料/偏好收口）

- 截图目录：`tests/e2e-tests/results/kbapp-profile/`（本轮为自动化测试证据：日志/输出；浏览器产线实测见 R6）
- 前置依赖：kb-app 新 profile 域（`internal/profile`、`kb_user_preferences` 迁移）；AgentUI BFF 开关与 PATCH 路由；AgentUI 资料页/hook 改造
- 隔离声明：所有自动化测试在内存 sqlite/临时目录/进程内 mock 中运行，不触达生产数据；本地冒烟仅用 `e2e_kbapp_profile_*` 测试身份并在结束后删除测试行（R3/R5）
- 原生弹窗：无（文件上传走组件内部 input；本轮自动化不触发系统文件选择框）
- R6 现状口径：产线 UI 需生产 SSO 会话，本地自动化不驱动生产登录；浏览器实测列 R6

## G1 kb-app profile handler（Go 单测：`internal/profile/handler_test.go`）

### TC-KBPROF-G1-01 企业 header 通道解析 mem_* 并读取偏好
- 目的：验证 `X-Intellect-User: mem_xxx` 经 resolver 映射本地 id，GET 返回合并视图。
- 前置：sqlite 建 `kb_user_preferences` 并预置偏好；fake resolver 返回本地用户；UserAuth 配置 HeaderTrustToken。
- 测试数据：夹具 `fixtures/kbapp-profile/prefs-normal.json`（avatar data URL、timezone Asia/Shanghai、language zh、color_schema dark）。
- 优先级：P0；手册 §3.1。
| # | 操作 | 预期结果 | 截图/证据 |
|---|---|---|---|
| 1 | GET `/api/v1/users/me`，带 `X-Intellect-User: mem_abc`、`X-Intellect-Tenant: t1`、`X-Intellect-Service-Token: svc` | HTTP 200，`code:0`；`data.id`=本地 id；`nickname/display_name/email/avatar/timezone/language/color_schema` 正确；`password_editable=false`；`identity_source=uid`；`preferences` 与预置一致 | 测试输出 `handler_test.log` |

### TC-KBPROF-G1-02 偏好为空时的默认视图
- 目的：无偏好行时 GET 正常返回 null 偏好。
- 预期：`code:0`；`avatar/timezone/language/color_schema` 为 null；`preferences.avatar` 为 null。

### TC-KBPROF-G1-03 PATCH 保存偏好并可再次读取
- 目的：写后读一致；时区旧格式归一化为 IANA id。
- 数据：body `{"avatar":"data:image/png;base64,AAAA","timezone":"UTC+8\tAsia/Shanghai","language":"zh","color_schema":"dark"}`
- 预期：`code:0`；GET 返回 `timezone: "Asia/Shanghai"`、avatar/language/color_schema 更新。

### TC-KBPROF-G1-04 PATCH 拒绝身份字段（白名单）
- 目的：display_name/nickname/email/password/role/tenant_role 均被拒。
- 预期：`code:101`；DB 无变更。

### TC-KBPROF-G1-05 PATCH 校验边界
- 目的：非法时区 / 非法 avatar（非 data:image、超 256KiB）/ 非法语言 / 非法 color_schema / 空对象 / 未知字段 / 非字符串值 / 超限 body。
- 预期：均 `code:101`；DB 无变更。

### TC-KBPROF-G1-06 PATCH 清空字段（null/空串）
- 目的：允许清除 avatar/timezone/language/color_schema。
- 预期：`code:0`；GET 对应字段为 null。

### TC-KBPROF-G1-07 未解析用户：GET 降级、PATCH fail-closed
- 目的：解析失败时 GET 返回 `code:102`（BFF 降级）；PATCH 返回 `code:102` 且不写库。

### TC-KBPROF-G1-08 停用用户拒绝写入
- 目的：identity 用户 `enabled=false` 时 PATCH 返回 `code:403`。

### TC-KBPROF-G1-09 鉴权：未认证/缺服务令牌
- 目的：无身份头 → HTTP 401；配置 HeaderTrustToken 后缺/错服务令牌 → HTTP 401；本地 id 直查（断言/本地通道模拟）可用。

## G2 kb-app 存储与迁移（Go 单测：`internal/profile/store_test.go`）

### TC-KBPROF-G2-01 Get 无行返回 nil；Upsert 插入
### TC-KBPROF-G2-02 Upsert 同值更新（RowsAffected=0 路径不产生重复行）
### TC-KBPROF-G2-03 Upsert 仅更新给定字段（部分字段 patch 不清空其他列）
### TC-KBPROF-G2-04 迁移 SQL 文件可被 splitStatements 解析且含 `CREATE TABLE IF NOT EXISTS kb_user_preferences`

## G3 BFF GET `/auth/me` 合并源（vitest：`bff/src/routes/auth.test.ts`）

### TC-KBPROF-G3-01 `BFF_PROFILE_SOURCE=kbapp` 合并 kb-app profile
- 预期：gateway `/api/members/me` 后调用 `${KB_PLATFORM_URL}/api/v1/users/me`，带头 `X-Intellect-User/Tenant/Role` + `X-Intellect-Service-Token`；响应 `nickname/avatar/timezone` 来自 kb-app；`display_name` 保持网关值。

### TC-KBPROF-G3-02 默认（未设/`rag`）仍调用 rag（回滚路径）
### TC-KBPROF-G3-03 kb-app 不可达/超时/非 0 码 → 降级网关字段，`/auth/me` 仍 200
### TC-KBPROF-G3-04 合成昵称回退：kb-app 返回 `mem_*`/`display_name` 为空时用 gateway display_name
### TC-KBPROF-G3-05 kb-app profile 缺 avatar/timezone 时返回 null 不报错

## G4 BFF PATCH `/auth/me`（vitest）

### TC-KBPROF-G4-01 企业 + `BFF_PROFILE_WRITE=kbapp`：白名单字段转 kb-app 成功
- 预期：调用 kb-app `PATCH /api/v1/users/me`（identity 头+服务令牌）；body 仅白名单字段；返回 `code:0`。

### TC-KBPROF-G4-02 企业 + 默认/`rag`：写 rag `/api/v1/users/me`（回滚路径）
### TC-KBPROF-G4-03 企业：身份字段/密码字段 → HTTP 400，不调用上游
### TC-KBPROF-G4-04 企业：无会话 → 401；gateway 令牌失效 → 401；kb-app/rag 不可达 → 502
### TC-KBPROF-G4-05 社区：带 Authorization 透传 rag `/api/v1/users/me`（含 nickname/password 字段），响应透传
### TC-KBPROF-G4-06 空 body / 非法 JSON → 400

## G5 AgentUI 资料页与 hook（jest/RTL）

### TC-KBPROF-G5-01 企业模式用户名只读（无编辑按钮）+ 统一身份提示；时区/头像仍可保存
### TC-KBPROF-G5-02 企业模式密码区显示 SSO 提示且无编辑按钮
### TC-KBPROF-G5-03 时区弹窗中文标题「编辑时区」；用户名弹窗标题在社区模式为「编辑用户名」
### TC-KBPROF-G5-04 社区模式三处编辑齐全，用户名/密码弹窗可打开
### TC-KBPROF-G5-05 `useUpdateProfile` 保存调用 BFF `/auth/me` PATCH：用户名/时区/头像；失败回滚
### TC-KBPROF-G5-06 展示框尺寸类回归（flex-1/min-w-0/min-h-[34px]）与时区显示名

## G6 本地 kb-platform 冒烟（curl，e2e 隔离）

### TC-KBPROF-G6-01 重启本地 kb-platform 后 `GET /api/v1/users/me`（带本地测试身份/服务令牌）返回 code 0 或可解释 102（无映射时）
### TC-KBPROF-G6-02 `PATCH /api/v1/users/me` 白名单成功落库并 GET 回读（测试环境测试用户）
### TC-KBPROF-G6-03 PATCH 身份字段 → code 101，DB 无变化；测试结束清理 `e2e_kbapp_profile_*` 测试行
