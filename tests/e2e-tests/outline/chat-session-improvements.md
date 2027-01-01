# 测试大纲 — Chat Session 四项改进(module: chat-session-improvements)

关联调研:`chat-session-improvements-research.md`;手册:`docs/chat-session-improvements-manual.md`;
spec:`../spec/chat-session-improvements-spec.md`。

## 1. 手册 ↔ 代码双向检视(步骤 3)

| 手册条目 | 代码依据 | 检视结论 |
|---|---|---|
| §1 新建会话立即建 Gateway session + 跳转 | `sessions.tsx` 新按钮回调 → `useCreateChat`(createGatewayChat) → `navigateToChat(id)` | **差异 D-1**:现实现为 `addTemporaryConversation()` 随机 tempId+isNew,路由不变 → 按本批修复 |
| §1 首条消息不报错且带模型 | `createConversationBeforeSendMessage` + `sendMessage` 分支 | **差异 D-2**:现实现临时会话下 isGatewayChat=false 走 RAG completionUrl → 本批修复 |
| §1 模型/工作区芯片立即显示 | `single-chat-box.tsx` `isGatewayChat && onSelectedModelChange` | **差异 D-3**:isGatewayChat 依赖 URL 字符串比较,统一为路由判定 → 本批修复 |
| §2 消息区无左右头像 | `MessageItem` `visibleAvatar` | **差异 D-4**:SingleChatBox 未传 false → 本批修复 |
| §2 宽屏 80% 居中列、窄屏留白 | `single-chat-box.tsx` 容器 | **差异 D-5**:现无统一列容器 → 本批修复(CSS 容器查询) |
| §3 切菜单/刷新输出不丢 | 模块级 stream store + active-run 恢复(BFF 新增接口) | **差异 D-6**:现状态在组件 Hook、无 runId/active-run → 本批修复 |
| §4 历史按 turn 聚合、无占位消息、无重复时间 | `useFetchSessionManually` | **差异 D-7**:现逐行映射+placeholder 补丁 → 本批修复(纯函数归一化) |
| §4 reasoning 历史可见 | Gateway MessageResp / 归一化映射 | **差异 D-8**:Gateway 未透传 reasoning 字段 → 本批增补(无字段时降级) |
| §4 长会话窗口不截断报错 | `/messages?limit=` 透传 | **差异 D-9**:现固定默认 1000 且前端不传 limit → 本批支持透传并请求上限 |
| §5 模型选择刷新保留 | `localStorage chat_model_<chatId>` | 已实现,回归覆盖 |

## 2. 范围与五轴

| 轴 | 覆盖 |
|---|---|
| 正常 | 新会话流(创建→芯片→首条→多轮);流式切菜单返回;刷新恢复;历史多工具回合归一化;宽屏 80% 布局 |
| 边界 | 空会话;超长工具回合;历史首条非 user;无人为占位;窗口窄/右侧面板打开宽度突破 80%;并发「+」点击;同 turn 多 assistant 段合并 |
| 错误 | 创建会话失败;active-run 终态 failed/cancelled;恢复接口 404;SSE 断流;离线 |
| 联动 | Sessions 侧栏、模型芯片、工作区芯片、ChatSettings/Workspace 右侧面板、任务列表入口 |
| 回归 | BFF bff-agents 全套、jest 相关套件、双 type-check、本地构建 |

## 3. 用例分组与执行口径

- **G1(P0-1 新会话/模型)**:TC-CSI-G1-01 ~ 03
- **G2(P0-2 流式生存/恢复)**:TC-CSI-G2-01 ~ 04
- **G3(P1 历史归一化)**:TC-CSI-G3-01 ~ 04
- **G4(P2 布局)**:TC-CSI-G4-01 ~ 02
- **G5(门禁/回归)**:TC-CSI-G5-01 ~ 03

隔离:用例数据统一 `e2e-csi-` 前缀;UI 走查使用本地运行库(`http://[::1]:9391`,BFF :9390,网关 :8642),
浏览器自动化/local 服务不可用项记 R6 受限注记并给出替代证据(单测+代码/接口实测)。
