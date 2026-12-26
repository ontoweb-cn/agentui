# AI DevOps 插件 Path-2 认证桥九步交付报告

- **日期**：2026-12-25
- **仓库/分支**：`intellect-agentui` / `feature/aidevops-plugin-path2-auth`
- **Spec**：`tests/e2e-tests/spec/aidevops-plugin-path2-spec.md`
- **手册**：`docs/aidevops-plugin-path2-manual.md`

## 1. 结论摘要

| 缺陷/事项 | 修复/处置 | 验收证据 |
|---|---|---|
| F-P2-01 插件代理 `/plugins/ai-devops/proxy/*` 无用户级断言 | `plugins.ts` 按 `AIDEVOPS_AUTH_MODE`（service/auto/user）注入 uid 断言、剥离浏览器 cookie/authorization、user 401、auto fallback 告警、aud 覆盖、GET/HEAD 401 重试 | `aidevops-path2.test.ts` **16/16 PASS**（含评审修复轮）；相关 7 文件 **121/121**；全量 **1784/1784** |
| F-P2-02 `/aidevops/*` 仍走服务账号/口令 cookie | `aidevops.ts` 增加用户断言分支、user 401 `AIDEVOPS_AUTH_REQUIRED`、上游 401 失效并重试一次；默认 `service` 保持兼容 | 目标/相关/全量测试通过；`tsc --noEmit`、`npm run build` 通过；`bff/dist/index.mjs` 反查到 Path-2 标识 |
| F-P2-03 生产部署与 SSO 验收 | 配置项/灰度/回滚写入 `.env.example`、`deploy/k8s/agentui-config.yaml` 注释与设计文档；不执行生产发布 | 保留 **R6-P2-01**，不计入 PASS |
| F-P2-04 会话 cookie 可凭用户名伪造（审查 P0） | `bff_idp_session` 改随机不透明键 `tenant:s2.<32字节随机>`；token store 存取删均拒绝旧确定键；读写时清理旧格式/闲置超时会话与断言缓存 | 旧/长确定键拒绝、旧格式/过期清理测试 PASS；旧 cookie 在 SSO 回调自动清除并重新串接 |
| F-P2-05 auto 模式可降级/旧断言（审查 P1） | auto 仅在同时无用户 cookie 与 Authorization 凭据时回落；已登录用户含 Authorization-only 缺断言 401；刷新后更新 `currentUserAuth`；非法模式按 user fail-closed 告警 | 新增 auto 已登录/Authorization-only 401、服务级回落、非法模式、插件 401 重试/重试失败 502 测试 PASS |

- 基线：**1 passed / 7 failed**（插件代理与 aidevops 路由缺口）。
- 最终（含 2026-12-26 代码评审修复轮）：目标 **16/16**、相关 **7 文件 121/121**、全量 **104 文件 1784/1784** PASS；`tsc --noEmit`、`npm run build` 与 dist 标识反查通过。
- 独立安全复核：首轮发现 P0/P1 均已修复，复核确认 **P0/P1 清零**；并发 401 竞态已通过条件缓存失效修复并补测。2026-12-26 质量与安全评审 5 项（会话键生命周期清理、旧 cookie 迁移阻塞、401 重试失败状态、auto Authorization-only 缺口、audience 前缀失效过宽）均经 2 个独立复核确认并已修复补测。未改 AgentUI 既有 `D build/openapi.json`。

## 2. 用例执行结果

| 用例 | 结果 | 说明 |
|---|---|---|
| TC-P2-01 插件代理用户断言注入 | PASS | 10/10（注入、剥离、401、auto 服务级 fallback、auto Authorization-only/用户 fail-closed、401 重试及重试失败 502、aud 覆盖、非法模式、非目标插件隔离） |
| TC-P2-02 `/aidevops/*` 用户断言与 401 重试 | PASS | 6/6（注入、无会话 401、失效重试、auto 用户/Authorization-only 401、auto 服务级回落） |
| TC-P2-03 构建/全量回归 + 生产受限 | PASS / BLOCKED | 类型检查、构建、全量 1784/1784 回归 PASS；生产部署 R6-P2-01 |

## 3. 交付物清单

- 代码：`bff/src/services/aidevops-user-auth.ts`、`bff/src/routes/plugins.ts`、`bff/src/routes/aidevops.ts`、`bff/src/routes/aidevops-path2.test.ts`。
- 配置/文档：`bff/.env.example`、`deploy/k8s/agentui-config.yaml`、`docs/aidevops-user-token-passthrough-design.md`、`docs/aidevops-plugin-path2-manual.md`。
- 测试资产：`tests/e2e-tests/{outline,cases,results,spec,reports}/aidevops-plugin-path2*`（含 baseline/final 原始输出）。

## 4. 受限注记专节

- **R6-P2-01**：生产部署/灰度与真实 SSO 账号端到端验收未执行；需在生产变更窗口配置 `BFF_IDP_PASSTHROUGH_ENABLED=true`、`UID_SIGNER_EXCHANGE_URL/SECRET`、`AIDEVOPS_AUTH_MODE` 及 aidevops 侧 `AIDEVOPS_UID_JWKS_URL`（已具备），并确认 `BFF_UID_ASSERTION_AUD_AIDEVOPS` 与 `AIDEVOPS_UID_ASSERT_AUD` 一致。
- 设计文档历史 `aud=ia-ai-devops` 口径：以代码/部署 `aud=aidevops` 为准，必要时通过环境变量统一。

## 5. 遗留建议

1. 生产灰度按 `service → auto → user`，观察 fallback 告警与 401 分类；回滚改回 `service` 重启。会话键加固后旧 IdP 会话失效，需提前公告用户重新登录。
2. 多副本 BFF 需迁移 `idp-token-store`（既有升级路径），否则多实例 token store 不一致。
3. 未绑定 uid 主体的用户由运维按既有 uid 同步通道预开通；本项目成员同步按设计文档后续处理。
4. 原残留 P2（社区模式仅 Authorization 时 auto 按服务级回落）已于 2026-12-26 评审修复轮关闭：Authorization-only 无断言在 auto/user 下均 fail-closed 401。

## 6. 九步闭环声明

步骤 1 调研、2 手册、3 双检、4 用例、5 基线执行、Spec、6 修复、7 审查/构建/本地健康与 dist 反查、8 回归、9 报告/归档/项目记忆均已执行；生产部署与 SSO 真实验收作为 R6-P2-01 保留，不宣称已完成。
