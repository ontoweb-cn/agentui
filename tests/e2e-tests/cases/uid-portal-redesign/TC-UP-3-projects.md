# TC-UP-3 我的项目内联（R4）

> 截图目录：`results/uid-portal-redesign/2026-12-10/tc3/`
> 前置：/uid/my?tab=projects；隔离：只读（不执行加入/管理写操作）

| # | 目的 | 操作 | 预期结果 | 截图 |
|---|---|---|---|---|
| 3-1 | 内联列表渲染 | 打开 projects TAB | 项目列表内联展示（不再跳 /dev/projects）；每行带 我管理/已加入 徽章（role_code 驱动） | tc3-01-inline-list.png |
| 3-2 | 计数一致性 | 对照概览卡「我的项目」数字 | 列表行数与计数一致 | tc3-02-count-match.png |
| 3-3 | 详情跳转可达 | 点某项目「查看详情」 | 到达开发专区项目详情页（目标页断言），返回后 TAB 保持 | tc3-03-detail.png |
| 3-4 | 空态 | （若 simon 无项目关系则顺带验证） | 「尚未加入任何项目」+ 指引；否则 R6 注记跳过 | tc3-04-empty.png |
