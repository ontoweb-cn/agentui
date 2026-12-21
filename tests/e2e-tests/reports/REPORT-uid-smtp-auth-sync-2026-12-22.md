# REPORT-uid-smtp-auth-sync（uid SMTP→auth provider 自动同步批）-2026-12-22

> 九步交付。依据=docs/uid-auth-smtp-sync-design-2026-12-22.md（代码级分析+设计）。
> 仓=intellect-uid（006648a+87a856d main+simon）+agentui（SMTP 页状态行）。

## 0. 结论摘要

| 项 | 结果 |
|---|---|
| C1 IdP 客户端 | ✅ UpsertSmtpProvider（get-providers 按 Name 幂等定位 add/update，Owner=admin 双 owner 语义）+ EnsureApplicationSmtpBinding（get-application 解码 map 只改 providers 键避免重复 JSON 键不确定语义；Rule 留空=全方法兜底） |
| C2 服务钩子 | ✅ UpdateSmtpSettings 尾部 best-effort（保存提交后执行；auth 失败不回滚 uid 保存+WARN 日志）；View.AuthSync 回填（provider/created/bound/error）；开关 UID_SMTP_SYNC_AUTH 缺省 true；UID_SMTP_SYNC_APPS 缺省 uid-portal；UID_SMTP_SYNC_PROVIDER_OWNER 缺省 admin |
| C3 agentui 状态行 | ✅ SMTP 页保存响应展示「认证侧同步」成功/失败状态行；SmtpSettings 契约增 auth_sync |
| uid 单测 | ✅ idp_test 4 例（httptest：add/update 两路+绑定两路）+ app smtp_settings_test 3 例（开+成功断言字段映射/关+零调用/失败不阻塞保存） |
| 双仓三闸 | ✅ uid: go build/vet/gofmt 全绿+全仓回归 ok（11 包）；agentui: tsc 零错+portal 66 例 ok |
| 提交 | ✅ uid 006648a+87a856d（cmd 接线收尾）main+simon 对齐；agentui 状态行随密码重置批后追加提交 |

## 1. 关键实现

- idp.go：SmtpProviderInput（字段映射 username→clientId/password→clientSecret/
  from→clientId2/from_name→clientSecret2/ssl none,tls,auto→SslMode Disable,Enable,
  Auto）+ casdoorSmtpProvider JSON 子集+ listProvidersByOwner+ 两方法；Client 接口
  两方法扩展（fakeIdP/unattributedIdP/api fake 全适配）。
- app/admin.go：SmtpSettingsView.AuthSync（SmtpAuthSyncView 三态）+ syncAuthSmtp
  Provider（actor 留痕走既有审计）+ UpdateSmtpSettings 尾部钩子（Store.Update 提交
  后执行，committed 配置从闭包提级）。
- cmd/uid：三键 env 注入 Service（UID_SMTP_SYNC_AUTH/UID_SMTP_SYNC_APPS/
  UID_SMTP_SYNC_PROVIDER_OWNER）。
- agentui：contract SmtpSettings.auth_sync 可选字段+ SMTP 页双 Notice 状态行。

## 2. 受限注记（R6）

- **R6-US-01**：产线验证随 v0.6.14（uid）+0.8.8（agentui 状态行）班车站台——验证口径
  =门户 SMTP 保存→auth DB provider 行+application.Providers 绑定实查→**真实忘记
  密码流端到端**（铁律 2 家族）。
- **R6-US-02**：auth 侧 provider 被手工改后 uid 再保存会覆盖=单向源设计（Portal SMTP
  页=唯一配置入口，登记）。
- **R6-US-03**：绑定应用清单可扩（UID_SMTP_SYNC_APPS），BFF 自有 OIDC client 若独立
  成 app 需追加。
- **R6-US-04**：密码跨服务明文传递（内网 svc 通道）——auth provider 表本就明文存同级
  敏感，无降级；远期可改 secret 引用。

## 3. 九步闭环声明

调研（SMTP 存储明文可取/IdP 客户端/auth provider CRUD/绑定载体/application JSON 列/
登录应用名六点）→ 设计文档落档 → spec → 实施（idp 两方法+服务钩子+开关+View+cmd/
agentui 状态行）→ 单测 7 例+双仓回归全绿 → REPORT+台账+记忆。发布随 v0.6.14/0.8.x
班车站台。
