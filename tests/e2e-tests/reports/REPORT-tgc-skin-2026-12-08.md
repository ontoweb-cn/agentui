# REPORT · tgc 皮肤（sanzhi 设计包 P0）

> 模块：`tgc-skin` · 日期：2026-12-08 · 九步交付法
> 调研 [outline/tgc-skin-research.md](../outline/tgc-skin-research.md) · 大纲 [outline/tgc-skin.md](../outline/tgc-skin.md) · 方案 [spec/tgc-skin-spec.md](../spec/tgc-skin-spec.md)
> 证据目录：`tests/e2e-tests/results/tgc-skin/`

---

## 1. 结论摘要

| 缺陷 | 修复 | 验收证据 |
|---|---|---|
| F-01 宿主无 `tgc` 皮肤（CSS/注册/引用三处缺失） | 新增 `src/skins/tgc.css`、manifest 注册、`index.ts` 静态 import | `check-skins` → `4 套皮肤(3 套自定义 CSS)通过校验`（`results/tgc-skin/01-regression.txt`） |
| F-02 品牌实例未默认启用专属皮肤 | `resolveDefaultSkin(isBranded)` + `app.tsx` 传 `defaultSkin` | jest「品牌实例无历史选择时默认 tgc」等 3 例（`results/tgc-skin/03-jest.txt`） |
| F-03 无皮肤自动化护栏 | 新增 `src/skins/__tests__/tgc-skin.test.tsx`（10 例）+ `skin-menu` 用例由 3 套改为 4 套并断言 TGC 卡片 | 40/40 通过；全量 1202/1202 通过（`results/tgc-skin/06-jest-full.txt`） |
| F-04 手册「平滑过渡」与实现不符 | 修订手册为「立即生效」并记录差距 | `docs/tgc-skin-manual.md` §3 |
| F-05 手册「首行显示皮肤名」不准 | 修订为入口 title/aria-label + 选中卡片 | `docs/tgc-skin-manual.md` §2 |

结论：**P0 达成**。tgc 品牌实例首次访问默认落到 `data-skin='tgc'`，浅色为纸感底 + 标准绿，深色为深翠 + 提亮绿；非品牌实例行为不变。

## 2. 用例执行结果

| 组 | 例数 | 结果 | 说明 |
|---|---|---|---|
| TC-TGC-01 静态门禁与结构 | 5 | PASS | 12 个断言点全过；`check-skins` 覆盖两段齐全、`:not(.dark)`、L1 全量、格式、死键、品牌镜像、palette 一致 |
| TC-TGC-02 构建与产物 | 4 | PASS | `VITE_BRAND=tgc` 构建 3m33s 成功；产物含 `data-skin=tgc` 选择器与 `#faf9f6`/`#0c1f15`；非品牌构建同样内置皮肤；title 分支正确（`AI中台` / `INTELLECT`） |
| TC-TGC-03 运行时 DOM 与持久化 | 7 | PASS | jsdom 渲染真实 Provider：默认值、历史优先、切换落盘、深色共存、预览还原、非法 id 忽略 |
| TC-TGC-04 配色可读性 | 3 | PASS | 11 项对比度全达标（正文 13.68:1 / 次文 5.16:1 / 主色 5.38:1 / 深色主色 9.56:1 / 描边 1.26:1、1.74:1） |
| TC-TGC-05 既有功能回归 | 2 | PASS | `type-check` 全链路通过（color tokens 基线 298 未新增、skins 4 套、providers 14）；全量 jest 132 套件 / 1202 例通过；eslint 0 error |

补充证据：`npx vite preview` 起真实静态服务，`GET /` 与 `GET /assets/css/theme-provider-*.css` 均 200，served CSS 内含 tgc 选择器与两套底色（`results/tgc-skin/05-served.txt`）。

## 3. 交付物清单

| 类型 | 路径 |
|---|---|
| 皮肤样式（新增） | `src/skins/tgc.css` |
| 皮肤注册 | `src/skins/manifest.json`（`tgc` 条目，palette 明暗四色） |
| 皮肤装配 | `src/skins/index.ts`（静态 import、`TGC_SKIN_ID`、`resolveDefaultSkin`） |
| 默认皮肤接线 | `src/app.tsx`（`defaultSkin={resolveDefaultSkin(isBranded)}`） |
| 单测（新增） | `src/skins/__tests__/tgc-skin.test.tsx`（10 例） |
| 单测（修订） | `src/layouts/components/__tests__/skin-menu.test.tsx`（3→4 套 + TGC 卡片断言） |
| 门禁白名单 | `scripts/check-color-tokens.mjs`（新增 `src/skins/__tests__/`，理由是色板断言需逐字比对 hex） |
| 用户手册 | `docs/tgc-skin-manual.md` |
| 测试资产 | `tests/e2e-tests/{outline,cases,fixtures,spec,results,reports}/…`（本模块全部产物） |

