# 代码评审：kbapp-profile（质量与安全，2027-01-01）

- 评审对象：intellect-kb-app（`internal/profile/*`、`internal/dao/db.go` + 迁移 SQL、`internal/server/server.go`、`internal/identity/resolve.go`）+ agentui（`bff/src/routes/auth.ts`、前端资料页/hook/i18n/测试）——即 Phase 1 九步交付全部改动（两仓工作区未提交）。
- 评审视角：安全（鉴权/越权/注入/存储 XSS/DoS/信息泄露/审计）、质量（可维护性/边界/错误处理/一致性/测试覆盖）。
- 结论：**通过（P0=0；P1 发现 2 项已修复并回归；P2 中 9 项已全部落地修复（含第二轮整改），其余 3 项为平台级/现状注记登记项）**。
- 整改轮次：第一轮（P1×2 + P2×4 修复）；第二轮（按评审建议再修 P2×5：SEC-KBP-06/08、QA-KBP-05/06/07）——见 §4。

## 1. 安全评审

### 1.1 已修复（本轮）

| 编号 | 级别 | 发现 | 修复 | 回归 |
|---|---|---|---|---|
| SEC-KBP-01 | **P1** | BFF `PATCH /auth/me` 直接 `c.req.json()` 解析请求体，无大小上限；已登录成员发送超大 JSON 可耗尽 BFF 内存（DoS），且拒绝字段回显未限长/限数量（响应放大） | 新增 `readProfileBody`：Content-Length 预检 + 流式累计上限 512KiB（chunked 亦受限），超限 413；字段数上限 8、字段名回显截断 64 字符 | `auth.test.ts` 新增 413/字段过多/超长字段名用例 PASS；BFF 115 文件 1887 测试全绿 |
| SEC-KBP-02 | **P1** | kb-app `validateAvatar` 接受任意 `data:image/*`（含 `image/svg+xml`）与 `http://` 外链；SVG 可携脚本（依赖渲染器 `<img>` 不执行，属纵深防御缺口），http 外链在 https 站点属混合内容/可作追踪像素 | MIME 白名单仅 png/jpeg/jpg/webp/gif（大小写不敏感），拒绝 svg+xml；URL 仅允许 `https://`；错误文案明确白名单 | `handler_test.go` 新增 svg/http/合法 png 用例 PASS |
| SEC-KBP-03 | P2 | kb-app `patchMe` 对未知字段名直接拼进错误消息（body 可达 512KiB → 回显 500KiB key 的响应放大） | 字段数上限 16、字段名回显截断 64 字符 | `handler_test.go` 新增超长字段名用例（消息 <200 字符）PASS |
| SEC-KBP-04 | P2 | `resolveUser` 对 `Identity.GetUser`/`Resolver.Resolve` 的非 NotFound 错误静默吞掉（DB 故障被伪装成 102「User not found」） | 非 `ErrNotFound` 错误落 `log.Printf` 便于诊断（语义仍降级 102/GET、fail-closed/PATCH） | 既有 profile 测试全绿 |

### 1.2 已验证的安全属性（无需改动）

