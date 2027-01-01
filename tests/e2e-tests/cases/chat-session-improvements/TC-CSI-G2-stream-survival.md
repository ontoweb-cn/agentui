# TC-CSI-G2 流式输出跨卸载/刷新恢复

> 组:chat-session-improvements / G2(P0-2);截图目录:`tests/e2e-tests/results/chat-session-improvements/G2/`
> 前置依赖:同 G1;隔离:e2e-csi- 前缀会话;R6 口径:真实长耗时回答可用慢模型/多工具问题构造。

| # | 操作(UI/接口) | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 发送需较长时间/多工具的问题,进入流式后立刻切到其他一级菜单(如任务/知识),3-5s 后返回同一 `/chat/:id` | 返回即见实时输出且持续增长;工具活动/思考/正文与不离开一致;结束并自动刷新为服务端历史,无重复消息 | G2-01-menu-switch.png |
| 2 | 流式中刷新浏览器(或新开标签打开同一 URL) | 自动识别活跃 run(`/runs/:runId` 或 `/active-run`),显示恢复中/继续流式;终态后完整回答出现在该 session;无重复 | G2-02-refresh-recover.png |
| 3 | 流式中切到另一会话再切回原会话 | 原会话流继续在后台;切回显示实时内容(或终态完整历史),不被旧快照覆盖 | G2-03-chat-switch.png |
| 4 | 流式中点击「停止生成」 | 调用 BFF `/stop`;本地立即停止;刷新后不残留永久 loading;可再次发送 | G2-04-stop.png |
| 5 | run 失败/取消后恢复(接口 mock status=failed/cancelled 或真实错误) | 恢复流程结束不无限 loading;给出错误/已停止态;可重试 | — |
| 6 | 生成期间回车/点击发送 | 被禁用/拦截,不并发产生第二个 run | — |
| 7 | 单测:store 跨卸载保活/恢复状态机 | 卸载后 reader 仍写入 store;remount 读取 snapshot;终态清理 runId | 单测输出 |
