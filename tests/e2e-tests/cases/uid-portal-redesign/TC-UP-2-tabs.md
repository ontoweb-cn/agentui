# TC-UP-2 工作台 TAB 化（R2）

> 截图目录：`results/uid-portal-redesign/2026-12-10/tc2/`
> 前置：/uid/my 已打开；隔离：只读（邀请接受/拒绝不执行，断言按钮可见）

| # | 目的 | 操作 | 预期结果 | 截图 |
|---|---|---|---|---|
| 2-1 | 默认概览 TAB | 打开 /uid/my | 概览激活：三张计数卡 + 快捷入口按钮消失（TAB 替代） | tc2-01-overview.png |
| 2-2 | 计数卡切 TAB | 点「我的项目」卡 | 切到 projects TAB，URL 含 ?tab=projects | tc2-02-card-to-tab.png |
| 2-3 | 五 TAB 内容齐 | 依次点 我的成员/我的邀请/个人资料 TAB | 各 TAB 渲染原页面内容（部门关系表/邀请列表/资料表单） | tc2-03-tabs.png |
| 2-4 | 深链保持 | 直开 /uid/my?tab=profile 后刷新 | 仍停在 个人资料 TAB | tc2-04-deeplink.png |
| 2-5 | 非法 tab 回落 | 直开 /uid/my?tab=evil | 回落概览，不报错 | tc2-05-fallback.png |
