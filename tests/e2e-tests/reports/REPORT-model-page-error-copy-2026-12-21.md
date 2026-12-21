# REPORT-model-page-error-copy（九步交付批：错误文案友好化+同步链欠账登记）-2026-12-21

> 九步交付（S-OV 本地栈浏览器实测轨）。范围=①模型页错误 toast 友好化（rag-go v2 五码）
> ②uid 同步成员 tenant_membership 缺行欠账入账 pyexit 台账 #20。用户批准 Spec 后连续执行。

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| 批① 台账 #20 | ✅ pyexit ledger 终态盘点 19 条五域 → **20 条六域**（新「六、身份/租户域」），三处口径一致（TC-07） |
| 批② F-MP-01/02 | ✅ 两拦截器（next-request/request）通用分支接 `rag-v2-code-message` 纯函数模块；五码友好标题+原码保留；未知码零变化 |
| 代码验证 | ✅ jest 1420 全绿（新增 15 断言）+ tsc + eslint + prettier + en 纯净守卫 |
| **UI 级验收（TC-05）** | ✅ 真实 40401（tenants 探活）触发友好 toast：「The target does not exist, or your account is not allowed to operate on it / not found (code 40401)」——DOM 快照留痕 |
| **UI 级验收（TC-06）** | ✅ simon（owner 行修复后）UI 选模型 → PATCH 成功 + "Modified" toast + 字段回填（截图）；产线配置已按 R3 精确恢复原值 |
| 顺带实锤（上批两修复） | ✅ Embedding 下拉=单层 AIStack（嵌套去层）+ Qwen3-Embedding-8B/qwen3-embedding-4b 两模型（类型富化），截图 `TC-fix1-fix3-embedding-tree.png` |

## 2. 用例执行结果

| 用例 | 级别 | 结果 | 说明 |
|---|---|---|---|
| TC-01 五码映射 | jest | ✅ 15/15（含 TC-02/03/04 合并套件） | `src/utils/__tests__/rag-v2-code-message.test.ts` |
| TC-02 未知码零变化 | jest | ✅ | 102/409/-1 维持「提示 : <code>」 |
| TC-03 语言包三包+en 纯净 | jest+守卫 | ✅ | `check-locale-en.mjs` PASS；其余 16 语言 fallbackLng=en |
| TC-04 分支不误伤 | jest | ✅ | 0/100/401/-1 不入映射表（结构守护钉） |
| TC-05 UI 友好文案 | 浏览器 | ✅ | 真实 40401 触发；DOM 快照=results/TC-05-friendly-40401-dom-snapshot.txt；截图时序未中（R6-01） |
| TC-06 UI owner 选模型 | 浏览器 | ✅ | "Modified" toast+回填截图；R3 恢复原值（见 R6-02） |
| TC-07 台账一致性 | 检视 | ✅ | 标题计数/条目/结构判断三处一致 |

## 3. 交付物清单

**代码**（agentui，未提交）：
- `src/utils/rag-v2-code-message.ts`（新，纯函数模块）
- `src/utils/next-request.ts` / `src/utils/request.ts`（通用分支各 2 行接线）
- `src/locales/{zh,zh-traditional,en}.ts`（message 命名空间 5 新键）
- `src/utils/__tests__/rag-v2-code-message.test.ts`（新，15 断言）
- `docs/pyexit-remaining-work-2026-12-18.md`（#20+六域）
- 文档批产物：`docs/model-page-error-copy-manual.md`、`tests/e2e-tests/{outline,spec,cases}/model-page-error-copy*`

**运行数据**（S-OV 本地栈，gitignored，不入库）：`bff/.env`（RAG_GO_RULES→中继+gateway 源块）、`bff/data/harness-backends.json`（ov+能力门）；中继三件（19382/19381/9091）+API 隧道 26444。

## 4. 受限注记（专节）

- **R6-01** TC-05 toast 截图未中：toast 3s 时效与 vite dev 首屏编译竞速，取 DOM 快照文本为证（真实上游 40401 驱动）。
- **R6-02** TC-06 副作用与恢复：UI 选择经中继写产线 0000 租户 embd 默认值（网关形态复合值），已按 R3 以原值精确恢复并 GET 复核（`qwen3-embedding-4b@kb-0000…@GPUStack`）。
- **R6-03** 本地栈两处旧环境债（非本批缺陷）：`RAG_GO_RULES` 指死本地 9382/9381（已改指中继）；ov profile 默认 `modelManagement=false` 屏蔽模型列表查询（已开）。BFF `LLM_BASE` 仅支持 http，网关腿必须走本地中继 9091。
- **R6-04** admin-service.ts 两处 admin-only 面仍为「提示 : <code>」旧形态（spec 取舍：不动）。
- **R6-05** TC-05 原设计「非 owner 成员」不可自建（SSO 生产账号），改用天然 40401 取证（用例文件已修订注记）。
- **R6-06** 并行会话提交 `19b0d1c4`（15:51）在批②执行期间把本批未提交的台账 #20 编辑一并卷入其 docs 提交（内容逐字一致，未丢失）——R6-REC-03「并行会话」教训实录；本批代码部分（src/bff）未被卷入。

## 5. 遗留建议（不阻塞）

- **F-MP-03（P2，建议入台账）**：gateway 源下系统模型设置的写入复合值为网关形态（provider/instance=display_name），而绑定消费面（kb-platform/rag 解析 embd_id）只认 kb 三表实例行——UI 选中的 embedding 默认无法被摄取链解析。需产品拍板：UI 写入时映射回 kb 实例，或 rag 侧解析兼容网关形态。
- 生产发版：本批代码需随 agentui 下一镜像（含上批树去重+类型富化）上线；发版窗口待用户拍板。
- 同步链治本（#20 欠账主体）：kb-app issuance/ensure-shell 给 enterprise tenant 的 admin 建 owner 行，另批。

## 6. 九步闭环声明

S1 调研→S2 手册→S3 双向检视→S4 大纲用例→S5.5 Spec 批准门（用户批准）→S6 修复→S7 审查+本地部署+产物反查→S8 回归全通→S9 报告归档，九步完成；硬约束 R1-R6 全程遵守（R3 清理、R6 如实注记）。
