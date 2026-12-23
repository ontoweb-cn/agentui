# TC-UP-5 管理菜单三分组（D5 后续）

> 截图目录：`results/uid-portal-redesign/待补录/`（本地上游停机，浏览器用例待环境恢复后补录；路由行为与 TAB 状态机已由单测承载：`__tests__/portal-route-redirects.test.tsx`、`__tests__/group-page.test.tsx`、`__tests__/nav-groups.test.ts`）
> 前置：/uid 已登录；用例 5-1/5-2 需管理员（校级范围 + 全量权限点），5-3 需仅 dict:read 的角色账号
> 隔离：只读

| # | 目的 | 操作（UI） | 预期结果 | 截图 |
|---|---|---|---|---|
| 5-1 | 菜单三分组结构 | 打开 /uid 观察左侧菜单 | 顺序：工作台 → 我的工作台 → 系统设置 → 机构与人员 → 运行维护；导入导出已并入运行维护 TAB（2026-12-22），旧 11 项不再单列 | tc5-01-menu.png |
| 5-2 | 组内 TAB 与深链 | 依次点开三分组；深链直达 `/uid/settings?tab=smtp`、`/uid/org?tab=persons`、`/uid/ops?tab=auditLogs`、`/uid/ops?tab=imports` 后刷新 | TAB 条按组显示（3/4/4 项）；深链/刷新保持当前 TAB；切 TAB 地址栏同步 `?tab=`；每组首 TAB 无参数（系统设置=应用管理、机构与人员=角色与授权、运行维护=同步任务） | tc5-02-tabs.png |
| 5-3 | 权限回落与分组可见性 | 用仅 dict:read（无 orgScope）账号打开 `/uid/settings`、`/uid/settings?tab=apps`、`/uid/org`；用「专业教师」（sync:write/reconcile:read/audit:read 部门范围）账号打开 `/uid/ops` | 仅 dict:read 账号：菜单只见 系统设置 组，组内仅数据字典 TAB，`?tab=apps` 回落数据字典，其余两组不出现；专业教师账号：运行维护组内 同步/对账/审计 TAB 隐藏（后端 handler 强制 Scope.All，orgScope 门控），有 system:import 时仅见导入导出 TAB | tc5-03-fallback.png |
| 5-4 | 旧路径 302 | 依次访问 11 条旧地址（`/uid/apps|dicts|smtp-settings|roles|units|persons|classes|jobs|reconcile|audit-logs|imports`） | 各自落到分组页对应 TAB（`imports → /uid/ops?tab=imports`）；旧查询参数不保留；`/uid/persons/new`、`/uid/persons/:id`、`/uid/roles/:code`、`/uid/apps/:code` 不受影响 | tc5-04-redirects.png |
| 5-5 | 详情页回列表 | 从 分组 TAB 进入任一详情（如人员详情），点「返回列表」 | 回到对应分组页的来源 TAB（如 机构与人员?tab=persons），不经重定向跳变 | tc5-05-back.png |
