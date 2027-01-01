# 调研 — Chat Session 四项改进(module: chat-session-improvements)

> 日期:2027-01-02;九步步骤 1。分析基线:agentui main=aa989f98(v0.8.30);
> 本地运行库=http://[::1]:9391(vite dev)+ BFF :9390(tsx watch)+ 网关 :8642(debug binary)+ kb/rag/mem 全家桶。
> 对照参考: intellect-webui `static/sessions.js` / `static/ui.js`;ragflow `web/src/pages/next-chats/chat-stream/`。

## 1. 问题谱系与代码定位

| 编号 | 问题 | 根因 | 关键位置 |
|---|---|---|---|
| F-CSI-01 | 新会话无模型选项,发一条报错后才出现 | Sessions「+」走旧 RAG 临时会话语义:随机 temp conversationId + isNew=true,路由 `:id` 不变 → `isGatewayChat=(conversationId\|\|chatId)===chatId` 变 false → gatewayModels query 禁用 + 模型/工作区芯片不传;首条消息走 `setConversation`→旧 RAG `completionUrl` 报错;URL 改回 chatId 后重渲染才恢复 true | `use-select-conversation-list.ts:39-64`;`use-send-chat-message.ts:127,184-220`;`use-chat-url.ts:70-98`;`single-chat-box.tsx:145-160,317-329`;`chat/index.tsx:114,144-146` |
| F-CSI-02 | 流式输出中切菜单/刷新后 agent 输出不在 session | ①流式状态全在组件 Hook(derivedMessages/answer/toolCalls/reader),路由卸载即丢;②刷新后只拉一次 `/messages`,Gateway run 仍在后台执行,assistant 要整段响应结束后才 `append_message` 落库;③BFF `run.started` 被丢弃,前端无 runId;④无 active-run/status/events 代理接口;⑤Gateway session API 不返回 active_run_id;⑥inflight 兜底不设 `_live`、只按 id 去重、isNew=true 跳过、卸载后停止写入 | `use-send-agent-message-with-sse.ts:97-520`;`logic-hooks.ts:505-578`;`use-send-chat-message.ts:339-508`;`use-inflight-state.ts:229-286`;`parse-intellect-enterprise-run-events-sse.ts:241-244`;`bff-agents.ts`;`intellect-enterprise-adapter.ts:111,420` |
| F-CSI-03 | 刷新/重进后消息展示与实时态差异大 | 实时态一个 turn=1 条 assistant(文本+toolCalls+reasoning 聚合);Gateway 历史按 LLM step 持久化 assistant/assistant(tool_calls)/tool 多行;`useFetchSessionManually` 逐行映射 + **人为插空 user 占位消息** → 多个「活动 1 个工具」+ 空用户头像 + 正文被拆开;reasoning 未映射;`startedAt` 秒/毫秒混用;`useMount` 只拉一次;滚动定位脆弱 | `use-chat-request.ts:445-688`;`conversation/mod.rs:2289,3404`;`sessions.rs:1249-1333`;`mod.rs:511-526` |
| F-CSI-04 | 左右 logo 存在 + 聊天区未按要求 80% 居中 | `MessageItem` 恒定渲染 user `brandLogo` / assistant `SvgIcon` 头像;`.messageItemSectionLeft{width:100%}` 无居中列;输入框与消息列各自 `p-5` 未共用列 | `message-item/index.tsx:142-166`;`mixins.less:94-184`;`single-chat-box.tsx:219-291` |

## 2. 参考实现要点

- **intellect-webui**
  - `renderMessages`(static/ui.js:6823):连续 assistant 行归入同一个 `currentAssistantTurn`,不插假 user;工具卡片按 `assistant_msg_idx` 聚合;历史回放可从 `tool_calls` 兜底构造工具卡片(issue #140)。
  - `_mergeInflightTailMessages`(static/sessions.js:1597):按 role+文本内容去重;`loadSession` 用 `session.active_stream_id` 判断是否 reattach。
- **ragflow**
  - `chat-stream/store.ts`:消息列表/isStreaming/AbortController 放模块级 store,注释明确「in-flight stream survives unmounting `/chat/:id` ... navigating away and back re-subscribes」。
  - `chat-stream/turn.ts`+`turn-view.tsx`:实时与历史统一 turn/block 模型。
  - `ChatMessageRow`:消息列独立容器约束宽度,`MessageItem` 无左右头像依赖布局。

## 3. 契约与约束

- StreamChunk 联合类型扩展:新增 `run_started`(v1.5.0 扩展,携带 runId/sessionId),用于前端持久化 runId → 刷新恢复。
- BFF 新增路由(挂 `/api/bff/agents/*`,沿用 authMiddleware):
  - `GET /agents/:agentId/runs/:runId` → `{ runId, status, sessionId? }`
  - `GET /agents/:agentId/runs/:runId/events` → SSE 重连代理
  - `GET /agents/:agentId/sessions/:sessionId/active-run` → `{ active, runId?, status? }`
- 历史消息接口支持 `?limit=` 透传(默认仍 1000,前端可请求 10000 上限)。
- 网关 `MessageResp` 增补 `reasoning_content`/`reasoning` 透传(可选上线,未透传时前端兼容降级)。

## 4. 运行库与环境基线

- 本地前端 vite: `http://[::1]:9391`(注意 IPv6 回环);BFF: `127.0.0.1:9390`(tsx watch 自动热加载);网关: `:8642`(target/debug/intellect-gateway 已运行)。
- 基线测试(2027-01-02):
  - jest 定向(sessions/use-inflight-state/sse-event-dispatcher)= 61 passed
  - bff vitest 定向(bff-agents/run-events-parser)= 101 passed
- 夹具与结果目录:`tests/e2e-tests/fixtures/chat-session-improvements/`、`tests/e2e-tests/results/chat-session-improvements/`。