## 4. 受限注记（R6）

| # | 受限项 | 原因 | 替代证明 | 影响 |
|---|---|---|---|---|
| L-1 | 真实 UI 目视验收**未执行** | 本机无任何浏览器；尝试拉取本地 Chromium（headless shell）完成验收，用户在安装过程中决定**放弃目视验收**（2026-12-08，明确指示） | 构建产物 HTTP 反查（served CSS）+ jsdom 真实组件树断言 + WCAG 对比度计算 | 颜色观感、局部残留旧色、深色态细节未经人眼确认；**发布前建议由使用方在浏览器中打开一次皮肤菜单自行确认** |
| L-2 | 未部署到集群 tgc 实例 | 本轮未提版本号、未触发 Jenkins/ArgoCD | 用 `vite preview` 提供真实 served 产物验证 | 发布后需按 `tgc-aihub-web/docs/tgc-deployment-chain.md` 复核 |
| L-3 | 未验证「整页过渡」 | 现状无全局 transition（非本轮范围） | 手册已按实际行为修订 | 设计包原则二的完整落地留 P1 |
| L-4 | 未验证 px 级版面（字级/圆角/金色） | P0 只覆盖 L1 配色 | — | 属 P1 范围 |
| L-5 | 首次构建因 Node 堆不足 OOM | 本机 9GB 内存，默认堆不足以完成 vite 构建 | 以 `NODE_OPTIONS=--max-old-space-size=4096` 重跑成功 | 本机复跑构建需带该环境变量 |

## 5. 遗留建议（不阻塞）

1. **P1 排版语汇**：圆角 `6/10/0`、字级与字距、金色语义 token；需扩 `check-skins.mjs` 白名单与 `check-color-tokens.mjs` 白名单。
2. **P1 整页过渡**：设计包要求「一切切换 ≥ 淡入淡出」，当前换肤瞬时；建议限定 `background-color/color/border-color` 的 180–240ms 过渡并做视觉回归。
3. **P2 逐屏改版**：按 `patterns/login.md`、`chat.md`、`companion-hub.md` 推进。
4. **字体**：设计包未附 woff2，宋体标题若启用需另做子集化。
5. **存量用户**：`localStorage['intellect-ui-theme-skin']` 已有值的浏览器不会自动切到 `tgc`；如需强制统一，需换 storageKey（会导致所有用户重置偏好，需产品确认）。
6. **提交**：本轮未提交。按项目约束应走 Gitee 分支 + PR（agentui 仓），PR 合并后再发版。

## 6. 九步闭环声明

| 步 | 状态 |
|---|---|
| 1 调研 | ✅ `outline/tgc-skin-research.md`（组件树、校验链、L1 清单、运行环境） |
| 2 用户手册 | ✅ `docs/tgc-skin-manual.md` |
| 3 双向检视 | ✅ 差异 D-1…D-4 已入大纲并回改手册 |
| 4 大纲/用例/夹具 | ✅ `outline/tgc-skin.md`、`cases/tgc-skin/TC-TGC-0{1..5}-*.md`、`fixtures/tgc-skin/contrast-check.mjs` |
| 5 执行（基线） | ✅ 基线 3 套皮肤 / tgc 缺席 / 全量基线绿（`results/tgc-skin/baseline/`） |
| 6 修复 | ✅ 5 项缺陷处置（见 §1） |
| 7 审查+构建 | ✅ `type-check` + eslint 0 error + `VITE_BRAND=tgc` 构建 + served 反查 |
| 8 回归 | ✅ 5 组用例全 PASS；全量 132 套件 1202 例通过 |
| 9 终检+报告+归档 | ✅ 本报告；手册↔用例↔实测一致；项目记忆已更新 |
| — 目视验收 | ⚠️ **经用户明确指示放弃**（2026-12-08），按 R6 记 L-1，不计为未通过 |

**未闭环项**：集群部署（§4 L-2）。目视验收按用户指示取消（§4 L-1）。
