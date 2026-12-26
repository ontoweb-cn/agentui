# AI DevOps 插件 Path-2 认证桥调研（步骤 1）

- **日期**：2026-12-25
- **仓库/分支**：`intellect-agentui` / `feature/aidevops-plugin-path2-auth`
- **模块**：`aidevops-plugin-path2`
- **目标**：为插件代理 `/api/bff/plugins/ai-devops/proxy/*` 与 `/api/bff/aidevops/*` 接入按登录用户的 uid 断言，生产不依赖共享服务账号。

## 现状与缺口

1. 插件代理 `bff/src/routes/plugins.ts` 的 `/plugins/:id/proxy/*` 仅透传 `authorization/cookie` 请求头，不按用户换取 token；路由未套 `authMiddleware`，但可直接读取 `bff_idp_session` cookie。
2. `/api/bff/aidevops/*` 路由 `bff/src/routes/aidevops.ts:174-181` 的 `authHeader()` 只支持 M2M `client_credentials` 或联调用户名口令，没有 `AIDEVOPS_AUTH_MODE` 用户断言分支。
3. BFF 已具备 `resolveUidAssertion(sessionKey, aud)`（`services/uid-assertion-exchange.ts`）、`invalidateUidAssertions`、`IDP_SESSION_COOKIE='bff_idp_session'`，并在 `proxy.ts` 用于 RAG 代理；设计文档 `docs/aidevops-user-token-passthrough-design.md` 已给出目标方案。
4. aidevops 后端 `myapp/kernel/security/bearer_auth.py:250-370` 已支持 EdDSA uid 断言（`AIDEVOPS_UID_JWKS_URL` 开启；issuer 默认 `https://ai.wust.edu.cn/uid-assertion`；aud 默认 `AIDEVOPS_UID_ASSERT_AUD=aidevops`；`sub` 映射 `ab_user.uid_subject`，走 FAB RBAC）。部署清单 `install/kubernetes/cube/overlays/config/config.py` 与 `kustomization.yml` 已配置该通道。
5. 文档历史口径 `aud=ia-ai-devops` 与本仓代码/部署实际默认 `aud=aidevops` 不一致；以代码与部署为准，默认 `aidevops`，并允许 `BFF_UID_ASSERTION_AUD_AIDEVOPS` 显式覆盖。

## 方案选择

- 采用设计文档方案 C：BFF 按 `bff_idp_session` 会话换取 `aud=aidevops` 短时 uid 断言并注入 `Authorization: Bearer <assertion>`。
- `AIDEVOPS_AUTH_MODE`：`service`（缺省，兼容旧行为）/ `auto`（优先断言，失败回落旧通道并告警）/ `user`（严格 fail-closed 401）。
- 插件代理仅对 `id === 'ai-devops'` 生效；其他插件保持原样。注入断言时剥离浏览器 `cookie/authorization`，防止凭据透传/伪造头。
- 上游 401：失效断言缓存；`/aidevops/*` 重试一次新断言；插件代理对可重放的 GET/HEAD 重试一次，带 body 请求返回 401 让客户端用新断言重试。
- 生产配置：`BFF_IDP_PASSTHROUGH_ENABLED=true`、`UID_SIGNER_EXCHANGE_URL/SECRET`、`AIDEVOPS_AUTH_MODE`；不在本轮改生产/不部署。

## 运行库与复跑

- 单测/路由：`cd /Users/simon/project/agentui/bff && npx vitest run src/routes/aidevops-path2.test.ts`。
- 全量回归：`npm test`（104 文件 / 1769 测试通过）；`npm run type-check && npm run build`。
- 生产 SSO 宿主验收受测试账号/变更窗口限制，记 R6-P2-01；本地 BFF 服务健康 `127.0.0.1:9390/health` 正常。
