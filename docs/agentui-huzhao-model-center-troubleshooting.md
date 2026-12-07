# AgentUI huzhao 分支看不到模型中心排查说明

- 整理日期：2026-12-06
- 适用仓库：`https://gitee.com/wustbd/agentui.git`
- 目标分支：`huzhao`
- 当前已确认提交：`4c24775 feat(model-center): enable real management writes`

## 1. 问题现象

在另一台电脑拉取 `huzhao` 分支后，使用同一账户登录，看不到“三峡职大AI中台”相关改动，顶栏也没有“模型中心”。

这不是账户密码问题。同一账户只能证明登录成功，不能把本地前端、BFF 环境变量和运行配置自动切换到另一台电脑的配置。

## 2. 已确认的代码事实

1. Gitee 的 `origin/huzhao` 已包含模型中心代码。
2. `origin/huzhao` 当前提交为 `4c24775`。
3. `origin/main` 当前没有模型中心页面和导航文件：

```text
src/ee/features/tgc-aihub/model-center/nav.ts
```

4. 如果本地实际运行的是 `main`、旧构建产物或生产站点，即使 git 仓库里有 `huzhao` 分支，也看不到模型中心。

## 3. 为什么同一账户仍然看不到

模型中心入口是否显示，由以下条件共同决定：

```text
正确仓库和 huzhao 分支
  + 本地前端进程
  + 本地 BFF 进程
  + BFF 返回 features.tgcAihub=true
  + 正确的 VITE_BRAND=tgc
```

其中：

1. 顶栏只在 `features.tgcAihub === true` 时显示“模型中心”等五个中心。
2. BFF 只有在启动时读取到以下配置，才会返回 `tgcAihub: true`：

```env
TGC_AIHUB_ENABLED=true
TGC_AIHUB_BASE_URL=http://127.0.0.1:9492
```

3. `bff/.env` 和 `.env.local` 被 `.gitignore` 排除，不会通过 `git pull` 带到另一台电脑。
4. `bff/.env.example` 的默认值是：

```env
TGC_AIHUB_ENABLED=false
AISTACK_ENABLED=false
```

5. BFF 会在进程启动时缓存 feature flags。修改 `.env` 后如果没有重启 BFF，配置不会生效。
6. Vite 的 `VITE_BRAND` 是启动或构建时变量。没有设置时，页面会回到默认的 `INTELLECT AGENT HARNESS`，不是“三峡职大AI中台”。
7. 只启动前端、没有启动本地 BFF，`/api/bff/features` 请求会失败，模型中心入口会按 fail-closed 策略隐藏。
8. git pull 只更新源码，不会自动更新已经运行的 Vite、BFF、预览服务或生产部署。

## 4. 按顺序排查

### 第一步：确认仓库、分支和提交

进入项目目录：

```powershell
cd D:\tgc-aihub\agentui
git remote -v
git branch --show-current
git rev-parse HEAD
```

预期结果：

```text
remote: https://gitee.com/wustbd/agentui.git
branch: huzhao
commit: 4c24775 或 huzhao 分支的后续提交
```

如果不是 `huzhao`：

```powershell
git fetch origin huzhao
git switch huzhao
git pull --ff-only origin huzhao
```

确认模型中心文件存在：

```powershell
Test-Path src\ee\features\tgc-aihub\model-center\nav.ts
```

必须返回：

```text
True
```

如果返回 `False`，先停止排查运行配置。当前电脑运行的代码不是目标版本。

### 第二步：确认没有打开错站点或错项目

必须访问同事本机的开发地址：

```text
http://localhost:9391
```

不要直接使用生产站点或另一个已部署地址验证本地分支改动。

同时确认启动目录是：

```text
D:\tgc-aihub\agentui
```

不是：

```text
D:\tgc-aihub\tgc-aihub-web
```

`tgc-aihub-web` 是发布镜像相关仓库，不是本次模型中心源码改动所在仓库。

### 第三步：启动前端和 BFF，而不是只启动前端

在 AgentUI 目录分别启动：

```powershell
cd D:\tgc-aihub\agentui
npm run dev:bff
```

另一个终端：

```powershell
cd D:\tgc-aihub\agentui
npm run dev -- --port 9391
```

只运行 `npm run dev` 不会启动 BFF。BFF 没有启动时，feature flags 无法正常返回，模型中心会隐藏。

### 第四步：检查 BFF 环境变量

检查 `bff/.env` 中至少有：

```env
TGC_AIHUB_ENABLED=true
TGC_AIHUB_BASE_URL=http://127.0.0.1:9492

AISTACK_ENABLED=true
AISTACK_BASE_URL=<AIStack地址>
AISTACK_API_KEY=<由负责人通过安全渠道提供>
AISTACK_ALLOW_WRITE=true
```