| 项 | 结论 | 依据 |
|---|---|---|
| 越权写他人偏好 | 无路径：目标用户只来自 `userauth.RequireUser` 解析出的调用者身份（断言通道=本地 id；header 通道=网关/服务令牌注入），body 无 user_id 字段且白名单拒绝身份字段 | `profile/handler.go` `resolveUser`/`patchMe`；handler 单测拒绝 8 种身份/密码字段 |
| 伪造身份头 | header 通道需 `X-Intellect-Service-Token` 与 `HeaderTrustToken` 常量时间比对；断言通道优先且不可降级 | `userauth.RequireUser`（已有）；`TestProfileRequiresAuthAndServiceToken` |
| 停用/未映射用户 | PATCH：未映射 102 fail-closed、停用 403；GET：未映射 102 由 BFF 降级网关身份，不泄露他人 | `TestPatchProfileUnknownOrDisabledUserFailClosed`、`TestGetProfileUnknownUserReturns102` |
| SQL 注入 | Store 全部参数化占位符（`Dialect.Bind`），动态列名来自固定白名单 `add()` 调用，无外部输入拼 SQL | `profile/store.go` |
| 存储 XSS | avatar 仅栅格 data URL/https，前端 `<img src>` 渲染（AvatarImage）；字段均文本渲染；错误消息 JSON 文本由前端 React 转义 | `validateAvatar`、前端 `AvatarUpload`/`IntellectAvatar` |
| 请求体 DoS（kb-app） | `io.LimitReader(maxProfileBody+1)` 512KiB 上限；JSON 解析后字段数/长度校验 | `profile/handler.go` |
| 会话校验（BFF PATCH） | 校验 `imt_token` 撤销标记 + 调 gateway `/api/members/me` 实校（401 时清缓存并返回 401），从 gateway 结果取 member_id/role 注入下游，不信任客户端身份 | `auth.ts` PATCH 分支 |
| 服务令牌隔离 | BFF→kb-app（`/kb/admin` 腿）与 BFF→rag 均带 `X-Intellect-Service-Token=BFF_RAG_SERVICE_TOKEN`（与门面 `_legacy_auth`/kb-platform `KB_PLATFORM_HEADER_TRUST_TOKEN` per-caller key 对齐）；客户端不能自带上行头（BFF 不透传客户端身份头，自建 headers） | `enterpriseIdentityHeaders`、`auth.ts` |
| 开关回滚 | `BFF_PROFILE_SOURCE/WRITE` 默认 `rag`；kbapp 失败自动降级网关身份字段，不阻断登录态探测 | 默认 rag/降级单测 |

### 1.3 已登记、不阻塞（P2 / 现状注记）

| 编号 | 发现 | 评估与建议 |
|---|---|---|
| SEC-KBP-05 | `PATCH /auth/me` 无独立 CSRF token，依赖 `imt_token` Cookie `SameSite=Lax`（跨站 PATCH 不带 Cookie） | 与 BFF 既有状态变更端点（logout/proxy PATCH 等）同姿态，非本次引入；如需强 CSRF 应平台级统一（双提交 token） |
| SEC-KBP-06 | ~~profile 更新审计只写 `log.Printf`~~ | **已修复（第二轮）**：`adminaudit.Writer.WriteProfileUpdate` 新增，`server.go` 把 profile `AuditUpdate` 接到 `auditWriter`；PATCH 成功写一条 JSONL（actor=本地 id、request_id、method=PATCH、path=/api/v1/users/me、status=200、code=0），同时保留字段变更日志行（不含值）。证据：`TestWriteProfileUpdate` + `TestPatchProfileRecordsOpsAuditTrail` + 本地冒烟 JSONL 行 |
| SEC-KBP-07 | header 通道在 `HeaderTrustToken` 为空且非断言模式时信任裸身份头（本地/team 模式） | 既有 userauth 部署姿态（依赖回环/NetworkPolicy）；生产已配 `KB_PLATFORM_HEADER_TRUST_TOKEN`，不因本次改变 |
| SEC-KBP-08 | ~~BFF PATCH kb-app 上游 401 映射为 401~~ | **已修复（第二轮）**：`BFF_PROFILE_WRITE=kbapp` 时上游 401 记错误日志并返回 502「Profile service unavailable」（不再触发前端会话复验）；rag 回退路径保持原透传。证据：`kbapp-profile: 企业 PATCH kb-app 上游 401 → 502 而非 401`（auth.test 88 例） |
| SEC-KBP-09 | `nickname_override` 列可读入响应（`profilePayload` 优先取非空值），但 API 不提供写入口 | 表仅 kb-app 写者，当前无写入路径；保留供 D3 决策后启用，无越权面 |
| SEC-KBP-10 | avatar `https://` 外链可指向任意外部主机（客户端渲染追踪像素面） | 仅本人可见（`/users/me`、`/auth/me` 均自读）；若未来后台聚合展示需代理/白名单 |

## 2. 质量评审

### 2.1 已修复/改进（本轮）

