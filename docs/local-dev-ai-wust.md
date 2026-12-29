# AgentUI 本地开发配置手册（对接 ai.wust.edu.cn）

> 适用版本：agentui `0.5.9` / bff `0.5.7`
> 验证日期：2026-12-07（本地 macOS + Node v24.12.0）
> 适用对象：需要在本地跑「前端 + BFF」，并连接现网 `ai.wust.edu.cn` 网关/RAG 的开发者。

---

## 0. 架构与请求走向

```
浏览器
  │  http://localhost:9391        （Vite dev server，前端）
  ▼
本地 BFF  http://127.0.0.1:9390
  ├─ 企业版 API   →  https://ai.wust.edu.cn/intellect-gateway
  ├─ RAG API      →  https://ai.wust.edu.cn/intellect-kb
  └─ /platform/*  →  本地 kb-platform（默认 127.0.0.1:9381，未部署时相关页面不可用）
```

SSO 登录链路：

```
浏览器 /login
  → BFF /api/bff/auth/login/wust-sso
  → 远端网关 /api/oauth/login/wust-sso（返回 302）
  → IdP https://ai.wust.edu.cn/auth/login/oauth/authorize
  → 浏览器回跳 http://localhost:9391/api/bff/auth/oauth/callback
  → BFF 服务端调网关 /api/oauth/callback 换 imt_token
  → 写 HttpOnly Cookie，回跳前端首页
```

关键点：`redirect_uri` 由本地 BFF 显式传给网关，最终出现在 IdP 授权请求里。
本手册的 localhost 回调已实测被网关（loopback 放行）和 IdP 授权页接受；若后续 IdP 收紧白名单，需在 IdP 应用登记该地址。

---

## 1. 前置条件

| 依赖 | 要求 | 校验命令 |
|---|---|---|
| Node.js | >= 18.20.4（建议 LTS 或 24.x） | `node -v` |
| npm | >= 9 | `npm -v` |
| 网络 | 能直连 `https://ai.wust.edu.cn`（443） | `curl -I https://ai.wust.edu.cn/api/bff/health` |
| 端口 | 9391（前端）、9390（BFF）空闲 | `lsof -nP -iTCP:9390 -sTCP:LISTEN` |

```bash
# 一次性连通性检查，均应返回 200
curl -s -o /dev/null -w '%{http_code}\n' https://ai.wust.edu.cn/api/bff/health
curl -s -o /dev/null -w '%{http_code}\n' https://ai.wust.edu.cn/intellect-kb/api/v1/system/version
curl -s -o /dev/null -w '%{http_code}\n' https://ai.wust.edu.cn/auth/.well-known/openid-configuration
```

---

## 2. 获取代码与安装依赖

```bash
git clone https://gitee.com/wustbd/agentui.git
cd agentui

# 根目录安装（npm workspaces 已含 bff，会一并安装 BFF 依赖）
npm install

# 若 bff/node_modules 仍缺失或报模块找不到，补装一次（幂等）
cd bff && npm install && cd ..
```

> `bff/node_modules` 已从版本库移除，必须本地安装。

---

## 3. 配置

以下 3 个文件均被 `.gitignore` 忽略，**不要提交**：

- 根目录 `.env`
- `bff/.env`
- `bff/data/`（运行时数据，含加密凭据）

### 3.1 根目录 `.env`（前端 / Vite 代理）

```bash
cp .env.example .env
```

默认值即可满足本机联调，关键项：

| 变量 | 建议值 | 说明 |
|---|---|---|
| `BFF_HOST` | `localhost` | BFF 所在主机；本地即 localhost |
| `BFF_PORT` | `9390` | 必须与 `bff/.env` 的 `BFF_PORT` 一致 |
| `VITE_BFF_BASE` | `/api/bff` | 前端所有 BFF 调用的统一前缀 |
| `API_HOST` / `PYTHON_API_PORT` | `localhost` / `9380` | 仅本地 Python RAG 时使用；接现网时留默认无影响 |
| `WARGAME_HOST` / `WARGAME_PORT` | `localhost` / `9385` | 本地未部署推演服务时相关菜单不可用 |

### 3.2 `bff/.env`（BFF 运行配置）

```bash
cp bff/.env.example bff/.env
```

然后按下面内容覆盖（**可直接整份复制**，不含任何密钥）：

