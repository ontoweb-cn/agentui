# 手册 ↔ 代码 双向检视（九步交付 · 步骤 3）

- 日期：2026-12-07
- 手册：[system-services-manual.md](../../docs/system-services-manual.md)
- 代码：`src/ee/features/applications/pages/system-services.tsx`、`bff/src/routes/system-services.ts`

## 1. 手册 → 代码（每条口径找依据）

| 手册条目 | 代码依据 | 结论 |
|---|---|---|
| 入口「应用 → 系统服务」 | `applications/manifest.ts` 的 `/applications/services` | 一致 |
| 7 张固定卡片 | `SystemServiceId` 联合类型（team/kb-app/rag/dsl/mem/aistack/aidevops） | 一致 |
| 启用前必须有服务地址与 Audience | 前端 `validateDraft`；后端 enable 前置校验 | 一致 |
| 超时 1000–120000ms | 前端 `validateDraft` + 后端 schema | 一致 |
| `uid_assertion` 的 Audience 受白名单约束 | 后端 `uidAudienceSupported`（PUT 与 enable 均校验） | 一致 |
| rag/dsl/mem 由 kb-app 统一管理 | 本地注册表基线 + 方案文档 §4.1 | 一致（配置层，无强制代码约束） |
| 健康：2xx/3xx-4xx/5xx | `defaultProbe`：healthy/reachable/unhealthy | 一致 |
| 普通成员只读提示 | `readOnly` 分支 + `applications.services.readOnly` 文案 | 一致 |
| 密钥只显示已配置/未配置 | 列表接口返回 `secretConfigured` 布尔，不含值 | 一致 |
| 检查连通性仅启用后可点 | 按钮 `disabled={... || !service.enabled}` | 一致 |

## 2. 代码 → 手册（用户可见行为是否都有条目）

| 代码行为 | 手册覆盖 | 处理 |
|---|---|---|
| 停用卡片收起摘要，开关可展开表单 | 初稿写“点击编辑展开”，代码中**无编辑按钮** | 已修订 §3.2 |
| 启用流程：先开开关触发校验→展开表单→保存→再开启 | 初稿写“先填后开”，顺序不符 | 已修订 §3.1 |
| 未启用时“检查连通性”禁用 | 初稿未明说 | 已在 §3.1 步骤中体现 |
| 服务已启用时清空关键字段被拒 | 错误表已覆盖 | 一致 |
| 保存失败展示后端中文错误 | 错误表覆盖主要项 | 一致 |
| 健康探测 30s 缓存 | 手册未提缓存 | 非关键，补一句说明 |

## 3. 差异清单与修订

| # | 差异 | 类型 | 处置 |
|---|---|---|---|
| D-01 | 手册初稿存在不存在的「编辑」按钮 | 手册错误 | 已修订 §3.2 |
| D-02 | 启用操作顺序与代码不一致 | 手册错误 | 已修订 §3.1 |
| D-03 | 手册未说明健康结果有 30s 缓存 | 手册遗漏 | 已在 §5 补充 |
| D-04 | 手册错误示例使用 `baseUrl` 英文串 | 口径不一致 | 已改为「服务地址」并保留英文括号 |

> 修订日期：2026-12-07（九步交付步骤 3）
