# TC-V83-G1 同步器 reconcile 修复行为(vitest)

- 组头:截图目录=无(单测);前置=aistack-sync.test.ts 既有桩;隔离=纯函数级,无外部服务
- 缺陷对应:F-1(runSyncCycle 硬编码 providerExists=true;key 每轮覆盖;enabled 每轮回写)

| # | 目的 | 操作(单测断言) | 预期 |
|---|---|---|---|
| G1-1 | provider 缺失时补建 | deps 桩返回 providers=[] → runSyncCycle | report.createProvider=true;gatewayPut 收到 providers 创建体;随后写 key(label=aistack-sync);模型 PUT 正常 |
| G1-2 | provider 已存在不重写 key | providers 含 aistack → runSyncCycle | createProvider=false;key PUT 次数=0 |
| G1-3 | 新模型 upsert | registry 无该模型 | 该模型 PUT(enabled=true,context_length/supports_vision 随目录) |
| G1-4 | 已存在模型跳过 | registry 已含同名模型 | 该模型 PUT 次数=0(保留手工 enabled 状态);report 记录 skippedExisting |

证据:vitest 输出归档 `results/v083-gateway-sync/G1-vitest.txt`
