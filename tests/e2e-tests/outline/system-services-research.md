# system-services 调研笔记（九步交付 · 步骤 1）

- 日期：2026-12-07
- 模块：系统服务配置与认证（`/applications/services` + uid 断言能力）
- 主要仓库：`/Users/simon/workspace/agentui`（前端 + BFF）
- 关联仓库：`intellect-uid`（signer/uid）、`intellect-kb-app`、`intellect-aidevops`
- 方案文档：[system-services-auth-audit-and-plan-2026-12-07.md](../../docs/system-services-auth-audit-and-plan-2026-12-07.md)

## 1. 真实运行库确认

| 项 | 值 | 取证方式 |
|---|---|---|
| 前端 | `http://localhost:9391`（Vite dev） | 浏览器可访问，页面 200 |
| BFF | `http://127.0.0.1:9390` | `/health` 200，日志 `INTELLECT BFF running` |
| 前端代理 | `/api/bff/*` → `localhost:9390` | 请求日志可见 |
| 配置文件真源 | `bff/data/system-services.json` | BFF 启动时 `load()`；修改需重启（`tsx watch` 只监听 src） |
| 环境变量真源 | `bff/.env`（`--env-file=.env`） | 修改需重启 |
| 登录态 | 用户浏览器已通过 SSO；`/auth/me` 返回 `role=member` | BFF 日志 + 用户提供响应 |
| 本地写权限 | `BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1`（仅非 production） | 代码 [system-services.ts](../../bff/src/routes/system-services.ts) |
| 现网部署通道 | 不可用：`kubectl` 仅 orbstack，`wust-b` 隧道超时 | 步骤 1 实测 |
| uid 公网入口 | `https://ai.wust.edu.cn/uid-api`（`/healthz` 200） | curl |
| signer exchange | Secret 未注入 → 404 | 统一接入报告 + curl |

> R6 现状：signer / kb-app / aidevops 的运行态变更无法在本机部署，相关用例只能做静态/配置级验证，运行态验收标注受限。

## 2. 前端组件树

```
src/ee/features/applications/manifest.ts
└── /applications                       (applications-layout：顶部页签「应用 / 系统服务」)
    ├── index                            application-list
    └── services                        system-services.tsx
        ├── useQuery(GET /api/bff/system-services)
        ├── 服务卡片：启用开关 / baseUrl / authMode / audience / timeout / secretEnv
        ├── 「检查连通性」→ POST /system-services/:id/check（只读角色禁用）
        ├── 只读态：role===null 显示社区 token 解锁框；role 非空显示“需要管理员或所有者权限”
        └── 健康徽章：healthy / reachable / unhealthy / unknown
```

- API client：`src/services/system-services.ts`（类型 + `bffPath('/system-services')`）
- 国际化：`locales/zh.ts`、`locales/en.ts`（含 `health.reachable` 新文案）
- 现有单测：`src/ee/features/applications/__tests__/system-services.test.tsx`（Jest，6 例）

## 3. BFF 路由 / 管线

| 路由 | 方法 | 说明 |
|---|---|---|
| `/system-services` | GET | 列表 + health + `secretConfigured` + `canWrite/role`；`no-store` |
| `/system-services/:id` | PUT | 更新 baseUrl/authMode/audience/timeout/secretEnv；SSRF 校验；aud 能力校验 |
| `/system-services/:id/enable` | POST | 启用前校验 baseUrl/audience/SSRF/aud 白名单 |
| `/system-services/:id/disable` | POST | 停用 |
| `/system-services/:id/check` | POST | 强制重新探测 |

- 挂载：`bff/src/index.ts`，叠加 `authMiddleware` + `authSessionMiddleware`（需登录）
- 写权限：`resolveActor`
  - 非 production 且 `BFF_SYSTEM_SERVICES_LOCAL_ADMIN=1` → 直接可写（本地调试用）
  - 企业版：`/api/members/me` 的 role ∈ {admin, owner}，或 `teamAdmin=true`
  - 社区版：`X-System-Services-Admin-Token` 与 `BFF_SYSTEM_SERVICES_ADMIN_TOKEN` 常量时间比较
- 存储：`JSONFileSystemServicesStore`（`bff/data/system-services.json`，7 个固定服务 ID）
- 健康：内存缓存 30s；探测超时上限 3s；状态规则已改为 2xx=healthy、3xx/4xx=reachable、5xx/异常=unhealthy
- 能力校验：`uid_assertion` 的 audience 必须在白名单内（内置现网值，可用 `UID_SIGNER_ALLOWED_AUDIENCES` 覆盖）

## 4. uid 门户门控（与本模块交叉）

- 菜单入口 `src/features/uid/manifest.ts` 声明 `feature: 'intellect-uid'`
- 前端读 `GET /api/bff/features`；后端 `features.ts` 判定：
  - `INTELLECT_UID_ENABLED !== 'false'`
  - `UID_AUTH_MODE=gateway`
  - `UID_BASE_URL` 非空
  - `UID_BFF_ASSERT_KID` + `UID_BFF_ASSERT_PRIVATE_KEY_PEM` 齐全
- 当前 `bff/.env` 无任何 `UID_*` → `intellect-uid=false` → 菜单隐藏
- 运行态依赖：uid 信任 signer JWKS；私钥须已登记

## 5. 数据与配置真源

| 文件 | 作用 | 是否敏感 |
|---|---|---|
| `bff/data/system-services.json` | 服务注册表（baseUrl/audience/secretEnv 名） | 否（无密钥值） |
| `bff/data/harness-backends.json` | 租户 → 企业版/RAG 后端映射 | 含 endpoint，不含 token |
| `bff/data/token-vault.json` + `vault-key.txt` | 加密凭据 | **是** |
| `bff/.env` | 端口、SSO、UID、AISTACK、本地开关 | **是** |
| `.env`（根） | 前端代理目标 | 否 |

## 6. 测试切入点

1. BFF 路由单测（Vitest）：权限、能力校验、健康语义、SSRF、secret 不回显
2. 前端组件测试（Jest）：列表渲染、启用/停用、只读态、健康文案
3. 浏览器端到端：`/applications/services` 页签、开关、保存、检查连通性、刷新持久化
4. 门户门控：`/api/bff/features` 与顶栏菜单显隐（依赖 UID 密钥，当前受限）
5. 跨仓库静态验证：signer ConfigMap、kb-app values、aidevops 验签代码

## 7. 已知环境限制（R6 预备）

- 浏览器自动化无法完成 SSO 登录（无测试账号），UI 用例需借助用户已登录浏览器或降级为只读 DOM 核对
- 无法部署 signer/kb-app/aidevops，跨仓库用例只做静态/单测级验证
- 现网 uid 断言私钥未提供，门户可用性验收受限
