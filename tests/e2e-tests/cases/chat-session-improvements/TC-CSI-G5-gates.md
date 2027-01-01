# TC-CSI-G5 门禁与回归

> 组:chat-session-improvements / G5;结果目录:`tests/e2e-tests/results/chat-session-improvements/G5/`

| # | 命令 | 预期结果 |
|---|---|---|
| 1 | `npx jest <新增+受影响聊天测试> --silent` | 全绿(含 G3 归一化、G1 会话、G2 store/overlay) |
| 2 | `cd bff && npx vitest run <新增+受影响> --silent` | 全绿(run_started 序列化、新路由、adapter 方法、解析器) |
| 3 | `npm run type-check` 与 `cd bff && npm run type-check` | 零错误 |
| 4 | `npm run build` 与 `cd bff && npm run build` | 成功 |
| 5 | 全量 jest + 全量 bff vitest | 通过(若有既有失败,逐条记录归属并核基线) |
| 6 | 本地运行库生效反查:9391 served bundle/源码含新标记;9390 BFF 进程为最新(新路由可达) | 新代码已生效 |
| 7 | 网关 reasoning 字段(若改 Rust):本地服务健康、单测 | 通过或记 R6 |
