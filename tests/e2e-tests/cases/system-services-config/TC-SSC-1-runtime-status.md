# TC-SSC-1 运行时状态与可见性（P0）

> 截图目录：`results/system-services-config/2026-12-09/tc1/`
> 前置：已登录（本组用两个会话档位：管理员档 canWrite=true（LOCAL_ADMIN 生效）、普通成员档）；features 基线全 false
> 隔离：只读观察为主，无数据写入；R6：普通成员档若无法获取第二账号，降级为 API 只读取证（诊断性 GET 允许）

| # | 目的 | 前置 | 操作（UI） | 预期结果 | 截图 |
|---|---|---|---|---|---|
| 1-1 | 管理员看到依赖明细 | canWrite=true | 打开 /system/services，查看 aistack 卡「运行时状态」段 | 列出 AISTACK_ENABLED/BASE_URL/API_KEY 三项，缺失项 ❌ + 变量名；附影响提示「模型专区菜单隐藏」 | tc1-01-admin-runtime-status.png |
| 1-2 | 普通成员粗粒度 | canWrite=false | 同页查看同一卡片 | 仅「部分配置未就绪（联系管理员）」，**无**变量名明细（响应无 runtimeDeps） | tc1-02-member-coarse.png |
| 1-3 | 缺失原因命中模型专区 | 基线 | 打开 /system 专区首页 | 「模型」专区呈灰态卡 + 缺失原因文案（不再是无声消失） | tc1-03-system-landing-gray.png |
| 1-4 | P1 后联动翻转 | TC-SSC-3 完成后 | 重访 /system 与 aistack 卡运行时状态 | aistack ✅；模型专区正常态卡片；/models 可进入 | tc1-04-after-unlock.png |

> 回归修订记录：无