注意：

1. 不要通过群聊或文档传递真实 `AISTACK_API_KEY`。
2. AIStack 地址和密钥由项目负责人单独提供。
3. 修改 `bff/.env` 后必须重启 `npm run dev:bff`。

### 第五步：检查前端品牌变量

启动 Vite 前设置：

```powershell
$env:VITE_BRAND="tgc"
$env:VITE_BRAND_APP_NAME="三峡职大AI中台"
$env:VITE_BRAND_TITLE_ZH="三峡职大AI中台"
$env:VITE_BRAND_TITLE_EN="Sanxia Vocational AI Platform"
npm run dev -- --port 9391
```

这些变量也可以放入本机 `.env.local`，但 `.env.local` 不会提交到 Git。

设置后必须重启 Vite。浏览器已经打开的旧页面需要刷新。

### 第六步：登录后检查 feature flags

登录成功后，在浏览器开发者工具 Console 中执行：

```javascript
fetch('/api/bff/features', { credentials: 'include' })
  .then((response) => response.json())
  .then(console.log);
```

正常结果应包含：

```json
{
  "data": {
    "features": {
      "tgcAihub": true,
      "aistack": true
    }
  }
}
```

排查判断：

| 返回情况 | 判断 |
| --- | --- |
| HTTP 401 | 登录会话或 BFF 认证链路异常 |
| HTTP 404 | 当前运行的 BFF 不是这个版本，或没有启动本地 BFF |
| `tgcAihub: false` | `bff/.env` 未启用、配置未加载，或 BFF 未重启 |
| `tgcAihub: true` 但页面仍无入口 | 前端运行的是旧代码、旧进程或旧构建产物 |
| `aistack: false` | 模型中心入口可能出现，但模型数据会不可用 |

### 第七步：确认后台依赖

完整使用模型中心还需要对应服务运行：

| 服务         |                   本地端口 |
| ------------ | -------------------------: |
| AgentUI 前端 |                     `9391` |
| AgentUI BFF  |                     `9390` |
| TGC 后端     |                     `9492` |
| AideVops     |                     `9397` |
| 本地 MySQL   |                     `3306` |
| AIStack      | 由 `AISTACK_BASE_URL` 指定 |

只检查模型中心入口时，最关键的是前端、BFF 和 `/api/bff/features`。

查看端口：

```powershell
Get-NetTCPConnection -State Listen -LocalPort 9390,9391,9492,9397,3306 |
  Sort-Object LocalPort |
  Select-Object LocalPort,OwningProcess
```

## 5. 最可能的原因排序

1. 本地实际仍在 `main` 分支，默认 clone 不会自动切到 `huzhao`。
2. 只拉取了代码，没有启动本地 BFF，或启动的是旧 BFF。
3. `bff/.env` 没有设置 `TGC_AIHUB_ENABLED=true`，或修改后没有重启。
4. 打开的仍是生产站点、旧预览构建或旧 Vite 进程。
5. 拉取或运行的是 `tgc-aihub-web`，不是 `agentui`。
6. 没有设置 `VITE_BRAND=tgc`，页面显示默认品牌。

## 6. 需要回传的排查信息

如果按以上步骤仍然看不到模型中心，请回传以下信息，不要包含 API Key：

```powershell
git remote -v
git branch --show-current
git rev-parse HEAD
Test-Path src\ee\features\tgc-aihub\model-center\nav.ts
Get-NetTCPConnection -State Listen -LocalPort 9390,9391,9492 -ErrorAction SilentlyContinue |
  Select-Object LocalPort,OwningProcess
```

同时回传：

1. 浏览器实际访问的 URL。
2. 登录页标题是“INTELLECT AGENT HARNESS”还是“三峡职大AI中台”。
3. `/api/bff/features` 的返回结果，需隐藏 Cookie、Authorization 和 API Key。
4. BFF 启动日志中与 `TGC_AIHUB`、`tgcAihub` 或 feature flags 有关的行。
5. 前端 `npm run dev -- --port 9391` 的启动日志。

## 7. 最短结论

同一账户登录成功，只表示身份认证成功，不代表运行了同一份代码和同一套 BFF 配置。

同事电脑上必须同时满足：

```text
登录后的 /api/bff/features 返回 tgcAihub=true
git 当前分支为 huzhao
页面来自本机 http://localhost:9391
Vite 和 BFF 已按修改后的配置重启
```

否则模型中心不会出现，或者即使出现，模型数据也无法正常加载。
