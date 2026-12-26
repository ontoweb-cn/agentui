# 手册 ↔ 代码双向检视（步骤 3）

- **日期**：2026-12-25
- **手册**：`docs/aidevops-plugin-path2-manual.md`

| 手册口径 | 代码依据 | 结论 |
|---|---|---|
| 按登录用户换取 uid 断言 | `bff/src/services/aidevops-user-auth.ts`（`resolveAidevopsUserAuth` + `resolveUidAssertion`） | 已实现 |
| 插件代理剥离浏览器 cookie/authorization | `bff/src/routes/plugins.ts` `id === 'ai-devops'` 分支删除请求头并注入断言 | 已实现 |
| user 模式 401 fail-closed | `plugins.ts` `aiDevopsAuthRequired()`；`aidevops.ts` `AIDEVOPS_AUTH_REQUIRED` | 已实现 |
| auto 回落并告警（仅同时无用户 cookie、无 Authorization） | `aidevops-user-auth.ts` 输出 `[aidevops] user-assertion fallback`；Authorization-only 缺断言 401 | 已实现 |
| 其他插件/旧模式不变 | `plugins.ts` 仅对 `ai-devops` 生效；`aidevops.ts` 缺省 `service` 走 `legacyAuthHeader` | 单测覆盖 |
| 401 失效与重试 | `aidevops.ts` 失效后重试一次；`plugins.ts` GET/HEAD 重试一次 | 单测覆盖 |
| 生产灰度/回滚/账号绑定 | 配置项已写入 `.env.example`、`deploy/k8s/agentui-config.yaml` 注释与设计文档；生产未发布 | R6-P2-01 |