```ini
BFF_PORT=9390
BFF_HOST=127.0.0.1

# --- 上游后端（经公网网关）---
INTELLECT_RAG_URL=https://ai.wust.edu.cn/intellect-kb
# 企业版/RAG 的 endpoint 与凭据不放这里，见 bff/data/harness-backends.json 与 token-vault.json
HARNESS_INTELLECT_RAG_ADMIN_TOKEN=
HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY=
INTELLECT_LLM_API_KEY=

# --- 本机服务面 ---
CORS_ALLOWED_ORIGINS=http://localhost:9391,http://localhost:5173
# 远端为公网 https，无需放行私有网段探测
SSRF_ALLOW_PRIVATE_IP=false
# 企业版画布/agents 以 imt_ 透传访问 intellect-rag
BFF_ENABLE_IMT_CANVAS_AGENTS=true

# --- SSO（本地统一认证）---
BFF_SSO_ENABLED=true
BFF_PUBLIC_ORIGIN=http://localhost:9391
BFF_OAUTH_REDIRECT_URI=http://localhost:9391/api/bff/auth/oauth/callback
# 本地是 http，Cookie 不能带 Secure，否则登录态不落盘
BFF_COOKIE_SECURE=false
BFF_SSO_PROVIDERS=wust-sso
# /login 直接跳 IdP；开启需要下面两项同时存在，否则 BFF 启动即退出
BFF_SSO_AUTO_REDIRECT=true
BFF_OAUTH_CLIENT_ID=f42c9d8c9edd28818e8a
BFF_OAUTH_IDP_LOGOUT_URL=https://ai.wust.edu.cn/auth/api/logout

# --- 本地未部署的模块，保持关闭 ---
ONTOWEB_KG_ENABLED=false
TGC_AIHUB_ENABLED=false
AISTACK_ENABLED=false
```

说明：

- `BFF_OAUTH_CLIENT_ID` 是 OIDC 的公开标识（非密钥），现网 `agentui-config.yaml` 中同样可见。
- 不想自动跳转时，把 `BFF_SSO_AUTO_REDIRECT=false`，此时 `BFF_OAUTH_CLIENT_ID` / `BFF_OAUTH_IDP_LOGOUT_URL` 可删；登录页会先展示 SSO 按钮。
- `BFF_SSO_AUTO_REDIRECT=true` 的硬前提是 `BFF_OAUTH_CLIENT_ID` + `BFF_OAUTH_IDP_LOGOUT_URL` + provider 在 `BFF_SSO_PROVIDERS` 内，缺一启动 fail-fast（exit 1）。
- 若前端改了端口（如 5173），`BFF_PUBLIC_ORIGIN`、`BFF_OAUTH_REDIRECT_URI`、`CORS_ALLOWED_ORIGINS` 三处要同步。

### 3.3 BFF 后端清单（`bff/data/`）

```bash
mkdir -p bff/data
```

`bff/data/bff-tenants.json`：

```json
{
  "tenants": [
    {
      "id": "0",
      "name": "Intellect Enterprise Default",
      "intellectTenantId": "00000000000000000000000000000000",
      "intellectBackendId": "intellect-enterprise-default",
      "createdAt": "2026-10-12T07:26:53.044Z",
      "updatedAt": "2026-10-12T07:26:53.045Z",
      "canvasBackendId": "intellect-enterprise-default-rag"
    }
  ]
}
```

认证模式不需要配置：由 `intellectBackendId` 指向的主后端类型自动推导（`intellect-enterprise` → 企业登录，其余 → 社区版）。旧文件里残留的 `authMode` 字段会在加载时被忽略并剥离。

`bff/data/harness-backends.json`：

```json
{
  "backends": [
    {
      "id": "intellect-enterprise-default",
      "name": "Intellect Enterprise Default",
      "type": "intellect-enterprise",
      "endpoint": "https://ai.wust.edu.cn/intellect-gateway",
      "adminTokenEnvVar": "HARNESS_INTELLECT_ENTERPRISE_DEFAULT_TOKEN",
      "capabilities": {
        "canvas": true,
        "knowledgeBase": true,
        "memory": true,
        "mcp": true,
        "multiTenant": true,
        "modelManagement": true
      },
      "credentialKind": "bearer-token",
      "intellectTenantId": "00000000000000000000000000000000",
      "defaultForTenant": true,
      "ragBackendId": "intellect-enterprise-default-rag"
    },
    {
      "id": "intellect-enterprise-default-rag",
      "name": "Intellect Enterprise Default RAG",
      "type": "intellect-rag",
      "endpoint": "https://ai.wust.edu.cn/intellect-kb",
      "adminTokenEnvVar": "HARNESS_INTELLECT_ENTERPRISE_DEFAULT_RAG_TOKEN",
      "capabilities": {
        "canvas": true,
        "knowledgeBase": true,
        "memory": true,
        "mcp": false,
        "multiTenant": false,
        "modelManagement": false
      },
      "credentialKind": "bearer-token",
      "comment": "RAG plugin of intellect-enterprise-default"
    }
  ]
}
```

