# G3 执行记录 — 历史消息 turn 级归一化(F-CSI-03)

- 日期:2027-01-02;R6 现状:同 G1。
- 执行证据:
  - `npx jest src/utils/__tests__/gateway-chat-history.test.ts` → PASS(见 G5/targeted-jest.txt)
    - multi-tool 夹具(6 行:user + 2×(assistant tool_calls + tool) + 2 assistant 文本行)归一化为 **2 条**(1 user + 1 assistant);
    - toolCalls=2(call_rag_1 completed + call_mem_1 failed error 识别),结果 JSON 绑定、args 解析、时间戳秒→毫秒;reasoning 合并;无空 user 占位;
    - edge 夹具:首条即 assistant 不伪造 user;空 assistant 过滤;clarify → pendingClarify;孤立 tool 行忽略;非 JSON args 保留;多模态 sentinel 解码;
  - 网关侧 `cargo test -p intellect-gateway --lib message_resp` → 2 passed(见 G5/gateway-cargo-test.txt),`cargo build -p intellect-gateway` 成功(二进制 mtime 更新至 Jan 2 00:50);
  - `useFetchSessionManually` 已移除两处 placeholder 补丁,历史请求带 `?limit=10000`(BFF 路由单测验证 limit/after_seq 透传)。
- 缺陷状态:F-CSI-03 → **已修复**(Gateway 新二进制已构建;本地运行中网关进程未重启以避免影响本地环境,记 R6-2;真实会话刷新截图待环境恢复,记 R6-1)。

## 评审整改回归(2027-01-02 第二轮)

- P2 修复:reconcile 仅与历史末尾 assistant 对账(新增 2 例,防上一回合短文本误匹配);归一化增加 finish_reason 回合边界(无 user 行旧数据多轮不合并,新增 2 例)。
- 复跑:`gateway-chat-history.test.ts` 14 例 PASS;全量 jest 187/1560 PASS。
