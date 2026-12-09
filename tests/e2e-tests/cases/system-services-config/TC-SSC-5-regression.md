# TC-SSC-5 回归硬验收（A9/A11 + 既有功能）

> 截图目录：`results/system-services-config/2026-12-09/tc5/`
> 前置：TC-SSC-1~4 完成；BFF 全量单测可跑（从 bff/ 目录）
> 隔离：回归只读为主

| # | 目的 | 操作 | 预期结果 | 截图 |
|---|---|---|---|---|
| 5-1 | 无 UI 值=现状（A11） | 清空全部页面配置后跑 BFF 全量单测（bff/ 目录 jest）+ 手测代理路由健康 | 全部通过；代理/门控行为与 v0.7.0 一致 | tc5-01-unit-all.png（终端截图） |
| 5-2 | 重启一致性（A9） | 配置 UI 值 → 重启 BFF → 复测 features 与代理 | 行为一致，无漂移 | tc5-02-restart-consistent.png |
| 5-3 | 既有功能回归 | 系统服务页既有操作：保存参数/检查连通性/启用停用/健康徽章 | 与既有手册（system-services-manual.md）口径一致 | tc5-03-legacy-ops.png |
| 5-4 | 既有页面无破坏 | /system/apps、知识服务（kb-connection 读态） | 正常渲染，融合范围外零变化 | tc5-04-other-pages.png |

> 回归修订记录：无
