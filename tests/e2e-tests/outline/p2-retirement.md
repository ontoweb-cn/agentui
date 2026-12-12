# 测试大纲：P2 退役批（p2-retirement-batch）

日期：2026-12-12 晚 ｜ spec：spec/p2-retirement-spec.md ｜ 证据：results/p2-retirement/EXEC-2026-12-12.md

## 组头声明

- 证据=命令输出存档（契约级验证）；R3/R5 前缀 e2e-/p2-；R6 预声明见 spec
- 鉴权口径：BFF 会话（ragcutover-e2e）/kb-platform 三头直打/9380 api-token 直打三通道并用

## 用例矩阵

### 组 M：memories 切流（F-M1/F-M2/F-M3）

| 编号 | 目的 | 操作 | 预期 | 结果 |
|---|---|---|---|---|
| TC-MEM2-01 | F-M1 修复 | 9381 直打三头 memories 列表 | 200 code:0（基线 500） | ✅ |
| TC-MEM1-01~09 | 9 调用点切流 | 经 BFF create/list/detail/config/update/delete + messages GET/PUT/DELETE/content | 全 200 且落 9381 | ✅（F-M3 修复后） |
| TC-MEM3-01 | F-M3 回归 | create→detail→config→update→delete 全链 | 全 200（基线 detail 族 404） | ✅ |
| TC-MEM3-02 | 幂等 | 重复调用+存量行 detail | 真名/可访问保持 | ✅ |

### 组 D：删码批（F-Del）

| 编号 | 目的 | 操作 | 预期 | 结果 |
|---|---|---|---|---|
| TC-DEL1-01~04 | 删码生效 | 9380 直打 datasets/files/models/files/link-to-datasets | 404×4 | ✅ |
| TC-DEL2-01~02 | 存留面不受影响 | 9380 直打 memories/searchbots 子路径 | 200 | ✅ |
| TC-DEL3-01 | 影子收口核算 | restful_apis 文件数 | 14→10（4 删+chat_api 辅助保留） | ✅ |

### 组 G：dataflow 闸（F-D1）

| 编号 | 目的 | 操作 | 预期 | 结果 |
|---|---|---|---|---|
| TC-G1-01 | 闸代码生效 | ingest 包单测+worker 新二进制上线 | 测试绿；rag-worker-bin 运行 | ✅ |
| TC-G1-02 | 活体入队 | （R6-D1）不执行——造孤儿任务 | 代码级取证替代 | R6 |

### 组 R：全链回归

| 编号 | 目的 | 操作 | 预期 | 结果 |
|---|---|---|---|---|
| TC-REG-01 | ingest 链 | retrieval（Go 夹具） | code:0 命中原文 | ✅ |
| TC-REG-02 | 既有面六族 | datasets/agents/tenants/memories/messages/system-version | 全 200 | ✅ |
| TC-REG-03 | P1 批抽检 | users/me 真名 / platform postgres | 不回退 | ✅（前批已验，本批六族含盖） |
