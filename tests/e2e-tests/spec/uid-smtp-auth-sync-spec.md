# Spec：uid SMTP→auth SMTP provider 自动同步（uid-smtp-auth-sync，2026-12-22）

> 九步交付。依据=docs/uid-auth-smtp-sync-design-2026-12-22.md（代码级分析与设计）。
> 批准门=用户指令即批。仓=intellect-uid（idp+app+config+cmd）+agentui（SMTP 页状态行）。

## 0. 缺陷清单

| ID | 级别 | 缺陷 | 证据 |
|---|---|---|---|
| F-UAS-01 | P2 | 门户 SMTP 配置只服务 uid 自有通知；auth（Casdoor）侧忘记密码邮件的 SMTP provider 未配置且无自动同步——自助找回断链 | auth 库 provider 表 0 条 SMTP provider；controllers/verification.go:425 application.GetEmailProvider("forget") |
| F-UAS-02 | P3 | 门户 SMTP 页不反映认证侧同步状态（同步引入后管理员无可见反馈） | 设计 §2.1 响应扩展 |

## 1. 修复方案

- **C1（F-UAS-01）**：uid IdP HTTPClient 增 `UpsertSmtpProvider`（GET /api/get-providers
  按 Name 定位→POST /api/add-provider 或 /api/update-provider；provider 行 Owner="admin"）
  与 `EnsureApplicationSmtpBinding`（GET /api/get-application→Providers JSON 列 upsert
  ProviderItem{Name,Rule:""}→POST /api/update-application）；Client 接口同步扩展
  （fakeIdP/unattributedIdP 适配）。
- **C2**：app.UpdateSmtpSettings 尾部 best-effort 钩子 `syncAuthSmtpProvider`——保存提交
  后执行；auth 侧失败不回滚 uid 保存（uid 邮件通道独立），结果回填 View.AuthSync
  （provider/created/bound/error）+ WARN 日志；开关 `UID_SMTP_SYNC_AUTH`（缺省 true）；
  绑定应用 `UID_SMTP_SYNC_APPS`（缺省 uid-portal）；provider Owner 缺省 admin。
- **C3（F-UAS-02）**：agentui SMTP 页保存响应展示「认证侧(auth)同步」状态行
  （synced/failed+detail）；SmtpSettings 契约增 auth_sync 可选字段。
- **C4 字段映射**：username→clientId、password→clientSecret、from→clientId2、
  from_name→clientSecret2、ssl none/tls/auto→SslMode Disable/Enable/Auto、
  Name=uid-smtp-sync-<org>、Category=Email/Type=SMTP、Owner=admin。
- 明确不做：forget 流真实邮件发送的端到端实测留产线窗（依赖 provider_item 绑定+
  Casdoor 应用 signin 项可见性）；auth 侧手工改 provider 后被 uid 保存覆盖=单向源
  设计（登记）。

## 2. 验证计划

- uid 单测：idp_test（httptest 桩）add/update 两路+绑定 upsert 两路；app 测试
  UpdateSmtpSettings 同步三态（开+成功/开+失败不阻塞/关+零调用）+ View.AuthSync 断言。
- 三闸：go build/vet/gofmt+identity/app 全量回归。
- agentui：type-check+portal 套件回归+SMTP 页状态行渲染单测（轻量）。
- 产线：发版随 v0.6.14（uid）+0.8.8（agentui）班车站台；验证口径=门户 SMTP 保存→
  auth DB provider 行+application.Providers 绑定实查→真实忘记密码流端到端。

## 3. 报告与归档

REPORT=tests/e2e-tests/reports/REPORT-uid-smtp-auth-sync-2026-12-22.md。
