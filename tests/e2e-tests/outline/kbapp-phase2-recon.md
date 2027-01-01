# kbapp-phase2 调研笔记（步骤 1，2027-01-01）

- 主题：Phase 2 身份/租户管理替换（U6–U13），方案 `docs/kb-app-management-consolidation-plan-2027-01-01.md` §3.3 / §4 / §7.6.5。
- 运行库：三仓工作区（kb-app 隔离 worktree `/tmp/kbapp-profile-wt`；rag-go `/Users/simon/workspace/intellect-rag`；agentui `/Users/simon/workspace/agentui`）。生产拓扑（供后续部署核对）：kb-platform :9381 + rag-go :9382 + mem :9383 同一 combined pod；kb-app 平台库与 rag 共享 `intellect_rag`（同库）；team 只读库 `KB_IDENTITY_TEAM_DB_DSN`；uid 同步面 `KB_IDENTITY_UID_BASE_URL=.../uid-api`。

## 1. 现状定位（文件/行）

| 域 | 位置 | 结论 |
|---|---|---|
| 身份同步（kb-app） | `internal/identity/sync.go` `syncUsers`/`disableDeletedMember`/`disableMissingUsers`；`store_sync.go`；`uid_source.go` | 删除/停用只写 `enabled_upstream=0`+`auth_version`+墓碑，无 post-commit 钩子、无级联 |
| 身份残留 | `store_sync.go:explicitTenantRoles`、`store.go:MembershipsByUser` | 未过滤 `enabled_upstream` → 停用用户可被重新授予租户成员/仍出现在 joined 租户 |
| 级联删除（rag-go） | `internal/adminusers/{delete_user,cascade,cascade_related,store}.go`；`internal/httpapi/admin_users.go:287` | 完整级联仅 admin 会话 `DELETE /api/v1/admin/users/{email}`；`PrecheckUser` 拒活跃/超管；机器端点仅 `POST /internal/v1/users/ensure-shell`（`isServiceCredential` 门控） |
| uid 同步面 | `intellect-uid/internal/api/server_sync.go:94`（cursor/snapshot/since_seq 分页，仅变更日志）；kb-app `uid_source.go:161-249` | 无全量当前 ID 端点 → kb-app `UpstreamIDs` 返回 nil，`Full==Incremental` |
| 旧共享表读取 | `internal/tenantapi/store.go:91,124,202,221`；`internal/searchapp/dao.go:171,249` | JOIN/直读 legacy `"user"`；uid 本地 id 与其不相交 → 成员列表/owner 展示失真 |
| 写管理面 | `internal/server/server.go:250-345`（`/api/v1/admin`、`/api/v1/admin/users*`）、`internal/identity/handler.go`（`/admin/v1/*` 含 `/sync/*`） | 无冻结开关；`/admin/v1/sync/*` 为管理面触发 |
| agentui 旧入口 | `src/routes.tsx:176-179`（/setting/team）、`:349-362`（/admin/users|teams|projects/tenant-bindings） | 仍挂旧页面；门户有 `/uid/org?tab=persons`、`/dev/projects` |
| 记忆清理 | `internal/memory/{client,handler,routes}.go` | 有 `GET /api/v1/memories`（tenant/user 头）与 `DELETE /api/v1/admin/memories/batch-delete`；无按 owner 过滤 |
| 开关现状 | `internal/config/config.go`（`envTrimmed`/`parseBoolEnv`/`parseDurationEnv`）、`scripts/lint_baseline.txt`（os_getenv 基线 114/77） | 新增环境变量用 `envTrimmed` 避免抬高存量计数 |

## 2. 手册↔代码检视（步骤 2/3）要点

- 本批主体为后端内部能力（无用户可见主流程改变），手册口径以方案 §7.6.6「实现（代码/接口/开关）+ R6」为准；用户可见面仅 U11 旧路由跳转（提示页+自动跳+按钮，三语）。
- 错误路径覆盖：offboard 端点 503/401/400（无钥匙/令牌错/空体/超 50）；reconcile/sync 内部端点 501/401/500；写面冻结 403（含 keys 豁免）；U8 空投影回落（tenantapi legacy / searchapp null）；U11 无权限目标页由门户自带门控承接。
- 代码→手册无遗漏：新增开关 4 个（KB_OFFBOARD_*、KB_LEGACY_IDENTITY_ADMIN）全部注入 §7.6.6；新增端点 4 个（rag offboard；kb-app reconcile、sync full/incremental/status）全部登记；`KB_OFFBOARD_ENABLED` 默认 off、冻结位零值不冻结均写入。
