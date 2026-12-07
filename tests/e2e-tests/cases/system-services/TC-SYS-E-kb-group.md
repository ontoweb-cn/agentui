# TC-SYS-E kb 组身份模型

> 截图目录：`results/system-services/2026-12-07/`  
> 前置：无（配置/静态核对）  
> 隔离：只读  
> 原生弹窗：无

## TC-SYS-E-01 仅 kb-app 启用

| 项 | 内容 |
|---|---|
| 目的 | kb 组对外只有一个启用身份 |
| 前置 | 本地基线配置 |
| 数据 | `bff/data/system-services.json` |
| 优先级 | P0 |
| 手册 | §4.2 |

| # | 操作 | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 打开页面查看 kb-app | 已启用，aud=kb-app | E-01-1.png |
| 2 | 查看 rag/dsl/mem | 均未启用 | E-01-2.png |
| 3 | 只读查看注册表文件 | 三者 enabled=false，aud=kb-app | E-01-3.png |

## TC-SYS-E-02 配置契约与 signer/kb-app 一致

| 项 | 内容 |
|---|---|
| 目的 | 文档/配置中的 aud 与发布目标一致 |
| 前置 | 仓库源码 |
| 数据 | signer ConfigMap、kb-app values |
| 优先级 | P0 |
| 手册 | §4.2 |

| # | 操作 | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 查看 signer `UID_ASSERT_AUD_MAP` | 目标值 `/intellect-kb=kb-app`（部署后） | E-02-1.png |
| 2 | 查看 kb-app `KB_UID_ASSERT_AUD` | 目标值 `kb-app`（部署后） | E-02-2.png |
| 3 | 核对方案文档迁移窗口 | 两处同窗口切换 | E-02-3.png |
