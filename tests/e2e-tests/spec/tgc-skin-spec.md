# tgc 皮肤 · 实施与修复方案（Spec）

> 模块：`tgc-skin` · 2026-12-08 · 步骤 5/6 批准门产物
> 上游：调研 [outline/tgc-skin-research.md](../outline/tgc-skin-research.md) · 大纲 [outline/tgc-skin.md](../outline/tgc-skin.md)
> 授权状态：用户已下达「调用九步交付技能开始实施」，视为**预先授权**；本 spec 作为留痕，不阻塞后续步骤（九步法 §1 批准门规则）。

---

## 1. 基线执行结果（步骤 5）

| 用例组 | 结果 | 证据 |
|---|---|---|
| TC-TGC-01 | FAIL（`check-skins` 仍为 3 套；`data-skin='tgc'` 命中 0 次） | `results/tgc-skin/baseline/01-check-skins.txt` |
| TC-TGC-02 | 未执行（皮肤不存在，无可构建产物） | — |
| TC-TGC-03 | FAIL（无 `tgc` 可断言；Provider 未接品牌默认） | 代码事实 |
| TC-TGC-04 | 不可执行（`src/skins/tgc.css` 缺失，脚本退出码 2） | `baseline/` |
| TC-TGC-05 | PASS（`check-skins` 3 套通过、jest 30/30 通过、`tsc --noEmit` 退出码 0） | `baseline/03-jest.txt`、`baseline/02-tsc.txt` |

## 2. 缺陷清单

| # | 缺陷 | 严重度 | 依据 |
|---|---|---|---|
| F-01 | 宿主没有 `tgc` 皮肤：`src/skins/tgc.css` 不存在，`manifest.json` 未注册，`index.ts` 未静态 import | P0（功能缺失） | 手册 §1 承诺 4 套皮肤 |
| F-02 | tgc 品牌实例未默认启用专属皮肤：`app.tsx` 的 `ThemeProvider` 未传 `defaultSkin`，所有实例都落 `default` | P0（D3 决策未落地） | D48 |
| F-03 | 无 `tgc` 皮肤的自动化断言，回归无护栏 | P1 | 九步法步骤 4/8 |
| F-04 | 手册写「整页配色平滑过渡」，实现只有滚动条带 0.2s 过渡（`tailwind.css:373`） | P2（文档偏差） | 检视差异 D-1 |
| F-05 | 手册写「皮肤菜单首行显示当前皮肤名」，实现只有入口 title/aria-label 与选中卡片 | P2（文档偏差） | 检视差异 D-2 |

## 3. 修复方案

| 缺陷 | 落点 | 做法 |
|---|---|---|
| F-01 | `src/skins/tgc.css`（新增）<br>`src/skins/manifest.json`<br>`src/skins/index.ts` | 按 `ocean.css` 结构写两段；L1 变量全量覆盖（24 个）+ 品牌镜像 4 个；palette 四色取 `--bg-base` / `--bg-component` / `--accent-primary` / `--text-primary` 的实际值 |
| F-02 | `src/skins/index.ts`<br>`src/app.tsx` | 新增 `resolveDefaultSkin(isBranded)`：品牌实例且存在 `tgc` 皮肤时返回 `'tgc'`，否则返回 `DEFAULT_SKIN_ID`；`ThemeProvider` 传 `defaultSkin={resolveDefaultSkin(isBranded)}`；**不动** `manifest.defaultSkinId` |
| F-03 | `src/skins/__tests__/tgc-skin.test.tsx`（新增） | 覆盖 TC-TGC-03-01…07 + `resolveDefaultSkin` 两分支 + manifest palette 与设计值一致 |
| F-04 / F-05 | `docs/tgc-skin-manual.md` | 步骤 3 已修订，无需代码改动；「整页过渡」作为 P1 建议记录 |

### 取舍说明

1. **不改 `manifest.defaultSkinId`**：它是全实例内置默认值，改动会让非 tgc 部署一并变绿；实例默认值只能走 Provider 的 `defaultSkin`（D48）。
2. **不为 P0 引入圆角/字体/金色**：这三类不在 L1 白名单，覆盖只产生告警且会扩大回归面；留 P1。
3. **不修「整页过渡」**：会给全站加 `transition`，影响面远大于配色本身，且可能触发既有视觉回归；作为已知差距记录。
4. **`resolveDefaultSkin` 放在 `src/skins/index.ts`**：避免 `app.tsx` 直接依赖 `SKINS` 内部结构，同时让品牌×皮肤的组合可单测。

## 4. 验收口径

- `node scripts/check-skins.mjs` → `4 套皮肤(3 套自定义 CSS)通过校验`
- `node scripts/check-color-tokens.mjs` → 通过（基线不新增）
- `npx tsc --noEmit` → 0
- jest（新增用例 + 3 个既有套件）→ 全绿
- `VITE_BRAND=tgc npm run build` → 成功，产物 CSS 含 `data-skin=tgc` 与品牌绿
- 对比度夹具 → 全 PASS

## 5. 回退方案

删除 `src/skins/tgc.css`、`manifest.json` 的 `tgc` 条目、`index.ts` 的 import 与 `resolveDefaultSkin`、`app.tsx` 的 `defaultSkin` 传参、新增测试文件，即回到基线（`check-skins` 3 套）。
