# TC-TGC-05 · 既有功能回归

> 截图目录：`tests/e2e-tests/results/tgc-skin/TC-TGC-05/`
> 前置依赖：node / jest
> 隔离声明：只读执行，不写业务数据
> 原生弹窗：无
> R6 口径：命令行 + jsdom

---

## TC-TGC-05-01 既有皮肤与类型链路不受影响

| 项 | 内容 |
|---|---|
| 目的 | 新增皮肤不能挤掉 ocean / graphite，也不能弄坏 tsc |
| 前置 | 代码已实施 |
| 测试数据 | 无 |
| 优先级 | P0 |
| 关联手册 | §1 皮肤清单 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `node scripts/check-skins.mjs` | 通过，且 ocean / graphite 仍在清单 | `01-regression.txt` |
| 2 | `node scripts/check-color-tokens.mjs` | 通过（基线不新增违规） | `01-regression.txt` |
| 3 | `npx tsc --noEmit` | 退出码 0 | `02-tsc.txt` |

## TC-TGC-05-02 皮肤相关单测全绿

| 项 | 内容 |
|---|---|
| 目的 | 主题 Provider / 皮肤菜单 / 品牌工具的行为无回归 |
| 前置 | 同上 |
| 测试数据 | 无 |
| 优先级 | P0 |
| 关联手册 | §2 入口与操作 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `npx jest src/components/__tests__/theme-provider.test.tsx src/layouts/components/__tests__/skin-menu.test.tsx src/utils/__tests__/brand.test.ts src/skins/__tests__/tgc-skin.test.tsx` | 全部 PASS | `03-jest.txt` |
| 2 | `npx eslint src/skins src/app.tsx --ext .ts,.tsx` | 零 error | `04-eslint.txt` |
