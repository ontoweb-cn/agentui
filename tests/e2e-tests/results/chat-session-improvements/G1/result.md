# G1 执行记录 — 新会话创建与模型选项(F-CSI-01)

- 日期:2027-01-02;R6 现状:本地 PG 5432 无监听、BFF 登录需 imt_token(IdP),浏览器自动化登录不可用 → UI 截图以「单测+运行库源码探针」替代。
- 执行证据:
  - `npx jest src/pages/next-chats/hooks/__tests__/use-is-gateway-chat.test.tsx src/pages/next-chats/chat/sessions.test.tsx` → PASS(见 G5/targeted-jest.txt)
    - 旧 RAG 临时 URL(`?conversationId=temp-abc&isNew=true`)/`/chat/:id` 干净 URL 均判 `isGatewayChat=true`;
    - `createConversationBeforeSendMessage` Gateway 分支直接返回 `targetConversationId=chat-real-1`,`setConversation`(旧 RAG createSession)零调用;
    - Sessions「+」调用 `useCreateGatewaySession`(真实 `POST /agents/chat/sessions`)并导航。
  - 运行库探针(G5/runtime-probes.txt):BFF :9390 已由 tsx watch 加载新路由(`/active-run` 等返回 401 而非 404);vite :9391 提供新模块(`use-is-gateway-chat.ts` 命中 1 处)。
- 缺陷状态:F-CSI-01 → **已修复**(待 UI 登录态补截图,记 R6-1)。
