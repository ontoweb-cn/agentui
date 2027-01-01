# TC-CSI-G3 历史消息 turn 级归一化

> 组:chat-session-improvements / G3(P1);截图目录:`tests/e2e-tests/results/chat-session-improvements/G3/`
> 夹具:`tests/e2e-tests/fixtures/chat-session-improvements/gateway-history-multi-tool.json`、`gateway-history-edge.json`
> 隔离:纯函数单测 + e2e-csi- 真实多工具会话刷新对照。

| # | 操作 | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 对 multi-tool 夹具执行 `normalizeGatewayHistoryMessages` | 输出 2 条消息(user + 1 assistant);assistant 含完整正文、2 个 toolCalls(按 call_id 绑定结果)、合并 reasoning;无空 user 占位 | 单测输出 |
| 2 | 夹具中 assistant 行含文本+工具调用+多段 assistant 行 | 文本按顺序拼接不丢失;toolCalls 不重复;clarify 工具转 pendingClarify(status 由 tool 结果决定) | 单测输出 |
| 3 | edge 夹具(首条即 assistant、空内容 assistant、无 tool 结果、秒级时间戳、多模态编码 content) | 无崩溃;不伪造 user 提问;时间归一到毫秒;空 assistant 过滤;无 tool 结果不置 running 卡死 | 单测输出 |
| 4 | 真实会话:创建含 2 次以上工具调用的提问,等完成刷新页面 | 页面显示 1 个 user + 1 条 assistant;仅 1 个「活动 N 个工具 已完成」聚合;正文完整;时间每回合 1 处;无空用户头像 | G3-01-history.png |
| 5 | 切换会话再切回 / 重新进入列表会话 | 按 chatId 变化重新加载历史;不被旧会话 conversation 残留覆盖;请求带 limit=10000 | G3-02-reentry.png |
| 6 | 历史含 reasoning 时(Gateway 已透传) | ReasoningPanel 可见可展开;Gateway 未透传时优雅降级不报错 | G3-03-reasoning.png |