> 这两个文件也可以由向导生成（见 §3.4 方式 A），无需手写。

### 3.4 凭据（二选一）

BFF 的凭据存在 `bff/data/token-vault.json`（AES-256-GCM 加密），密钥在 `bff/data/vault-key.txt`。
`vault-key.txt` 若不存在，BFF 首次启动会自动生成；**一旦生成就必须与 vault 成对保留**，删掉密钥后 vault 内的 token 无法解密。

#### 方式 A：向导录入（推荐给新同学）

1. 按 §3.2 建好 `bff/.env`，**先不要**放 `bff/data/harness-backends.json`。
2. 启动前后端，访问 `http://localhost:9391/wizard`（无后端配置时会自动跳转）。
3. 首卡选「企业版（SSO模式）」，第 3 步「统一认证设置」填写：
   - 认证网关地址：`https://ai.wust.edu.cn/intellect-gateway`
   - 网关服务密钥（Bearer Token）：向项目管理员申请
   - 公开来源地址：`http://localhost:9391`
   - 其余按页面默认
4. 保存后 BFF 会写入 `harness-backends.json`、`bff-tenants.json` 与加密凭据，向导关闭。
5. 需要 RAG 凭据时，在「系统管理」里补充 RAG 后端 token（或让管理员给你现成的 vault 文件，见方式 B）。

#### 方式 B：复用受信同事的 vault（最快）

向已有可用环境的同事索取**成对**的两个文件：

- `bff/data/token-vault.json`
- `bff/data/vault-key.txt`

放到自己的 `bff/data/` 下，并收紧权限：

```bash
chmod 600 bff/data/token-vault.json bff/data/vault-key.txt
```

> 这两个文件等价于凭据，只允许在受信任的内部渠道流转，禁止提交仓库、贴群、上传网盘。

#### 方式 C：环境变量直填（仅临时调试）

也可把 Bearer Token 直接写进 `bff/.env`（同样**不得提交**）：

```ini
HARNESS_INTELLECT_ENTERPRISE_API_SERVER_KEY=<向管理员申请>
HARNESS_INTELLECT_RAG_ADMIN_TOKEN=<向管理员申请>
```

注意：这种方式是明文落盘，且部分代理路径优先读 vault，排查问题时优先用方式 A/B。

---

## 4. 启动

需要两个终端。

```bash
# 终端 1：BFF
cd bff
npm run dev
```

成功标志：

```
[BFF] INTELLECT BFF running on http://127.0.0.1:9390
[BFF] Stores loaded: 2 backend(s), 1 tenant(s)
[tenant-validator] All enterprise backends passed tenant_id validation.
[BFF] SSO enabled: redirect_uri=http://localhost:9391/api/bff/auth/oauth/callback ...
```

```bash
# 终端 2：前端
cd ..        # 回到仓库根目录
npm run dev
```

成功标志：

```
VITE v7.3.0  ready in xxx ms
➜  Local:   http://localhost:9391/
```

也可以一条命令同时起（日志混在一起，排查略麻烦）：

```bash
npm run dev:all
```

停止：各自终端 `Ctrl+C`；若进程残留：

```bash
lsof -nP -iTCP:9390 -sTCP:LISTEN   # 查 PID
kill <PID>
```

---

## 5. 验证清单

