# TC-SYS-C Audience 能力校验

> 截图目录：`results/system-services/2026-12-07/`  
> 前置：管理员可写；BFF 9390  
> 隔离：仅本机注册表，结束恢复基线  
> 原生弹窗：无

## TC-SYS-C-01 白名单内 audience 保存成功

| 项 | 内容 |
|---|---|
| 目的 | `kb-app` audience 可保存并启用 |
| 前置 | kb-app 未启用 |
| 数据 | authMode=`uid_assertion`，audience=`kb-app`，baseUrl=`https://ai.wust.edu.cn/intellect-kb` |
| 优先级 | P0 |
| 手册 | §4.1、§4.2 |

| # | 操作 | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 填写参数并保存 | 成功提示 | C-01-1.png |
| 2 | 打开启用开关 | 已启用 | C-01-2.png |
| 3 | 检查连通性 | 显示「可达（能力未验证）」或「健康」 | C-01-3.png |

## TC-SYS-C-02 白名单外 audience 被拒

| 项 | 内容 |
|---|---|
| 目的 | 未接入 uid 断言的服务不能被配置为 uid_assertion |
| 前置 | aidevops 停用 |
| 数据 | authMode=`uid_assertion`，audience=`aidevops` |
| 优先级 | P0 |
| 手册 | §4.1 |

| # | 操作 | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 修改 aidevops 为 uid_assertion + aud=aidevops 并保存 | 400，提示不在白名单 | C-02-1.png |
| 2 | 直接对 aidevops 调启用（若已存在非法配置） | 400 拒绝 | C-02-2.png |

## TC-SYS-C-03 白名单边界（空值/大小写）

| 项 | 内容 |
|---|---|
| 目的 | 空 audience 不可启用；大小写不匹配视为不支持 |
| 前置 | 可写 |
| 数据 | `''`、`KB-APP` |
| 优先级 | P1 |
| 手册 | §4.1 |

| # | 操作 | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 清空 audience 后保存（启用中） | 提示先停用再清空 | C-03-1.png |
| 2 | 停用后清空 audience 保存，再启用 | 提示先配置 audience | C-03-2.png |
| 3 | 填 `KB-APP` 保存 | 400，不在白名单 | C-03-3.png |
