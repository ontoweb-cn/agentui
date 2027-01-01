# 测试大纲与手册↔代码检视（kbapp-profile，2027-01-01）

> 九步交付步骤 3（双向检视差异清单）+ 步骤 4（用例矩阵）。
> 手册：`docs/kbapp-profile-manual.md`；用例：`cases/kbapp-profile/TC-KBPROF.md`；夹具：`fixtures/kbapp-profile/`。

## 1. 手册↔代码双向检视（步骤 3）

| # | 手册口径 | 代码现状（检视基线） | 差异/动作 |
|---|---|---|---|
| D-1 | 企业版用户名无编辑按钮，显示统一身份管理提示 | `src/pages/user-setting/profile/index.tsx` 现有企业模式仍渲染用户名编辑按钮（弹窗可改 rag 昵称） | **需改**：企业模式隐藏编辑按钮 + 提示文案（i18n） |
| D-2 | 偏好保存成功后刷新/重登保持 | 前端保存走 `useSaveSetting` → `/proxy/v1/users/me` → rag `user` 表；企业 `/auth/me` 合并源硬编码 rag | **需改**：kb-app 新增 profile 域 + BFF 开关 + 前端保存改走 BFF `PATCH /auth/me` |
| D-3 | 企业版尝试改身份字段被拒绝 | rag-go `PATCH /users/me` 对 `nickname` 仍接受（社区语义）；BFF 无写路由 | **需改**：kb-app PATCH 白名单拒绝身份字段；BFF 企业 PATCH 校验白名单；社区模式保留 rag 语义 |
| D-4 | 头像/时区可保存并回滚 | 前端 `use-profile.ts` 保存成功才更新状态、头像失败回滚（上一轮已改） | 保持；新增端点后保持同语义（单测覆盖） |
| D-5 | kb-app 不可用时 `/auth/me` 降级网关身份 | BFF `fetchEnterpriseRagProfile` 失败返回 null → 降级（上一轮已改）；kbapp 来源需同口径 + 超时 | **需改**：新增 `fetchEnterpriseKbAppProfile` 3s 超时/降级 |
| D-6 | 企业版无密码编辑入口 + SSO 提示 | `index.tsx` 已按 `isEnterprise` 显示 `passwordSsoManaged`/`passwordEnterpriseManaged` | 一致，保持 |
| D-7 | 时区以 IANA id 存储 | 前端 `normalizeTimezoneId` + `TimezoneList`（上一轮已改）；服务端无校验 | **需改**：kb-app PATCH 时区归一化 + `time.LoadLocation` 校验 |
| D-8 | 未登录跳登录；直接调接口未认证拒绝 | userauth `RequireUser` 已有（HTTP 401） | 挂载 `userauth.RequireUser` 到 kb-app profile 路由 |
| D-9 | 未知/停用用户不可写偏好；GET 未知降级 | 无对应端点 | **需改**：kb-app GET 返回 code 102，PATCH 102/403 fail-closed |
| D-10 | 回滚开关 `BFF_PROFILE_SOURCE/WRITE=rag` | 无开关 | **需改**：BFF 环境变量开关（默认 `rag`） |
| D-11 | 偏好独立存储 `kb_user_preferences` | 无表/无迁移 | **需改**：dao 迁移 + `internal/profile` Store |
| D-12 | 社区版改名/改密保持 | 现有 `use-profile` 保存经 rag；改为 BFF `PATCH /auth/me` 后需社区分支透传 rag `/api/v1/users/me` | **需改**：BFF 社区 PATCH 透传 rag；单测覆盖 |

**结论**：手册目标口径与现状差异 10 项（D-1/2/3/5/7/9/10/11/12 需改；D-4/6/8 保持），全部纳入本次修复范围（spec F-KBP-01~05）。

## 2. 用例矩阵（步骤 4，五轴覆盖）

| 组 | 主题 | 正常 | 边界 | 错误/降级 | 跨模块/联动 |
|---|---|---|---|---|---|
| G1 | kb-app profile GET/PATCH（Go 单测） | 解析 header `mem_*`→resolver→local；读写偏好；清除字段 | 空 body/未知字段/超长 avatar/非法时区/非法语言/同值更新 | 未认证 401；未解析 102；停用用户 403；缺服务令牌 401 | 审计日志、`password_editable` 按 source |
| G2 | kb-app 迁移/存储（Go 单测） | 表 DDL 幂等；Get 无行 nil；Upsert 插入/更新/清空 | 空 patch 拒绝（handler）；重复 Upsert | SQL 错误返回 500 信封 | sqlite/PG 方言占位符 |
| G3 | BFF `/auth/me` 读合并（vitest） | `BFF_PROFILE_SOURCE=kbapp` 合并 kb-app profile；默认 rag 保持 | 字段缺失/为空；合成昵称回退 display_name | kb-app 失败/超时降级网关字段；gateway 401 | 开关切换/回滚（无重启环境变量读取） |
| G4 | BFF `PATCH /auth/me`（vitest） | 企业 kbapp 写成功（白名单）；企业 rag 回退写 rag；社区透传 rag | 空 body；仅一个字段；null 清空 | 身份字段/密码 400；未登录 401；上游非 0/非 200 传递；上游不可达 502 | 会话校验（gateway `/api/members/me`）、服务令牌头 |
| G5 | AgentUI 资料页（jest/RTL） | 企业模式：用户名只读+提示、时区/头像可存、无密码编辑；社区模式：三处可编辑、标题中文 | 用户名/时区展示高度一致；时区显示 name | 保存失败不更新状态、头像失败回滚；校验失败提示 | i18n 中文标题/提示；`useUpdateProfile` 调用 BFF `/auth/me` |
| G6 | 本地冒烟（真实 kb-platform 路由，curl 只读/隔离测试账号） | GET/PATCH 200 code 0；偏好落库 | 非法字段 101 | 缺身份 401 | 重启 kb-platform 后读取保持一致 |

## 3. 用例清单（详见 `cases/kbapp-profile/TC-KBPROF.md`）

- TC-KBPROF-G1-01 ~ G1-09：kb-app profile handler 正常/边界/错误/鉴权/降级。
- TC-KBPROF-G2-01 ~ G2-04：store 与迁移。
- TC-KBPROF-G3-01 ~ G3-05：BFF GET 合并/降级/开关。
- TC-KBPROF-G4-01 ~ G4-06：BFF PATCH 企业/社区/校验/错误。
- TC-KBPROF-G5-01 ~ G5-06：前端资料页与 hook。
- TC-KBPROF-G6-01 ~ G6-03：本地 kb-platform 冒烟（R6 受限时记录）。

## 4. 隔离与夹具约定

- 单测数据：sqlite 内存库/临时目录，用例自建自清理（R3）。
- 本地冒烟：仅使用 `e2e_kbapp_profile_*` 测试身份/测试用户，结束后清理 `kb_user_preferences` 测试行；不写共享/演示数据（R3/R5）。
- 浏览器 UI 自动化：受本地 SSO IdP 登录限制（R6 既有环境事实），本轮 UI 证据以 RTL/jest 渲染断言 + 本地构建/tc 为准，产线浏览器实测列入 R6 注记。