| 编号 | 级别 | 发现 | 处置 |
|---|---|---|---|
| QA-KBP-01 | P2 | BFF `fetchEnterpriseRagProfile` 与 `fetchEnterpriseKbAppProfile` 基本重复（超时/解析/降级逻辑两份） | 抽 `fetchEnterpriseProfile(url, headers, logLabel)` 复用，两个来源仅剩 URL/标签差异 |
| QA-KBP-02 | P2 | BFF PATCH 中 `meResp.json()` 未捕获解析异常（上游返回非 JSON 时抛 500） | 捕获并返回 502 `intellect-team /me invalid response`，日志留痕 |
| QA-KBP-03 | P2 | kb-app `profile/handler.go` 常量/校验分散，字段数/字段名无边界 | 增加 `maxProfileFields=16`、`maxFieldNameLen=64` 并统一常量块；错误消息有界 |
| QA-KBP-04 | P2 | BFF 测试缺 `BFF_PROFILE_WRITE` 跟随 `BFF_PROFILE_SOURCE` 用例与边界用例 | 新增 2 例（跟随开关、413/400 边界）——auth.test 87 例全绿 |
| QA-KBP-05 | P2 | 缺 `ResolveSubject`（断言 sub→本地用户）路径单测 | **已修复（第二轮）**：fakeResolver 实现 ResolveSubject，新增 `TestGetProfileResolveSubjectPath` |
| QA-KBP-06 | P2 | `useUpdateProfile` 参数宽泛 `Record<string, unknown>` | **已修复（第二轮）**：新增 `ProfileUpdatePayload` 类型（`Partial<Pick<IUserInfo,'avatar'|'timezone'|'language'|'color_schema'|'nickname'|'password'>> & { new_password?: string }`），hook 与 `use-profile.ts` 的 `persist` 均收窄 |
| QA-KBP-07 | P2 | 语言菜单保存仍走 rag，偏好写入口不统一 | **已修复（第二轮）**：`useChangeLanguage` 改调 `useUpdateProfile`（BFF `PATCH /auth/me`，企业按开关路由、社区透传 rag），新增 `use-change-language.test.tsx` 2 例；登录时一次性语言同步仍留 rag 兼容路径（不进用户交互主链） |

### 2.2 设计核对（通过）

- 分层：kb-app 内 `internal/profile` 仅依赖 `dao`/`identity`/`userauth`（窄接口 `IdentityLookup`/`ExternalResolver`/`SubjectResolver`），不引入 admin 包；`server.go` 复用既有 `identityStore`/`resolver`/`memUserAuth`，无循环依赖。
- 归属：`kb_user_preferences` 仅存偏好，身份字段只读 uid 投影；`password_editable = (source == "local")`；kb-app 不写密码/身份。
- 迁移：`CREATE TABLE IF NOT EXISTS` 幂等；MySQL/PG 双 SQL 同列集；走 `withMigrationLock` + `splitStatements` 与既有迁移一致；失败仅日志不阻断启动（profile 路由 501/500）。
- 兼容：kb-app 响应字段形状与前端 `IUserInfo` 一致（`nickname/avatar/timezone/language/color_schema/email`），`/auth/me` 旧字段保留；社区模式 rag 回退路径原样透传。
- 回滚：`BFF_PROFILE_SOURCE/WRITE` 双开关默认 `rag`；kb-app 新路由未接门面前不影响现网。
- 测试：kb-app 相关 Test 共 17 个（profile handler 11 + profile store 4 + dao 迁移 2，含安全白名单用例）、BFF auth 87 例、前端 profile 14 例；全量回归 rc=0。

### 2.3 已登记建议（P2，不阻塞）

| 编号 | 建议 |
|---|---|
| QA-KBP-05 | `resolveUser` 在 `GetUser` 命中后不再走 resolver；若断言通道返回 localID 属正常；若未来 header 通道传入的是 `principal_uuid` 会走 `ResolveSubject`（已实现）。建议补一条 `ResolveSubject` 路径单测（当前仅覆盖 Resolve/直查/去前缀）。 |
| QA-KBP-06 | `useUpdateProfile` 参数类型为 `Record<string, unknown>`，可收窄为 `Partial<Pick<IUserInfo,'avatar'|'timezone'|'language'|'color_schema'|'nickname'|'password'|'new_password'>>` 提升类型安全（无运行时影响）。 |
| QA-KBP-07 | 顶部语言菜单保存仍走 `useSaveSetting`→rag；建议下一小批切到 BFF `/auth/me`（`language` 已在白名单），统一偏好写入口（R6-KBPROF-04）。 |
| QA-KBP-08 | `profilePayload` 对 `updated_at` 输出 RFC3339；与 rag 旧响应（无该字段）形状差异仅新增字段，前端未消费，兼容。 |
| QA-KBP-09 | 生产 `KB_PLATFORM_URL` 门面 `/kb/admin` 腿的 `_legacy_auth` 与 kb-platform `HeaderTrustToken` 要求同一 per-caller key（F-KBFD-02 已统一为 kb-platform key）；上线时若 BFF 的 `BFF_RAG_SERVICE_TOKEN` 与之不一致，GET 会降级、PATCH 返回 401——部署检查清单需核对三处同值。 |