| # | 检查 | 命令 / 方式 | 期望 |
|---|---|---|---|
| 1 | BFF 健康 | `curl -s http://127.0.0.1:9390/health` | `{"status":"ok",...}` |
| 2 | 后端已加载 | 看 BFF 启动日志 | `2 backend(s), 1 tenant(s)` |
| 3 | 向导状态 | `curl -s http://127.0.0.1:9390/admin/wizard/status` | `"needsSetup":false,"backendCount":2` |
| 4 | 前端可用 | 浏览器打开 `http://localhost:9391/` | 正常渲染，未 500/白屏 |
| 5 | 前端代理通 | `curl -s http://localhost:9391/api/bff/health` | 返回与 #1 相同 |
| 6 | SSO 渠道 | `curl -s http://localhost:9391/api/bff/auth/login/channels` | 含 `wust-sso`，`ready:true` |
| 7 | SSO 开关 | `curl -s http://localhost:9391/api/bff/auth/config` | `sso.enabled=true`，`autoRedirect` 与配置一致 |
| 8 | 登录跳转 | `curl -s -o /dev/null -w '%{http_code}' 'http://localhost:9391/api/bff/auth/login/wust-sso?probe=1'` | `302`，`Location` 指向 `https://ai.wust.edu.cn/auth/login/oauth/authorize` |
| 9 | 浏览器闭环 | 打开 `http://localhost:9391/login` | 自动落到「武汉科技大学」统一身份认证页；登录后回到本地首页 |

---

## 6. 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| `AggregateError [ECONNREFUSED] /admin/wizard/status` | BFF 未启动或 `BFF_HOST/PORT` 不匹配 | 先起 BFF；核对根 `.env` 与 `bff/.env` 端口一致 |
| BFF 启动报 `Cannot find module '.env'` | 缺 `bff/.env` | `cp bff/.env.example bff/.env` |
| BFF 启动即退出，日志 `FATAL: invalid SSO configuration` | `AUTO_REDIRECT=true` 但缺 `BFF_OAUTH_CLIENT_ID` 或 `BFF_OAUTH_IDP_LOGOUT_URL`，或 provider 不在白名单 | 按 §3.2 补齐，或先关自动跳转 |
| 后端接口 401 `identity_service_token_invalid` | 未登录 | 属正常；完成 SSO 登录后重试 |
| 登录后仍立刻变未登录 | `BFF_COOKIE_SECURE=true` 但本地是 http | 改 `false` 并重启 |
| IdP 报 `redirect_uri` 不匹配 | IdP 应用白名单未登记本地回调 | 先确认用的是 `http://localhost:9391/api/bff/auth/oauth/callback`；仍报错则请管理员登记 |
| `配置了 token 仍 401` | vault 与 vault-key 不成对，或换了密钥 | 重新按 §3.4 获取成对文件；确认 `bff/data` 未被清空 |
| 端口冲突 | 9390/9391 被占用 | 根 `.env` 改 `PORT`；`bff/.env` 改 `BFF_PORT`；两处必须一致 |
| 访问 `/platform/*` 报 502 | 本地未部署 kb-platform（默认 `127.0.0.1:9381`） | 属预期；相关管理页功能暂不可用 |
| 首次启动日志出现 Bootstrap Token | 无任何后端配置，进入首装模式 | 属正常；按 §3.4 方式 A 完成向导 |

---

## 7. 安全与协作约定

1. `.env`、`bff/.env`、`bff/data/`、`bff/data-backup-*/` 全部在 `.gitignore` 内，**永远不要** `git add -f`。
2. `vault-key.txt` 与 `token-vault.json` 等价于凭据，只走受信任渠道，用完可轮换（删除两者后重新向导录入）。
3. `SSRF_ALLOW_PRIVATE_IP=false` 是面向公网部署的默认值；本地若需探测内网后端才临时设 `true`，且不要把自己的 BFF 暴露到公网。
4. 本地 SSO 的 Cookie 关闭了 `Secure`，仅用于 http 调试；不要把该配置带到任何共享/生产环境。
5. 现网拓扑与本文差异：`kb-platform` 未对公网开放；`ONTOWEB_KG` / `TGC_AIHUB` / `AISTACK` 在本地关闭。

---

## 8. 本次验证记录（2026-12-07）

| 项 | 结果 |
|---|---|
| 远端探活 | `/api/bff/health`、`/intellect-kb/api/v1/system/version`、`/auth/.well-known/openid-configuration` 均 200 |
| BFF 启动 | 加载 2 个 backend / 1 个 tenant，`tenant_id OK (source="db")` |
| SSO 渠道 | `wust-sso`，`ready:true` |
| SSO 跳转 | 302 → `https://ai.wust.edu.cn/auth/login/oauth/authorize`，`redirect_uri=http://localhost:9391/api/bff/auth/oauth/callback` |
| 浏览器闭环 | 打开 `http://localhost:9391/login` 自动落到「武汉科技大学」统一身份认证页（未输入凭据） |

如发现与手册不一致，请附上 BFF 启动日志与出问题的请求 URL，便于定位。
