# spec：uid-assertion-phase2（BFF 断言链启用批）2026-12-21

> 九步交付。依据=uid-identity-gap-remediation-plan-2026-12-21.md §4（Phase 2）。
> 仓=agentui（bff）；批准门=用户指令即批（「细化 Phase 2 方案并实施」）。
> 前置实证（轨 A）：bind-member 已回填 5 绑定、simon 已落 kb 投影（水位 75→99）、
> Phase 0 证实 Casdoor name==cas==uid unified（在位探测的 200/403 语义在产线成立）。

## 0. 范围与取舍

| 项 | 内容 | 取舍 |
|---|---|---|
| §4.1 wust-sso 接 idp token store（方案 B） | SSO 回调成功且无 IdP 会话时 302 串接 BFF 自有 `/auth/idp/login`，return_to 随链传递；idp/callback 成功落地后回 return_to，失败链降级回 returnTo（不阻塞登录） | 纯 agentui 改动，team 零改动；`bff_idp_session` 在场即幂等；kill-switch `BFF_SSO_IDP_CHAIN=false` |
| §4.2 断言注入扩面+在位探测 | `BFF_ASSERTION_INJECT_RAG=true` 门控；backend-context 期解析 `(sessionKey, memberId)` → aud=kb-app 换取断言 + 自签探测 `/api/me/summary`（200=在位，403/失败=不注入）；结论缓存 5min；adapter 两处五头块与 `ctx.uidAssertion` 并列下发 | probe 不可用（UID_AUTH_MODE≠gateway 等）=不注入+WARN（fail-safe）；覆盖面=adapter+proxy 两链路，静态头通道（RAG_IDENTITY_HEADERS）不在本批（R6 登记） |
| §4.3 部署清单 | agentui-config.yaml 增灰度键（默认 false）；Secrets（UID_SIGNER_EXCHANGE_SECRET/BFF_IDP_TOKEN_STORE_KEY/BFF_IDP_CLIENT_SECRET）=集群人工资源 | 发版窗动作 R6 登记 |
| §4.4 灰度验收 | 真实登录流量断言一条实测 | 发版窗 R6 登记 |

## 1. 用例（TC-UAP，jest 单测）

| 编号 | 断言 |
|---|---|
| TC-UAP-1-1 | env 关 → null，零 probe/exchange 调用 |
| TC-UAP-1-2 | probe 200 → 返回断言且缓存生效（第二次不再 probe） |
| TC-UAP-1-3 | probe 403 → null + 负缓存（同会话第二次直接 null） |
| TC-UAP-1-4 | probe 网络失败 → null 不缓存成功态 |
| TC-UAP-1-5 | exchange 断言 null（无 idp 会话）→ 不 probe 返回 null |
| TC-UAP-1-6 | probe 不可用（config not ok）→ 不注入 + 不炸 |
| TC-UAP-2-1 | shouldChainIdpAfterSso 真值表（无会话+可用+未禁用→chain；已有会话→不 chain；禁用→不 chain） |
| TC-UAP-2-2 | sanitizeReturnTo：站内相对路径过；`//`、scheme、越权绝对 URL 拒；空→null |
| TC-UAP-2-3 | buildIdpChainRedirectUrl 编码 return_to |

## 2. 报告归档

reports/REPORT-uid-assertion-phase2-2026-12-21.md；与轨 A 合并记忆更新。
