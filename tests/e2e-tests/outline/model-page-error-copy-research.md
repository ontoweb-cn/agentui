# S1 调研笔记 — model-page-error-copy（模型页错误文案友好化 + 同步链欠账登记）

日期：2026-12-21。批次来源：模型页三缺陷批遗留（40401 文案 + tenant_membership 同步链欠账）。

## 1. 缺陷现场（产线实证，2026-12-21）

- 用户在 `/setting/model` 系统模型设置选中模型 → `PATCH /proxy/v1/models/default`
  → rag-go `SetTenantDefaultModel` owner 门拒绝（tenant_membership 无行）→
  HTTP 404 + 信封 `{code:40401, message:"not found"}`。
- 前端 toast 实际渲染：`提示 : 40401` / description=`not found`（用户误读为"401"）。

## 2. 代码面定位

| 面 | 文件 | 现状 |
|---|---|---|
| **主 toast 面（llm-service 实际路径）** | `src/utils/next-request.ts:151-160` | 通用分支 `message: 提示 : ${data?.code}`，description=data.message |
| 同形旧拦截器（deprecated 但活跃） | `src/utils/request.ts:194-208` | 同上；另有 HTTP 401/100 专属分支在前 |
| admin 面两处（管理员控制台） | `src/services/admin-service.ts:60,91` | `message.error(提示: code)`——admin-only 面，本批不动（R6 注记） |
| rag-go v2 信封码 | intellect-rag `internal/httpapi/envelope.go:10-17` | CodeValidation=40001 / CodeUnauthorized=40101 / CodeNotFound=40401 / CodeForbidden=40301 / CodeInternal=50001 |
| i18n | `src/locales/{zh,zh-traditional,en}.ts` message 命名空间 | 现有 HTTP status 文案 + hint；`fallbackLng=en`（config.ts:126），其余 16 语言包缺键自动回退 en |
| en 纯净性守卫 | `scripts/check-locale-en.mjs` | en.ts 值不得含中文字符 |
| 台账（批①） | `docs/pyexit-remaining-work-2026-12-18.md` §终态盘点 | 19 条五域分组=权威口径 → 需扩 20 条六域（新增「六、身份/租户域」） |

## 3. 码值↔场景对照（写文案的依据）

| code | rag-go 语义 | 典型用户场景 | 文案（zh） |
|---|---|---|---|
| 40001 | ErrValidation | 表单参数非法（如模型类型未知） | 请求参数无效，请检查输入 |
| 40101 | identity required | 会话/身份头缺失（F-UI-01 同族） | 登录状态已失效，请重新登录 |
| 40301 | ErrShareForbidden | 无权限访问他人资源 | 没有执行此操作的权限 |
| 40401 | ErrNotFound（not-found 防探测统一 404） | owner 门拒绝/资源不存在 | 目标不存在，或当前账号无权操作 |
| 50001 | internal | 服务端错误 | 服务内部错误，请稍后重试 |

注意：40401 同时承载「不存在」与「权限类拒绝」（writeFileError 防存在性泄漏注释，
files.go:692-694），文案必须两头覆盖 → 「目标不存在，或当前账号无权操作」。
description 保留上游 message + 原码（诊断不丢真）。

## 4. 修改设计（批②）

1. `src/utils/next-request.ts` + `src/utils/request.ts` 通用分支：已知五码→
   `message.ragCode*` 友好标题；description=`${data.message}（code ${code}）`；
   未知码维持旧形态零变化。map 惰性取 t()（运行时语言切换正确）。
2. locales 三包（zh / zh-traditional / en）message 命名空间新增 `ragCode40001…50001` 五键。
3. 单测：新增 `src/utils/__tests__/rag-v2-code-message.test.ts`（映射+未知码回落）+
   两拦截器既有测试补一根回归钉（若可注入）。

## 5. 批①（台账登记）设计

`docs/pyexit-remaining-work-2026-12-18.md` 终态盘点：
- 标题行 19 条五域 → **20 条六域**；
- 新增 `### 六、身份/租户域`，登记 **#20 uid 同步成员 rag tenant_membership 缺行**
  （含：根因、2026-12-21 数据修复已止血、欠账=同步链 admin→owner 映射、
  触发条件=新增 admin / 新租户面、关联 F-UI-01 与 REPORT）；
- `结构判断` 行补一句六域口径。

## 6. 本地验证环境（S7 部署目标）

- dev-loop **S-OV profile**（agentui 本地、后端全云）已物化：
  `dev-loop/profiles/ov/secrets.env`（20 行，600）+ `bff.env.tmpl` + `harness-backends.json`。
- 启动：按 LOCAL-DEV-DEPLOY-PLAN.md §3.5（bff `pnpm dev` + 前端 `pnpm dev`）。
- UI 触发 40401 的用户等价路径：注册/登录一个非 owner 成员（R5 e2e 前缀）→
  系统模型设置选模型 → owner 门 40401 → 友好 toast。
  备选（若注册通道不可用）：R6 注记，以 jest + 产线发版后复核代替 UI 级取证。
