# Spec：AI DevOps 插件 Path-2 认证桥（cross-repo）

- **日期**：2026-12-25
- **仓库/分支**：`intellect-agentui` / `feature/aidevops-plugin-path2-auth`
- **基线**：`tests/e2e-tests/results/aidevops-plugin-path2/baseline/EXECUTION.md`（1 passed / 7 failed）
- **最终**：`tests/e2e-tests/results/aidevops-plugin-path2/final/EXECUTION.md`

## 缺陷与取舍

| ID | 基线证据 | 修复方案 |
|---|---|---|
| F-P2-01 插件代理不按用户注入 token | 伪造 authorization 直接透传；user 模式无 401；auto 无告警 | 新增 `services/aidevops-user-auth.ts`；`plugins.ts` 对 `id==='ai-devops'` 按 `AIDEVOPS_AUTH_MODE` 解析断言，注入时剥离 cookie/authorization；user 无断言 401；auto 无断言回落并告警；支持 aud 覆盖 |
| F-P2-02 `/aidevops/*` 仅有服务账号/联调通道 | user 模式无断言返回 502/走了登录 | `aidevops.ts` 增加用户断言分支、user 401 `AIDEVOPS_AUTH_REQUIRED`、上游 401 失效并重试一次 |
| F-P2-03 生产部署与 SSO 账号绑定 | 无 SSO 测试账号、无生产变更窗口 | 本轮不实施生产发布；文档写清灰度/回滚/前置，保留 R6-P2-01 |
| F-P2-04 会话 cookie 可凭用户名伪造（安全复核 P0） | `bff_idp_session` 由 `tenant:subject` 推导 | `idpSessionKey` 改随机不透明键；token store 拒绝旧确定键；部署后旧 IdP 会话需重新登录 |
| F-P2-05 auto 模式可删 cookie 降级共享账号（安全复核 P1） | auto 回落由客户端 cookie 决定；刷新失败复用旧断言 | auto 仅同时无用户 cookie 与 Authorization 的服务级调用回落；已登录用户含 Authorization-only 缺断言 401；刷新后更新 currentUserAuth；非法模式 fail-closed |
| F-P2-06 评审修复轮（2026-12-26） | 随机会话键无清理；旧 cookie 阻塞串接；401 重试失败返回损坏响应；Authorization-only 缺口；aud 前缀误清 | token store 清理旧格式/闲置超时会话并回写、断言缓存惰性清理+上限；SSO 回调校验并清除旧 cookie 重新串接；重试失败返回 502/504；Authorization 视为用户凭据 fail-closed；带 aud 精确失效 |

## 明确不做

- 不改 aidevops 后端验签逻辑（已具备 EdDSA uid 断言通道）。
- 不在本轮修改 `build/openapi.json` 用户既有删除、不部署生产集群、不修改集群 Secret/ConfigMap。
- 不将断言/token 写入日志；不新增上游信任头。

## 门禁

修复后目标 16/16 PASS、相关 7 文件 121/121 PASS、全量 104 文件 1784/1784 PASS、类型检查/构建通过、dist 含 Path-2 标识；安全复核 P0/P1 清零，并发 401 断言条件失效与 2026-12-26 评审 5 项均已修复；生产验收保留 R6-P2-01。

## 受限注记

- **R6-P2-01**：生产 Path-2 灰度（service→auto→user）需要 SSO 测试账号、uid 主体在位/项目成员同步、BFF/uid-signer 配置与生产变更窗口；本轮未部署、未执行生产验证。
