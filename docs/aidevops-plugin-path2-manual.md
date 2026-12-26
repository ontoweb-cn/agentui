# AI DevOps 插件 Path-2 认证用户手册

- **日期**：2026-12-25
- **适用**：AgentUI 平台管理/运维、进入 AI DevOps 插件的业务用户。
- **入口**：AgentUI 应用中心 → AI DevOps 插件；后端 API 经 BFF `/api/bff/plugins/ai-devops/proxy/*` 或 `/api/bff/aidevops/*`。

## 1. 用户级身份（Path-2）

1. 已通过 AgentUI 登录且拥有有效 IdP 会话的用户，访问 AI DevOps 插件时由 BFF 按该用户换取短时 uid 断言；AI DevOps 按真实用户身份执行审计和 FAB RBAC。
2. 浏览器请求中的 `cookie`、`authorization` 不会被原样转发到 AI DevOps 上游；上游只收到 BFF 注入的断言 Bearer。
3. 运维可通过 `AIDEVOPS_AUTH_MODE` 控制：`service`（旧共享服务账号，灰度前默认）、`auto`（优先用户断言；仅同时无用户 cookie、无 Authorization 凭据的服务级调用可回落旧通道并记录告警，已登录用户含仅带 Authorization 的社区用户缺断言直接 401）、`user`（严格模式，无可用断言直接拒绝，不回落服务账号）。非法非空模式按 `user` fail-closed 并告警。

## 2. 登录、失效与权限错误

| 场景 | 用户可见结果 |
|---|---|
| 已登录用户、会话有效 | 正常进入插件并加载其有权访问的页面 |
| 未登录/会话过期/断言换取失败（user 模式） | 返回 401，插件提示登录状态失效，可重新登录；不展示业务数据 |
| 用户未在训练门户开通/绑定 uid 主体 | 上游返回 401；BFF 不静默切换共享服务账号，提示联系管理员开通 |
| 无项目权限 | 由 AI DevOps 返回 403/空列表，插件按自身错误页提示 |
| `auto` 已登录用户缺断言 | 401 fail-closed，不回落共享服务账号；仅同时无用户 cookie、无 Authorization 的服务级调用回落并记录 `[aidevops] user-assertion fallback` 告警 |
| `service` 缺省/非 ai-devops 插件 | 保持旧透传/服务账号行为，其他插件不受影响 |
| 浏览器伪造 `bff_idp_session` cookie | 会话键为随机不透明值，旧确定键被 token store 拒绝；伪造无法命中他人令牌 |

## 3. 运维配置与回滚

1. 开启前置：`BFF_IDP_PASSTHROUGH_ENABLED=true`、IdP 配置、`UID_SIGNER_EXCHANGE_URL/SECRET`；AI DevOps 侧 `AIDEVOPS_UID_JWKS_URL`、`AIDEVOPS_UID_ASSERT_AUD=aidevops`；uid-signer 白名单包含 `aidevops`。
2. `AIDEVOPS_AUTH_MODE` 灰度顺序：`service → auto → user`；`BFF_UID_ASSERTION_AUD_AIDEVOPS` 默认 `aidevops`。
3. 回滚：把 `AIDEVOPS_AUTH_MODE` 改回 `service` 并重启 BFF；断言缓存 30s 内自然失效。
4. 会话 cookie 加固（随机不透明键）生效后，旧的 `tenant:subject` 形式 IdP 会话失效；用户重新登录时 SSO 回调会识别并清除旧/失效 cookie 后重新串接 IdP，token store 也会自动清理旧格式与超时会话。生产变更窗口需提前公告。
5. 日志不记录 token/断言正文；401 只记录错误码/告警类别。
