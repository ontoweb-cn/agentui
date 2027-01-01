# Spec — Chat Session 四项改进(module: chat-session-improvements)

> 日期:2027-01-02;步骤 5→6 批准门:用户已明确指令「按 P0→P2 顺序直接落地代码与测试」,视为预授权,
> 不阻塞实施与回归。缺陷编号沿用调研 F-CSI-01~04。

## 1. 缺陷清单(步骤 5 基线)

| 编号 | 严重度 | 现象 | 根因 | 修复范围 |
|---|---|---|---|---|
| F-CSI-01 | P0 | 新会话无模型选项;首条报错后才出现 | Sessions「+」走 RAG 临时会话;isGatewayChat URL 字符串判定 | agentui:`sessions.tsx`/`use-select-conversation-list.ts`/`use-chat-url.ts`/`use-send-chat-message.ts`/统一 hook |
| F-CSI-02 | P0 | 切菜单/刷新后 agent 输出丢失 | 流式状态随组件销毁;无 runId/active-run 恢复;inflight 缺陷 | agentui:模块级 stream store + 恢复;BFF:run_id 透传 + active-run/status/events 路由;gateway 可选(见下) |
| F-CSI-03 | P1 | 刷新后展示与实时态差异大 | 历史按行映射+placeholder user 补丁;reasoning 缺失 | agentui:turn 级归一化纯函数 + 删补丁;gateway MessageResp 可选增补 |
| F-CSI-04 | P2 | 左右 logo + 未 80% 居中 | 头像恒渲染;无列容器 | agentui:visibleAvatar=false + 容器查询列 + 对齐输入框 |

## 2. 修复方案(含取舍)

1. **P0-1 新会话**:`useCreateChat` 返回 session id;Sessions「+」直接 `createGatewayChat` 后 `navigate('/chat/<id>')`;
   新增 `useIsGatewayChat()`(路由 `:id` 存在即为 Gateway 会话),替换 5 处分散 URL 比较;`createConversationBeforeSendMessage` Gateway 分支直接复用 chatId;
   `chat/index.tsx` 按 `chatId` 变化重新加载会话(替换 useMount),切换会话不 abort 后台流。
2. **P0-2 流式生存**:
   - 新建模块级 `chat-stream/store.ts`(useSyncExternalStore,零新依赖)+ `runner.ts`(fetch/SSE reader 循环与事件处理移至模块层),
     `useSendAgentMessageWithSse` 变薄壳订阅 store;卸载不中断流。
   - BFF 增补 `run_started` chunk(`StreamChunk` v1.5.0 扩展)+ 三条恢复路由 + adapter `getActiveRun/getRunStatus/resumeRunEvents`;
     新增 `GET /agents/:agentId/sessions/:sessionId/messages?limit=` 透传。
   - 前端收到 run_started 写 `sessionStorage agentui_active_run_<chatId>`;挂载时通过 runId→`/runs/:runId` 或 `/active-run` 恢复,
     订阅 `/runs/:runId/events` 直到终态,完成/失败后重新拉取历史并清理。
   - `handleConversationCardClick` 不再 abort 流;显式「停止生成」仍调 BFF `/stop` + store abort。
   - 修 inflight:live 消息 `_live:true`、role+content 去重、Gateway 不受 isNew=true 跳过。
3. **P1 历史归一化**:新增纯函数 `normalizeGatewayHistoryMessages`:
   同一 user 回合内所有 assistant 行合并为 1 条 assistant(文本按序拼接、tool_calls 合并并绑定 tool 行结果、reasoning 合并、
   clarify 特判),删除两处 placeholder 补丁;`startedAt` 秒→毫秒;历史请求 `limit=10000`。
   Gateway `MessageResp` 增补 `reasoning_content`/`reasoning`(受仓库与构建约束,若本地 gateway 可重编译则同步验证,否则记 R6)。
4. **P2 布局**:SingleChatBox 消息区 `visibleAvatar={false}`;section 设 `container-type:inline-size`,
   新增内容列 class:默认 `width:100%`(保留 p-5 留白),容器 ≥1024px 时 `width:80%; margin-inline:auto`,
   消息列与 NextMessageInput 共用该列。

## 3. 验收门禁

1. 新增单测:归一化(多工具回合/边界/无占位)、stream store(跨卸载存活/状态机)、live overlay 合并、新会话与 isGatewayChat 行为、BFF 新路由与解析器测试;全绿。
2. `npm run type-check` 与 `cd bff && npm run type-check` 零错误;`npm run build` 与 bff build 成功。
3. 既有回归:jest 全量、bff vitest 全量通过。
4. 本地运行库(vite 9391 / BFF 9390 / 网关 8642)存活与新代码生效反查(服务 bundle/进程)。
5. 报告 `tests/e2e-tests/reports/REPORT-chat-session-improvements-2027-01-02.md`;受限注记如实登记。

