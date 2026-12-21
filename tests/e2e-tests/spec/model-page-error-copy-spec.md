# Spec — model-page-error-copy（批准门文档，2026-12-21）

## 0. 范围

两小批：
- **批①（文档）**：`docs/pyexit-remaining-work-2026-12-18.md` 终态盘点补 **#20 uid 同步
  成员 rag tenant_membership 缺行**（同步链欠账），19 条五域 → 20 条六域。
- **批②（代码）**：rag-go v2 信封五码（40001/40101/40301/40401/50001）错误 toast
  文案友好化；未知码零变化。

## 1. 缺陷清单（含取舍）

| 编号 | 缺陷 | 修复方案 | 取舍 |
|---|---|---|---|
| F-MP-01 | rag-go 业务码 toast 渲染「提示 : 40401」不可读（产线用户误读 401） | 两拦截器通用分支接友好文案映射 | 只动通用分支；admin-service 两处 admin-only 面不动（R6 注记） |
| F-MP-02 | description 只显上游英文 message，无原码 | 已知码 description=`<上游 message> (code N)` | 保留原码=诊断不丢真 |
| D-MP-01（欠账） | uid 同步成员在 rag tenant_membership 无行→owner 门拒（F-UI-01 同族） | 批①登记台账（数据修复已于 2026-12-21 止血 3 行） | 同步链实现=另批（本次仅登记） |

## 2. 修复方案要点

- 新增纯函数模块 `src/utils/rag-v2-code-message.ts`：`envelopeCodeTitle` /
  `ragV2CodeDescription`（惰性 i18n.t，运行时语言切换正确；未知码原样）。
- `next-request.ts`（llm-service 实际 toast 面）与 `request.ts`（同形旧拦截器）
  通用分支各改 2 行接该模块；0/100/401/undefined 四既有分支不动。
- locales 三包（zh / zh-traditional / en）message 命名空间新增
  `ragCode40001…ragCode50001`；其余 16 语言包靠 fallbackLng=en 回退（零改动）。
  en 纯净性守卫 `scripts/check-locale-en.mjs` 必须过。
- 台账三处一致性：条目 #20、标题计数、结构判断行。

## 3. 报告与归档路径

- 报告：`tests/e2e-tests/reports/REPORT-model-page-error-copy-2026-12-21.md`
- 截图：`tests/e2e-tests/results/model-page-error-copy/`
- 手册：`docs/model-page-error-copy-manual.md`；调研/大纲/用例在 tests/e2e-tests/{outline,cases}/

## 4. 验收标准

1. jest 全绿（新增 rag-v2-code-message 单测 TC-01~04）+ 前端 tsc + prettier。
2. `node scripts/check-locale-en.mjs` 过。
3. UI 级（S-OV 本地栈）：TC-05 非 owner→友好 toast / TC-06 owner→修改成功；
   若登录通道不可用按 R6 降级注记（jest+发版后产线复核替代）。
4. 台账 TC-07 三处口径一致。

## 5. 部署口径

验证=S-OV 本地栈（真实运行库）；生产发版（agentui v0.8.7 + Jenkins）**不在本批
自动执行范围**，发版窗口另行请示。