## 3. 测试与门禁（评审后复跑）

| 门禁 | 结果 |
|---|---|
| kb-app `CGO_ENABLED=0 go test ./...` | rc=0（profile/dao/adminaudit 相关 20 个 Test 全过） |
| kb-app `go vet`（profile/dao/server/identity）+ `gofmt -l` | 零输出 |
| agentui BFF `npm test` | 115 文件 / 1888 测试全绿（auth.test 88） |
| agentui BFF `tsc --noEmit` | 通过 |
| agentui 前端 jest 全量 + `npm run type-check` | 172 套件 / 1473 测试全绿；type-check 通过 |
| 本地 kb-platform 冒烟（上一轮） | 已过（本次为纯校验加固，路由/响应形状不变） |

## 4. 第二轮整改（按评审建议落地，2027-01-01）

| 建议 | 改动 | 证据 |
|---|---|---|
| SEC-KBP-06 审计落盘 | `internal/adminaudit/audit.go` 新增 `WriteProfileUpdate`；`internal/profile.Options.AuditUpdate` 回调；`internal/server/server.go` 接线 `auditWriter` | `go test ./internal/adminaudit`（`TestWriteProfileUpdate`）+ `go test ./internal/profile`（`TestPatchProfileRecordsOpsAuditTrail`）；本地 kb-platform 冒烟输出 JSONL：`{"request_id":"e2e-kbprof-audit-01","actor":"2a6794...","method":"PATCH","path":"/api/v1/users/me","status":200,"code":0}`（测试偏好行已清理） |
| SEC-KBP-08 401→502 | `bff/src/routes/auth.ts` PATCH：`source === 'kbapp' && upResp.status === 401` → 打日志 + 502 | `auth.test.ts` 88 例全绿（新增 `kbapp-profile: 企业 PATCH kb-app 上游 401 → 502 而非 401`） |
| QA-KBP-05 ResolveSubject 测试 | `handler_test.go` fakeResolver 增 `ResolveSubject`，新增 `TestGetProfileResolveSubjectPath` | profile 包 17 Test 全绿 |
| QA-KBP-06 类型收窄 | `use-user-setting-request.tsx` 新增 `ProfileUpdatePayload`，`useUpdateProfile`/`use-profile.ts` 使用；`src/hooks/logic-hooks.ts` 改用 `useUpdateProfile` | `npm run type-check` 通过 |
| QA-KBP-07 语言菜单统一 | `useChangeLanguage` 走 BFF `PATCH /auth/me`（失败静默，toast 由请求层处理） | 新增 `src/hooks/__tests__/use-change-language.test.tsx` 2 例；前端全量 jest 172 套件/1473 测试全绿 |

复跑门禁（第二轮后）：kb-app `CGO_ENABLED=0 go test ./...` rc=0；`go vet`/`gofmt` 清洁；BFF `npm test` 115 文件/1888 测试全绿、`tsc` 0；前端 `jest --runInBand` 172 套件/1473 测试全绿、`npm run type-check`/eslint/`npm run build`（1m1s）全过。

剩余登记项（不阻塞）：SEC-KBP-05（CSRF 平台级统一）、SEC-KBP-07（header 通道裸头仅本机/非断言姿态，生产已配服务令牌）、SEC-KBP-09（`nickname_override` 只读列无写入口）、SEC-KBP-10（头像 https 外链仅本人可见）、QA-KBP-08（`updated_at` 新增字段前端未消费）、QA-KBP-09（上线核对三处服务令牌同值）。

---
