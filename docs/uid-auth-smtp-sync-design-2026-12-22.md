# uid SMTP → auth SMTP provider 自动同步设计（2026-12-22）

> 用户问：配置 uid SMTP 时，是否能自动更新 auth SMTP provider 配置？——**能**。
> 本文=代码级分析与实施方案（uid 仓单侧改动，auth/Casdoor 零改动）。

## 0. 结论速览

| # | 结论 | 证据 |
|---|---|---|
| 1 | 可行性=**全绿**：uid 侧持有全部三要素（明文密码可取+auth 管理通道在用+auth provider CRUD 端点在位） | §1 |
| 2 | 触发点=`PUT /api/settings/smtp` 成功后 best-effort 同步（auth 侧失败不阻塞 uid 保存，响应携带 auth_sync 状态） | §3.1 |
| 3 | 写入面=**两笔**：①provider 行 upsert（add/update 二选一）②登录应用（uid-portal）Providers 绑定（application.Providers JSON 列）——缺一不可（forget 流按 application.GetEmailProvider(method) 从应用绑定取 provider） | §2 |
| 4 | auth/Casdoor 零改动（provider CRUD 三端点+application 更新端点全部现成） | §1.2 |

## 1. 代码级事实

### 1.1 uid 侧三要素

| 要素 | 现状 | 锚点 |
|---|---|---|
| **明文密码可取** | smtp_config 表按 org 存储明文 password；PUT 时空值回填 old.Password（服务层内存可见） | app/admin.go:1470-1474（`password = old.Password`） |
| **auth 管理通道** | IdP HTTPClient 以 BasicAuth(ClientID, ClientSecret) 调 auth /api/*（AddUser/SetUserForbidden 等管理面调用产线在用=该通道过 admin 闸） | idp/idp.go:159-206,249 |
| **可扩展面** | HTTPClient 方法族按需增（AddUser/SetPassword 同款形态） | idp/idp.go:249-402 |

### 1.2 auth 侧现成端点（fork 全保留）

| 端点 | 用途 | 鉴权 |
|---|---|---|
| POST /api/add-provider | 新建 provider（body=Provider 对象） | requireProviderSavePermission：全局 admin 或 owner 匹配（client 通道产线已过同款闸） |
| POST /api/update-provider | 按 id=owner/name 更新 | 同上 |
| POST /api/update-application | 更新应用对象（Providers JSON 列含绑定） | 同上 |
| GET /api/get-application | 取应用现状（改前回读） | 同上 |

### 1.3 忘记密码的 provider 消费链（为什么两笔缺一不可）

`POST /api/send-verification-code`（method=forget）→
`application.GetEmailProvider("forget")`（controllers/verification.go:425）→
**从登录应用的 Providers 绑定取 provider**（无绑定=报“please add an Email provider
to the Providers list for the application”）→ `SendEmail(provider…)`。
即：只建 provider 行不绑应用=邮件照样发不出——**绑定是必要写入**。

绑定载体=**application 行的 Providers JSON 列**（application.go:138，
`Providers []*ProviderItem xorm:"mediumtext"`；provider_item 非独立表——DB 实证）。

登录应用实证：`uid-portal`（auth 库 application 实查；uid 门户 SSO 的 OIDC client）。

## 2. 同步设计

### 2.1 触发与语义

```
PUT /api/settings/smtp（uid 保存成功，事务已提交）
  └─ best-effort: syncAuthSmtpProvider(org, smtpConfig)
       ├─ ①provider upsert：GET get-providers(owner) 按 Name 定位
       │     ├─ 无 → POST /api/add-provider
       │     └─ 有 → POST /api/update-provider（id=owner/name）
       ├─ ②应用绑定：GET /api/get-application?id=admin/uid-portal
       │     └─ Providers 数组 upsert ProviderItem{Name: <provider 名>} → POST /api/update-application
       └─ 结果写入响应扩展字段 auth_sync: {provider: synced|failed, application: synced|failed|skipped}
```

- **best-effort**：auth 侧任一步失败 → uid 保存**不回滚**（uid 邮件通道独立可用），
  响应 `auth_sync` 携带失败明细 + WARN 日志；门户 SMTP 页展示「认证侧同步」状态行。
- **开关**：env `UID_SMTP_SYNC_AUTH`（缺省 **true**——用户诉求即自动化；false=退回
  纯 uid 形态）。
- **幂等**：provider 按 Name 定位 add/update 二选一；绑定按 ProviderItem.Name 已含
  则跳过（只补缺失）。

### 2.2 字段映射（uid smtp_config → auth Provider）

| uid smtp_config | auth Provider | 说明 |
|---|---|---|
| org+固定后缀 | Owner="admin"/Name="uid-smtp-sync-<org>" | Name 固定可定位（幂等键） |
| — | Category="Email" / Type="SMTP" | Casdoor SMTP 形态 |
| host | Host | |
| port | Port | |
| username | **ClientId** | Casdoor SMTP 的用户名=ClientId 槽（email.NewSmtpEmailProvider 实证） |
| password | **ClientSecret** | Casdoor SMTP 的密码=ClientSecret 槽（明文传递于内网 svc 通道；auth provider 表同敏感级存储） |
| from | **ClientId2** | SendEmail 的 fromAddress=ClientId2（email.go:41-44） |
| from_name | **ClientSecret2** | fromName=ClientSecret2 兜底 sender |
| ssl | DisableSsl/sslMode | auto→按端口；SSL/STARTTLS/None 显式映射 |
| — | Title="uid 通知邮件同步" | 管理面可读 |

### 2.3 绑定目标应用（决策点）

- 缺省=`uid-portal`（uid 门户 SSO 的登录应用，产线实证在册）；
- env `UID_SMTP_SYNC_APPS`（逗号分隔）可扩——忘记密码发生在用户落地的登录页，
  多登录客户端（如 BFF 自有 OIDC client）时按清单扩展绑定。

## 3. 实施切片（uid 仓，约 150-200 行）

| 片 | 内容 | 测试 |
|---|---|---|
| idp.go | UpsertSmtpProvider(ctx, in SmtpProviderInput)（get-providers 定位→add/update）+ EnsureApplicationSmtpBinding(ctx, app, providerName)（get-application→Providers upsert→update-application） | httptest 桩：add/update/get-application 三路 |
| app/admin.go | UpdateSmtpSettings 尾部 syncAuthSmtpProvider 钩子（开关+best-effort+结果回填） | 桩 IdP：成功/失败/关断三态 |
| 响应 | SmtpSettingsView 增 auth_sync 扩展字段（不改既有字段） | 契约快照 |
| 门户 | SMTP 页「认证侧同步」状态行（synced/failed+detail） | 前端随页测 |

## 4. 风险与边界

| 风险 | 处置 |
|---|---|
| 密码明文跨服务传递 | 内网 svc 通道（uid→auth 同集群）；auth provider 表本就明文存 SMTP 密码（Casdoor 形态）——敏感级相同，无降级 |
| 单向覆盖（uid 为源） | auth 侧 provider 被手工改后，uid 再保存会覆盖——登记：auth SMTP 以 uid 为单一源（Portal SMTP 页=唯一配置入口） |
| 登录应用决策点 | 缺省 uid-portal；UID_SMTP_SYNC_APPS 可扩（BFF 自有 OIDC client 若独立成 app 时追加） |
| forget 流别的缺口 | 用户 email 数据质量（同名双账号其一空/1302031 挂 wust 邮箱）=双账号分析文档范畴，不随本批 |

## 5. 验证口径

1. 单测三态（§3）+契约快照；
2. 产线：门户 SMTP 页保存 → auth DB provider 表出现 uid-smtp-sync-<org> 行（字段对拍）+ application uid-portal Providers 含绑定 + provider_item 语义核对；
3. **真实忘记密码流实测**（铁律 2 家族）：登录页「忘记密码?」→ 验证码邮件送达 → 重置表单 → 新密码登录——端到端闭环实证。

## 6. 与既有文档关系

- REPORT-uid-smtp-forgot-closure-2026-12-22.md §1.2（自助通道打通清单）——本设计
  即清单第 0 条的自动化形态（第 1-3 条=auth provider 配置+email 治理，本设计直接
  消除第 1 条的手工性）；
- 双账号分析（simon 双记录）=收件人正确性前提（重置/找回邮件的去向），独立于本设计。
