# TC-UP-4 访问与边界（R1）

> 截图目录：`results/uid-portal-redesign/2026-12-10/tc4/`
> 前置：生产环境；未绑定态无法真实构造（simon 已绑定）→ 单测承载

| # | 目的 | 操作 | 预期结果 | 截图 |
|---|---|---|---|---|
| 4-1 | 旧路径 302 | 直开 /uid/my/memberships、/uid/my/invitations、/uid/profile | 各自 302 → /uid/my?tab=memberships|invitations|profile，内容正确渲染（目标页断言） | tc4-01-legacy-302.png |
| 4-2 | 未开通态（单测承载） | jest：UidScope me.bound=false | 友好「尚未开通门户身份」态而非裸错误 | —（组件测试） |
| 4-3 | 401 会话失效回归 | 单测：/api/me 401 | 会话失效态，无重查死循环（既有行为不变） | —（组件测试） |
