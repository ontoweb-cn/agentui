# 调研+大纲：T6 续波（D-T6-05 修复→memories 切流→v0.42.3 收 D-T6-01→dsl 立项）（2026-12-14）

> 模块=`t6-followup-wave`。用户指令（预授权全波）：九步实施 D-T6-05 修复 → memories 切流 → 随下版 kb-suite 收 D-T6-01 → dsl-service 立项解 D-T6-04。附 WP0=mem URL 键统一（用户问题 1 的落地）。

## 1. 决定性事实

| # | 事实 | 证据 |
|---|---|---|
| F1 | D-T6-05 根因=kb-app `internal/memory/routes.go:291` listMemory 出站两槽都传 userID（legacy tenant==user 约定）；mem-go MEM_IDENTITY_SOURCE=db 按 identity_membership 校验 (租户,用户) 对 → 403 identity_tenant_mismatch → 500 信封 | 代码+生产日志双侧实证 |
| F2 | 修复=租户槽取 `userauth.TenantID(c)`（凭据通道解析，uid 模式=BFF 断言租户；未解析回退 user 保 legacy）| internal/userauth/middleware.go:627 |
| F3 | mem URL 两键语义相同（Go `client.go:49` envFirst 双键已就绪；python `mem_client.py:54`/`settings.py:85` 只认旧键）→ WP0 python 补同构（新键优先+旧键回退+conf 兜底次序随调） | 代码读证 |
| F4 | 四仓版本均 0.42.2；mem v0.42.3 tag 已存在（e5280a7，管道修复专用，二进制同 v0.42.2）；mem-go:v0.42.3-arm64 已在 Harbor（#57） | git/ls-remote/Harbor 探针 |
| F5 | v0.42.3 发版将随车：D-T6-01 修复（rag 1326365）+ N-PY-02 池修复（7662a47，**结束 PG 滚动诱发池伪死时代**）+ WP0 + WP1 + mem-go chart 上线全套 | 各仓 main 提交链 |
| F6 | Jenkins 触发经验：kb-app-release TAG_NAME=v0.42.3 查询串；mem-go 无需重跑（镜像在案）；发布后 prod manifest 锚点随管道 PROD_BUMP（除非 DISABLED） | kb-suite-release-chain 记忆 |

## 2. 工作包与顺序（依赖驱动）

1. **WP1**（✅ 已完成）：routes.go 修复+回归测试 `TestListMemoryForwardsCredentialTenantAndUser`（c9bc143）；WP0（rag 0bf95fe）。
2. **WP3**（进行中）：三仓提版 0.42.3（kb-app f4e34b0 ✓ / dsl 3f78519 ✓ / rag 转后台）→ 四 tag → Jenkins kb-app-release → Harbor(combined/rag-go v0.42.3-arm64) → chart 锚点(c ci:image-tag / ci:image-tag-rag-go) → ArgoCD → **生产 combined 首次带池修复**。
3. **WP2**（待 WP3）：RULES 补 `/api/v1/memories`+`/api/v1/messages`→9381 → 真身份探针（simon 1302031/254da…）200 → 浏览器记忆页复验；**WP2b**：app/permissions 探针 200 → RULES 补该前缀（D-T6-01 收口）。
4. **WP4**：dsl-service 上 prod 立项文档（agents 切流前置；含 sandbox-executor-manager/dind 伴生与内网 agent 建议）。

## 3. 风险

- v0.42.3 combined 上线即**首次带池修复**——PG 滚动不再诱发池伪死（本波无 env-config 变更，预期零滚动）。
- mem-go/v0.42.2 的「tenant==user」legacy 约定在 db 身份模式下全面失效——其他 face（messages/search）用的是 (tenant,user) 真实对 ✓ 无同族残留（grep `userID, userID)` 仅 listMemory 一处）。
