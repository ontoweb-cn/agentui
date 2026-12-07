# REPORT-system-services-2026-12-07

- 模块：系统服务配置与认证（`/applications/services` + uid 断言/门户门控）
- 九步交付：步骤 1–9 闭环（UI 组受限）
- 方案：[system-services-auth-audit-and-plan-2026-12-07.md](../../docs/system-services-auth-audit-and-plan-2026-12-07.md)
- 手册：[system-services-manual.md](../../docs/system-services-manual.md)
- Spec：[system-services-spec.md](../spec/system-services-spec.md)

## 1. 结论摘要

| 缺陷 | 修复 | 验收证据 |
|---|---|---|
| F-01 kb 组身份模型错位 | 注册表仅启用 kb-app，rag/dsl/mem 停用且 aud=kb-app | 注册表读取结果 + 单测 |
| F-02 signer `AUD_MAP=rag` | 改为 `/intellect-kb=kb-app`（与 kb-app 默认 aud 一致） | YAML 解析输出；待部署验收 |
| F-03 aidevops 不支持 uid 断言 | aidevops 新增 EdDSA/JWKS 验签分支；注册表拒绝非法组合 | `test_bearer_auth.py` 62/62 |
| F-04 signer 白名单缺 aidevops | 白名单追加 `aidevops` | YAML 解析输出 |
| F-05 exchange Secret 缺失 | 未执行（需运维注入） | R6-05 |
| F-06 注册表无能力校验 | PUT/enable 校验 aud 白名单 | BFF 单测 15/15 |
| F-07 健康语义误导 | 2xx=健康 / 3xx-4xx=可达未验证 / 5xx=不可用 | 单测 + 前端文案 |

## 2. 用例执行结果

| 组 | 用例数 | 结果 | 说明 |
|---|---|---|---|
| A 权限与只读 | 3 | 1 通过 / 2 受限 | A-03 实测跳转 SSO；A-01/02 需登录会话 |
| B 配置读写 | 4 | 0 执行 / 4 受限 | 依赖登录态，R6-01 |
| C 能力校验 | 3 | 2 通过（单测）/ 1 受限 | PUT/enable 400 已覆盖 |
| D 健康语义 | 3 | 2 通过（单测/代码）/ 1 受限 | reachable 状态已落地 |
| E kb 组模型 | 2 | 1 通过（静态）/ 1 现状注记 | signer 补丁已提交待部署 |
| F 门户门控 | 1 | 受限 | 无 uid 私钥，且用户决定暂不启动 |

自动化回归：

- BFF 全量：**95 文件 / 1645 用例通过**
- 前端目标 Jest：**6/6**；`tsc --noEmit` 通过
- aidevops 鉴权套件：**62/62**
- 前端生产构建：成功（约 1m07s）；改动文件 ESLint 0 错误
- signer ConfigMap / kb-app values：YAML 解析通过

## 3. 交付物清单

| 类型 | 路径 |
|---|---|
| 代码（agentui BFF） | `bff/src/routes/system-services.ts`、`system-services.test.ts` |
| 代码（agentui 前端） | `src/services/system-services.ts`、`locales/zh.ts`、`locales/en.ts` |
| 配置基线 | `bff/data/system-services.json`（本地，gitignored） |
| 配置示例 | `bff/.env.example`（`UID_SIGNER_ALLOWED_AUDIENCES`） |
| 跨仓库补丁 | `intellect-uid/deploy/k8s/configmap.yaml`；`intellect-kb-app/helm/values-aiwust.yaml` |
| aidevops 代码 | `myapp/kernel/security/bearer_auth.py` + `test_bearer_auth.py` + 两处 config 键 |
| 调研/手册/用例 | `tests/e2e-tests/outline/`、`cases/system-services/`、`docs/system-services-manual.md` |
| 记录 | `results/system-services/2026-12-07/execution-record.md` |

## 4. 受限注记

| 编号 | 项 | 原因 | 后续动作 |
|---|---|---|---|
| R6-01 | UI 用例 A/B/C/D | 自动化浏览器无 SSO 登录态（实测被重定向登录页）；子代理环境无外部 Chrome 工具 | 需在具备登录会话的浏览器环境执行 |
| R6-02 | 跨仓库部署 | 本机无集群权限（kubectl 仅 orbstack，wust-b 超时） | 运维同窗口部署 signer + kb-app |
| R6-03 | 门户菜单 | 用户决定暂不启动；且缺 uid 私钥 | 后续按需配置 |
| R6-04 | 截图证据 | UI 用例未执行 | 随 R6-01 补拍 |
| R6-05 | exchange 可用性 | `UID_SIGNER_EXCHANGE_SECRET` 未注入 | 运维注入并验证 200/400/404 |
| R6-06 | aidevops 全量 pytest | 本机缺 `flask_appbuilder`，仅跑鉴权套件（60/60） | CI 镜像内复核 |
| R6-07 | aidevops 用户绑定 | uid sub 需预开通绑定（`ab_user.uid_subject` 或 username=sub） | 上线前确认开通流程 |

## 5. 遗留建议

1. signer 与 kb-app 的 aud 切换必须在同一发布窗口；保留回滚开关（同时回退 `rag`）。
2. aidevops 已实现 uid 验签，但未部署；上线前补 `av` 强制下线与 `org_code` 租户校验。
3. 注册表白名单默认值需随 signer 演进同步（`UID_SIGNER_ALLOWED_AUDIENCES`）。
4. UI 用例建议在 CI 增加可登录测试账号，避免长期 R6 受限。

## 6. 九步闭环声明

步骤 1–5 产物齐全；步骤 6 代码与补丁落地；步骤 7 构建/静态检查/单测通过（部署受限）；步骤 8 全量回归通过（UI 组受限）；步骤 9 报告归档、手册与实测一致（差异项已修订）。受限项均按 R6 如实记录，未伪造通过。

## 7. 代码评审与修复（2026-12-07 追加）

| 编号 | 问题 | 严重度 | 修复 |
|---|---|---|---|
| CR-1 | 本地管理员覆盖仅靠 `NODE_ENV !== 'production'`，而生产镜像未设 NODE_ENV | P1 安全 | 增加本地信号：`NODE_ENV=development` 或 `BFF_PUBLIC_ORIGIN` 为 localhost/127.0.0.1；补 2 条防护测试 |
| CR-2 | uid 断言 JWKS 对未知 kid 每次强制刷新，可被伪造 token 放大出站请求 | P1 安全 | 改为缓存键查找 + 30s kid 负缓存 + 每 URL 60s 最多一次强制刷新；日志降级；补 2 条测试 |
| CR-3 | BFF 默认 audience 白名单不含 aidevops，与 signer 已放行不一致 | P2 质量 | 默认白名单补 `aidevops`；新增接受用例 |

回归结果：BFF 全量 **1645 用例通过**（新增 4 条）；aidevops 鉴权套件 **62/62**；`tsc --noEmit`、`py_compile` 通过。

低风险项已一并修复：
- `AIDEVOPS_UID_ASSERT_LEEWAY_SECONDS` 改为容错解析，非法值回落 60s，不再启动失败；
- `BFF_UID_ASSERTION_AUD_RAG` 默认值与部署清单同步改为 `kb-app`；
- 系统服务配置变更增加结构化审计日志（update/enable/disable，含操作者与字段名，不含密钥值）。
