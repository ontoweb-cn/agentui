# system-services 交付 Spec（九步交付 · 批准门 5/6）

- 日期：2026-12-07
- 方案依据：[system-services-auth-audit-and-plan-2026-12-07.md](../../docs/system-services-auth-audit-and-plan-2026-12-07.md)
- 手册：[system-services-manual.md](../../docs/system-services-manual.md)
- 执行记录：[execution-record.md](../results/system-services/2026-12-07/execution-record.md)

## 1. 交付范围

| 阶段 | 内容 | 当前状态 |
|---|---|---|
| P0 | 注册表能力校验、健康语义、注册表基线 | 已实现（本机） |
| P1 | kb 组收口（signer + kb-app） | 补丁待同窗口部署 |
| P2 | aidevops 认证接入 | 方案待选（A uid 断言 / B M2M） |
| 基础设施 | `UID_SIGNER_EXCHANGE_SECRET`、uid 断言私钥 | 待运维 |

## 2. 缺陷与修复方案

| 编号 | 缺陷 | 严重度 | 修复方案 | 状态 |
|---|---|---|---|---|
| F-01 | kb 组身份模型错位 | P0 | 注册表只启用 `kb-app`（aud=kb-app）；`rag/dsl/mem` 停用并统一 aud | ✅ 已落地 |
| F-02 | signer `AUD_MAP=/intellect-kb=rag` | P0 | 改为 `kb-app`，与 kb-app 默认 `KB_UID_ASSERT_AUD=kb-app` 同窗口 | ✅ 补丁已提交，待部署 |
| F-03 | aidevops 只支持 IdP JWT | P0 | 新增 EdDSA/JWKS 验签分支；注册表能力校验拒绝非法组合 | ✅ 已落地（代码）+ 待部署 |
| F-04 | signer 白名单缺 aidevops | P1 | 白名单追加 `aidevops`（BFF 走 exchange，不依赖路径映射） | ✅ 补丁已提交，待部署 |
| F-05 | exchange Secret 未注入 | P0 | 运维注入并滚动重启，验收 200/400/404 | ⏳ 待运维 |
| F-06 | 注册表无能力校验 | P1 | PUT/enable 校验 audience；白名单可配置 | ✅ 已落地 |
| F-07 | 健康语义误导 | P2 | 2xx=健康 / 3xx-4xx=可达未验证 / 5xx=不可用；前端文案 | ✅ 已落地 |

## 3. 关键取舍

1. **健康语义改为“2xx 才算健康”**：会让 team/aistack 等 301/302 从绿变黄。取舍是避免“未部署也显示健康”，代价是用户需要适应新颜色。
2. **白名单默认内置现网值**：避免 BFF 调 signer 发现文档失败时放行；signer 变更必须同步 `UID_SIGNER_ALLOWED_AUDIENCES`。
3. **跨仓库只提交补丁、不部署**：signer 与 kb-app 的 aud 必须原子切换，单侧生效会把 kb 全链路打成 401；代码已提交，部署留待同窗口（R6-02）。
4. **aidevops 默认停用**：不满足“已启用即可用”的承诺，避免误导。
5. **本地写权限覆盖**：`BFF_SYSTEM_SERVICES_LOCAL_ADMIN` 仅非 production；不属于权限模型。

## 4. 回归计划（步骤 8）

1. BFF 单测 + tsc + 前端 Jest 全量重跑
2. UI 用例：A/B/C/D（需登录态或用户浏览器接管）
3. E：核对 signer/kb-app 部署后实际值（`/healthz` + 401 负例）
4. F：拿到私钥后验证门户菜单与 `/uid-api/api/me`

## 5. 待用户/运维提供

| 项 | 用途 | 阻塞范围 |
|---|---|---|
| 集群部署窗口 | signer + kb-app 同窗口切换 | F-02、F-04 |
| `UID_SIGNER_EXCHANGE_SECRET` | 断言换取 | F-05 |
| `agentui-uid-assertion` 私钥与 kid | 门户菜单 | R6-03 |
| aidevops 路线选择 | P2 接入方式 | F-03 后续 |

## 6. 批准请求

本 Spec 覆盖 P0 已交付项与 P1/P2 待执行项。批准后按「F-05 → F-02 → F-03/F-04」顺序推进；其中 F-02/F-04/F-05 必须有部署与密钥条件。
