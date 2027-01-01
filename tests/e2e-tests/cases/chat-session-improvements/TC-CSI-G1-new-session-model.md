# TC-CSI-G1 新会话创建与模型选项

> 组:chat-session-improvements / G1(P0-1);截图目录:`tests/e2e-tests/results/chat-session-improvements/G1/`
> 前置依赖:本地 BFF :9390 + 网关 :8642 + 前端 vite [::1]:9391;隔离:e2e-csi- 前缀新会话;
> 原生弹窗:无;R6 口径:如浏览器登录态不可用,记 R6 并以单测 + 接口契约实测替代。

| # | 操作(UI/接口) | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 打开 `/chat/<远端已有会话>`,点击会话栏「+」 | 发出 `POST /api/bff/agents/chat/sessions`;URL 变为 `/chat/<新ID>`;标题「新会话」;不请求 `completionUrl` | G1-01-new-session.png |
| 2 | 观察输入框下方芯片 | 立即出现「网关默认」模型芯片与「设置工作区」;无孤立 assistant logo 占位 | G1-02-chips.png |
| 3 | 点击模型芯片 | 弹出「网关默认」+ 可选模型列表(Dropdown),列表来自 `GET /api/bff/agents` | G1-03-model-menu.png |
| 4 | 选择某模型后发送 e2e-csi-首条消息 | Network 命中 `POST /api/bff/agents/chat/completions`(带 model_id),无 RAG `completionUrl` 调用、无报错;回答流式出现 | G1-04-first-send.png |
| 5 | 刷新该新会话 | URL 保持 `/chat/<新ID>`;模型芯片仍显示所选模型(localStorage 恢复);历史消息渲染正常 | G1-05-reload.png |
| 6 | 创建接口失败(mock/断网) | toast 提示,不跳转、无空会话占位 | — |
