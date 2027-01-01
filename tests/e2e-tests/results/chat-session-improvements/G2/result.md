# G2 执行记录 — 流式输出跨卸载/刷新恢复(F-CSI-02)

- 日期:2027-01-02;R6 现状:同 G1(无本地 DB/登录态,真实 HTTP 流式 UI 走查受限)。
- 执行证据:
  - `npx jest src/pages/next-chats/chat-stream/__tests__/store-and-merge.test.ts src/pages/next-chats/chat-stream/__tests__/runner.test.ts src/hooks/__tests__/use-inflight-state.test.ts` → PASS(见 G5/targeted-jest.txt)
    - 模块级 store:订阅/更新/reset/abort/active-run id 存取;
    - runner:run_started → sessionStorage runId → 工具/正文/usage/终态全写入 store;流完成后状态仍可被重挂读取;
    - overlay 合并:占位原地更新、历史只到 user 时追加 live assistant、toolCalls 按 id 合并、审批清空、错误覆盖;
    - recoverGatewayRun:active-run=false 不请求后续;active-run=true → status → events 三次请求并消费到 completed;failed → error 态;404/idle/streaming 分支;
    - inflight:role+内容去重(乐观 uuid vs 服务端 DB id)。
  - 单测覆盖 BFF 侧:`bff-agents.test.ts` 新增 run_started 序列化、active-run/status/events 路由、messages limit 透传;`intellect-enterprise-adapter.test.ts` 新增 sendMessage 首 chunk=run_started、getRunStatus/getActiveRun/resumeRunEvents/getSessionMessages;全量 BFF 115 文件/1882 用例 PASS。
  - 运行库探针:新路由 401(auth gate 注册成功);vite 提供 chat-stream/store.ts(200,13 处 GatewayStreamState 标记)。
- 缺陷状态:F-CSI-02 → **已修复**(核心逻辑与接口契约验证通过;真实浏览器录制/截图待环境恢复,记 R6-1)。

## 评审整改回归(2027-01-02 第二轮)

- P1 修复:`recoverGatewayRun` 新增 `onTerminal` 回调(终态/404 显式触发上层重拉历史)+ 3 例测试;
- P2 修复:恢复/重连 ownership 守卫 + catch guard;inflight 内容去重仅比对列表末尾(新增 2 例);`SelectedTextReply` 移出 `container-type` 包装层;
- 复跑:定向 jest 7 套件/110 例 PASS;全量 jest 187/1560 PASS;tsc/eslint/build PASS。