## 4. 受限与取舍

- Gateway Rust 改动(reasoning 字段)需要重编/重启本地网关才可实测;若无法在不影响本地其他会话的前提下重启,则记 R6 注记并以「字段存在即映射、缺失即降级」单测覆盖。
- BFF `sessionRuns` 为内存映射,极端情况下 BFF 重启后 `active-run` 可能返回 false;前端优先使用 sessionStorage 的 runId 直查 `/runs/:runId` 作为鲁棒路径。
- 浏览器自动化登录若被本机认证态阻挡,按 R6 记现状,UI 走查以网络接口实测 + 单测/构建反查替代并说明。

## 5. 执行与关闭记录(步骤 5/8)

| 缺陷 | 修复文件 | 验证证据 | 状态 |
|---|---|---|---|
| F-CSI-01 | `use-is-gateway-chat.ts`;`use-chat-url.ts`;`sessions.tsx`;`use-select-conversation-list.ts`;`use-chat-request.ts`(useCreateGatewaySession);`chat/index.tsx`(chatId effect);`use-send-chat-message.ts` | `use-is-gateway-chat.test.tsx` + `sessions.test.tsx` PASS;bff 路由可达探针 401(已注册) | 已修复 |
| F-CSI-02 | `chat-stream/store.ts`;`chat-stream/runner.ts`;`chat-stream/message-merge.ts`;`use-send-agent-message-with-sse.ts`;`use-send-chat-message.ts`;`use-inflight-state.ts`;`use-click-card.ts`;`single-chat-box.tsx`;BFF `bff-agents.ts`;`intellect-enterprise-adapter.ts`;`adapter.ts`;`stream.ts`;`api.ts`;`sse-event-dispatcher.ts` | `store-and-merge.test.ts` + `runner.test.ts` + `use-inflight-state.test.ts` PASS;bff `bff-agents.test.ts` + adapter 测试 PASS;全量 BFF 115 文件/1882 用例 PASS | 已修复(UI 走查 R6-1) |
| F-CSI-03 | `src/utils/gateway-chat-history.ts`;`use-chat-request.ts`;网关 `mod.rs`/`sessions.rs`/`conversation.rs`(MessageResp reasoning) | `gateway-chat-history.test.ts` PASS(两夹具);`cargo test message_resp` 2 passed;`cargo build` 成功 | 已修复(R6-2 运行中网关未重启) |
| F-CSI-04 | `single-chat-box.tsx`;`single-chat-box.module.less` | served 源码标记探针;type-check/build/jest 全量通过 | 已修复(R6-1 截图待补) |

全量门禁(2027-01-02 复跑后):
- jest:187 suites / 1560 tests passed(G5/full-jest.txt)
- bff vitest:115 files / 1882 tests passed(G5/full-bff-vitest.txt)
- tsc(frontend/bff)零错误;frontend build、bff build 成功;eslint 改动文件零错误
- 网关:`cargo check` 通过、`cargo test --lib message_resp` 2 passed、`cargo build -p intellect-gateway` 成功

## 6. 评审整改(2027-01-02 二轮)

评审报告:`REVIEW-chat-session-improvements-2027-01-02.md`;评审结论 P0=0 / P1=2 / P2=8 / P3=6,全部 P1/P2 已修(详见评审报告 §6):
- SEC-CSI-01 成员隔离 sessionRuns;SEC-CSI-02 企业版成员身份 fail-closed 中间件;SEC-CSI-03 run 读归属校验 + run_started 登记 + markRunCompleted;SEC-CSI-04 SSE reader.cancel + AbortSignal;SEC-CSI-05 路径参数编码 + runId 格式校验;SEC-CSI-06 多副本说明入手册 §6;
- QA-CSI-01 历史加载请求序号;QA-CSI-02 恢复终态/失败 onTerminal 刷新;QA-CSI-03 run_started 写存储守卫;QA-CSI-04 非 2xx 错误态+toast/去 clone;QA-CSI-05 inflight 时序与历史 reconcile 顺序;QA-CSI-06 错误 overlay 归属;QA-CSI-07 clarifyId/无 finish_reason 边界;QA-CSI-08 删死代码;QA-CSI-09 store LRU 上限/空 key;QA-CSI-10 补测;QA-CSI-11 既有 rustfmt 漂移记录不处置。

整改后门禁:前端全量 jest 188 suites/1578 tests;BFF 全量 vitest 116 files/1903 tests;双 tsc、eslint、prettier、前后端 build 全通过;Rust 本轮无改动。
