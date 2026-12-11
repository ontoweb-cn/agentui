# REPORT：style-tokens 令牌层改造九步交付（T6+T7+T8+T12）

日期：2026-12-11。分支 `feat/style-tokens-shadcn-root`（自 main `efe5942` 切出）。手册 `docs/style-tokens-manual.md`，spec `tests/e2e-tests/spec/style-tokens-spec.md`，大纲 `tests/e2e-tests/outline/style-tokens.md`。

## 1. 结论摘要

| 实施项 | 落地 | 验收证据 |
| --- | --- | --- |
| F-1 T6 shadcn 31 官方变量为根、6 设计令牌别名、37 行 @theme 去包装、三皮肤重写、38 处直读改写 | `tailwind.css`、`src/skins/*`、`src/less/variable.less`、`src/global.less` 及直读清单（提交内 diff） | check-classes PASS（62 生成/15 删/圆角取值）；`text-text-secondary` 等别名类在新皮肤下取值正确（after 截图） |
| F-2 T7 主按钮改品牌色 | `--primary`=各皮肤品牌色、`--primary-foreground` 按对比度表、`ui/button.tsx` 默认/highlighted 变体、删 accent 变体、link 用文字安全色、18 处 `text-primary` 改写 | 八组合按钮文字 5.06–10.71 全 ≥4.5；after 截图四皮肤按钮=绿/橙/蓝/深绿 |
| F-3 T8 错误色 | **填充/文字成对**：`--destructive`=#DC2626 两模式同值（白字 4.83），`--state-error` 浅同填充、深 #F87171；tgc 填充 #BC4F3D、深色文字 #C77768；graphite 浅填充 #CC2424；成功/警告补 `-text` 配对色 | 错误文字 ≥4.61/6.21；destructive 按钮白字 4.83（截图比对发现初版单值方案暗色回归 2.54，已修正，见 §4） |
| F-4 T12+T2 圆角 | 四档 `calc(--radius±)`；删 xs~4xl/trae 圆角映射与令牌；裸 rounded 21+3、rounded-xl 15、2xl/3xl 17、trae 10 处类名改写 | 圆角四档取值断言 PASS；`rounded-xs/2xl/3xl/trae-*` 零残留 |
| F-5 死令牌 | 36 个零引用令牌删除（逐个 grep 复核），棘轮基线重建 | theme-token 棘轮 142/142；悬空引用 0 |
| F-6 顺手修 | `rgb(var(--))` 空变量；`--background-inverse-strong-foreground` 浅色缺失；`bg-metallic-gradient` @utility 直读变量 | 空变量 0；产物三元组残留 0 |

## 2. 用例执行结果

| 用例 | 结果 | 说明 |
| --- | --- | --- |
| TC-STY-01 编译验证 | PASS | 62/15/圆角取值 |
| TC-STY-02 守卫脚本 | PASS | color(270)/skins(4 套)/theme(142) 全绿 |
| TC-STY-03 jest 全量 | PASS | 1319/1319（含新增解析器 13 用例） |
| TC-STY-04 构建与反查 | PASS | 1m19s；产物反查新变量串、残留 0 |
| TC-STY-05 specimen 截图 | PASS | 8 张 after vs 8 张 baseline 逐对核对，差异均在预期项 |
| TC-STY-06 登录页截图 | PASS* | 补拍成功（暗色 1 张）；WSL 服务绑 127.0.0.1 即可被 Windows 访问，浅色未拍 |
| TC-STY-07 对比度 | PASS | 见 §1 数字；默认皮肤浅色按钮边界 2.28 为用户知情的取舍 |
| TC-STY-08 改写复核 | PASS | 残留全 0；解析器 13 用例全过 |

## 3. 交付物清单

- 代码：`tailwind.css`、`src/skins/{graphite,ocean,tgc}.css`、`src/less/variable.less`、`src/global.less`、`ui/{button,sidebar,date-picker,radio-group,radio}.tsx`（锁定目录，用户已同意）、`src/utils/common-util.ts` + 新增单测、直读变量 14 文件、类名改写约 60 文件、`scripts/{check-skins,check-color-tokens}.mjs`、棘轮基线 ×2。
- 文档：审计清单勾选与 2.4 修正表补记、`docs/style-tokens-manual.md`、outline/cases/spec/research、本报告。
- 夹具：`fixtures/style-tokens/{gen-tokens,check-classes,make-specimen.mjs,shoot.sh}`、`src/stories/style-specimen.stories.tsx`。
- 构建：`dist/`（本地，不入库）。
- 截图：`results/style-tokens/{baseline,after}/` 各 8 张。

## 4. 受限注记专节

- **R6-1** 视觉证据经 file:// 静态 specimen（dev server 因 WSL mirrored 网络 Hyper-V 防火墙未开 loopback 从 Windows 不可达，修复需管理员）；证据价值等同：同一套类名、同一份令牌源编译产物。
- **R6-2** trae 品牌派生（color-mix）在非默认皮肤与旧手写镜像有轻微色差（glow/soft/tint/bright）。
- **R6-3** 贴入第三方 shadcn 主题若用 oklch 之外的色彩函数，`parseColorToRGB` 回退 [0,0,0]（有单测覆盖该行为）。
- **R6-4** graphite 浅色填充加深为 #CC2424（原 #DC2624 仅 4.43），深浅两模式同值保白字达标。
- **R6-5** 登录页仅补拍暗色 1 张（无头 Chrome 跟随系统明暗），浅色未拍。当天早些时候「Windows 访问不到 WSL dev server」的根因是服务绑了 0.0.0.0——mirrored 模式下绑 127.0.0.1 即与 Windows 共享回环，无需管理员。
- **R6-6** jest 基线首轮出现 2 套件/3 用例失败，发生在 storybook+Chrome 残留并发期间；干净环境两连绿（1319/1319），判定为资源争用偶发。用例名未捕获（首轮仅留摘要，--silent 模式），如复现按此口径记录。
- **实施中发现并修正的回归**：初版「错误色三变量同值」在暗色 destructive 按钮上白字对比度 2.54（改前 4.28）——由 TC-STY-05 截图比对抓到，按填充/文字成对修正，审计文档 2.4 已补记。
- **构建口径变化**：本批改动后默认 4GB 堆 OOM，构建需 `NODE_OPTIONS=--max-old-space-size=6144`（保留原有两个降耗旗标，实测 51–80 秒），已写入项目记忆。

## 5. 遗留建议（不阻塞）

1. T1（border-0.5 失效）与本批同文件，建议随后单独做；T11（字号归并）、T13/T14（调色板与裸色值）、U1（提示条）按清单推进。
2. `src/components/jsonjoy-builder/index.css` 确认后删除（F3），可再少 27 处直读与 38 处裸色值。
3. 截图夹具的 dev server 口径说明在 shoot.sh 头注释；specimen 静态路径保留为不依赖服务的兜底。
4. gen-tokens.mjs 是初始生成器；后续对生成物的手工修正（destructive 成对、metallic-gradient）已直接落在仓库文件，如需重生成需先同步生成器（已同步主要表格，差异点见 §1 F-3）。
5. 合并与发布：分支推 Gitee 后合并 main 等用户确认；生产发布走既有 tag→Jenkins→ArgoCD 链路，不在本批。

## 6. 九步闭环声明

调研→手册→检视→大纲用例夹具→基线执行→（预授权批准门）实施→审查构建→回归全通→终检报告归档均已完成；受限项如实注记如上，无伪造通过。
