# AI DevOps 插件 Path-2 认证桥测试大纲（步骤 4）

- **模块**：`aidevops-plugin-path2`
- **范围**：AgentUI BFF 路径认证桥（插件代理 + aidevops 路由）；非生产部署。
- **隔离/R6**：测试使用 Vitest 路由级真实 Hono 路由 + mock `resolveUidAssertion`/上游 fetch；生产 SSO 账号与集群发布窗口缺失，生产验收保留 R6-P2-01。

| 用例 | 场景 | 优先级 | 状态 |
|---|---|---|---|
| TC-P2-01 | 插件代理 ai-devops user/auto/service 模式：注入、剥离凭据、401、fallback、aud 覆盖、非目标插件隔离 | P0 | 待回归 |
| TC-P2-02 | `/api/bff/aidevops/*` user 模式注入、无会话 401、上游 401 失效重试 | P0 | 待回归 |
| TC-P2-03 | 全量 BFF 回归 + type-check/build + dist 反查 + 生产部署受限 | P1 | 待回归 |

## 门禁

- 基线：新测试在未实现前 **7 failed / 1 passed**，证明缺口。
- 修复后：目标测试 8/8 PASS；相关套件 90/90 PASS；全量 BFF 104 文件/1769 测试 PASS；`tsc --noEmit` 与 esbuild 构建 PASS。
- 生产部署/SSO 账号绑定不伪造 PASS，记 R6-P2-01。
