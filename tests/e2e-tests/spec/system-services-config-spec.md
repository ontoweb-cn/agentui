# Spec：系统服务配置中心 P0+P1 实施（提请批准）

- 日期：2026-12-09
- 状态：**待用户批准**（九步交付批准门，位于步骤 5/6 之间）
- 方案：[docs/system-services-config-center-design.md](../../../docs/system-services-config-center-design.md) v0.2（评审后修订版）
- 调研：[outline/system-services-config-research.md](../outline/system-services-config-research.md)
- 用例：[outline/system-services-config.md](../outline/system-services-config.md)（TC-SSC-1~5）

---

## 1. 实施范围与目标

| 项 | 内容 |
|---|---|
| P0 | 服务卡「运行时状态」只读段（纯前端静态依赖映射）；`/system` 模型专区灰态+缺失原因；依赖明细仅 canWrite 渲染 |
| P1 | aistack API Key vault 落盘 + runtimeParams（env 未设时接管）+ 解析层接入 features/代理 + 保存后失效三件套 + 保存/启用探测门（422/force）+ revision 乐观锁（409）+ valueSource 徽章 |

## 2. 决策点采纳（按方案 §11 建议值，用户未另行拍板即按此实施）

| 决策 | 采纳值 |
|---|---|
| D1 | aistack Key 走 A（vault 化）；其余按 §15.3 矩阵 |
| D2/D3 | env 显式优先 + 来源徽章全员可见（判定清单=§15.2） |
| D4 | uid 仅状态提示（P1 不做 uid vault） |
| D5-D7 | 不涉及本次（P3 范围）/ kb 全局单份维持现状 |
| D8 | 失效内联触发，范围=features 缓存+kgProbeFailed+uid 断言缓存 |
| D9 | 探测门失败可 force，审计标注 unverified |

## 3. 文件改动清单（预计）

**后端（BFF）**
- `bff/src/services/system-services-store.ts`：+runtimeParams/secretRef/revision 字段与校验；update 乐观锁
- `bff/src/services/system-services-resolve.ts`（新增）：解析层（UI 值→env 兜底→默认；§15.2 显式判定）
- `bff/src/routes/system-services.ts`：PUT 扩展（409/422/force/探测门/值校验）；GET 扩展（valueSource/runtimeDeps）；tokenVault 注入
- `bff/src/services/features.ts`：aistack 分支走解析层；导出内部 `resetFeaturesCache()`
- `bff/src/services/aistack-config.ts`：env 未设时读解析层
- `bff/src/index.ts`：tokenVault 注入 systemServicesRoutes
- `bff/src/services/system-services-audit.ts`：审计扩字段（changedFields/valueSource/unverified，不含值）
- 单测：`system-services.test.ts`、`features.test.ts` 扩展（409/422/force/校验/翻转/失效三件套）

**前端**
- `src/services/system-services.ts`：类型与 payload 扩展；409/422 错误分类
- `src/ee/features/applications/pages/system-services.tsx`：运行时状态段、凭据区（aistack）、来源徽章、409/422 提示
- 依赖映射常量（新增，P0 数据源）
- `src/ee/features/system/landing.tsx` + `zones.ts`：灰态专区卡
- locales zh/en：新词条（R9）

## 4. 验收口径（步骤 8 回归标准）

| 全测 | 受限（R6 注记） | 不测 |
|---|---|---|
| TC-SSC-1~5 全部；A1/A2/A3/A4/A5/A6/A8/A9/A11；BFF 单测全绿；前端 jest 全绿 | A7（uid 断言失效：无 uid 凭据，代码级单测替代+受限注记） | A10（kid 轮换，P4 范围外） |

## 5. 报告与归档路径

- 执行记录/截图：`tests/e2e-tests/results/system-services-config/2026-12-09/`
- 交付报告：`tests/e2e-tests/reports/REPORT-system-services-config-2026-12-09.md`
- 手册：`docs/system-services-config-manual.md`（已就位）；终检时回写旧手册指引（调研 §7-C1）

## 6. 风险与回退

- 全部改动「无 UI 值=现状行为」（A11 硬验收）；现网零影响；
- 回退：git revert 实施提交即可（无数据迁移；vault 条目独立存在不阻碍回退）。
