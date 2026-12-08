# TC-TGC-01 · 静态门禁与皮肤结构

> 截图目录：`tests/e2e-tests/results/tgc-skin/TC-TGC-01/`
> 前置依赖：仓库可执行 node（`node_modules` 已安装）
> 隔离声明：只读执行校验脚本，不写业务数据（R3/R5）
> 原生弹窗：无
> R6 口径：本组为命令行门禁，证据为命令输出文本，不依赖浏览器

---

## TC-TGC-01-01 `check-skins` 识别出 4 套皮肤

| 项 | 内容 |
|---|---|
| 目的 | 新增皮肤注册完整，门禁通过 |
| 前置 | 已注册 `tgc` 皮肤并静态 import |
| 测试数据 | 无 |
| 优先级 | P0 |
| 关联手册 | §1 皮肤清单 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `node scripts/check-skins.mjs` | 退出码 0，输出 `skins ok: 4 套皮肤(3 套自定义 CSS)通过校验` | `01-check-skins.txt` |

## TC-TGC-01-02 两段齐全且 light 段带 `:not(.dark)`

| 项 | 内容 |
|---|---|
| 目的 | 防止深色下浅色段压掉默认值 |
| 前置 | `src/skins/tgc.css` 存在 |
| 测试数据 | 无 |
| 优先级 | P0 |
| 关联手册 | §3 预期结果 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `grep -c "data-skin='tgc'" src/skins/tgc.css` | 2（light + dark 各一段） | `02-blocks.txt` |
| 2 | `grep -c "data-skin='tgc']:not(.dark)" src/skins/tgc.css` | 1 | `02-blocks.txt` |

## TC-TGC-01-03 palette 四色与 CSS 实际值一致

| 项 | 内容 |
|---|---|
| 目的 | 缩略图不能与真实皮肤脱节 |
| 前置 | manifest 已声明 palette |
| 测试数据 | `--bg-base=#FAF9F6`、`--bg-component=#FFFFFF`、`--accent-primary=0 119 61`、`--text-primary=26 46 34` |
| 优先级 | P0 |
| 关联手册 | §1 皮肤清单 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 由 01-01 的脚本输出判定 | 无 `palette.* 不一致` 报错行 | `01-check-skins.txt` |

## TC-TGC-01-04 不覆盖死键

| 项 | 内容 |
|---|---|
| 目的 | 避免无效覆盖造成"改了没生效" |
| 前置 | 同上 |
| 测试数据 | 死键清单：`--background/--foreground/--card/--secondary/--border` |
| 优先级 | P0 |
| 关联手册 | §3 预期结果 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `grep -nE -- "^\\s*--(background\|foreground\|card\|secondary\|border)\\s*:" src/skins/tgc.css` | 无输出 | `03-deadkeys.txt` |

## TC-TGC-01-05 样式被静态 import

| 项 | 内容 |
|---|---|
| 目的 | 漏 import 会导致样式不打包 |
| 前置 | 同上 |
| 测试数据 | 无 |
| 优先级 | P0 |
| 关联手册 | §3 预期结果 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `grep -n "import './tgc.css'" src/skins/index.ts` | 1 行命中 | `04-import.txt` |
