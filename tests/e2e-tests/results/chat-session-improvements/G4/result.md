# G4 执行记录 — 消息区去头像与 80% 居中列(F-CSI-04)

- 日期:2027-01-02;R6 现状:同 G1(截图待环境恢复)。
- 执行证据:
  - 代码审查:`SingleChatBox` 消息列表 `MessageItem` 增加 `visibleAvatar={false}`(聊天主页去掉左右头像;分享页/widget 默认不变);
  - `single-chat-box.module.less`:`container-type: inline-size` + `.contentColumn`(默认 100%,`@container (min-width: 1024px)` → 80% 居中);消息列与 `NextMessageInput` 共用同一 class;p-5 提供窄屏左右留白;
  - 运行库 served 源码探针(vite :9391):`single-chat-box.tsx` 返回 `visibleAvatar: false` 且命中 `single-chat-box.module.less`、`reconcileGatewayStreamWithHistory`、`onRefreshConversation` 标记(5 处);`visibleAvatar={false}` 0 处为 JSX 转换后形态(实际为 `visibleAvatar: false`)。
  - `npm run build` 成功(生产 bundle 含改动),jest 全量 187 套件/1551 用例 PASS。
- 缺陷状态:F-CSI-04 → **已修复**(视觉截图待登录环境,记 R6-1)。
