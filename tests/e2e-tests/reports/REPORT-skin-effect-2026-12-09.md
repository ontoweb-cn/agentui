# REPORT · 皮肤切换效果（落实审计 docs/skin-switch-effect-audit-2026-12-09）

> 模块：`skin-effect` · 日期：2026-12-09 · 九步交付法
> 调研 [outline/skin-effect-research.md](../outline/skin-effect-research.md) · 大纲 [outline/skin-effect.md](../outline/skin-effect.md) · 方案 [spec/skin-effect-spec.md](../spec/skin-effect-spec.md)
> 证据目录：`tests/e2e-tests/results/skin-effect/`——`baseline/`（改动前，界面用例）、`baseline-static/`（改动前，静态门禁与产物反查）、`final/`（改动后，全部 38 项）
> 实施位置：分支 `feat/skin-effect`（基于 `main` @ `1e94c83`）。报告定稿时尚未合并到 `main`；合并前需先同步 `origin/main`。

---

## 1. 结论摘要

| 缺陷 | 修复 | 验收证据 |
|---|---|---|
| F-01 换肤肉眼不可辨（只覆盖 27 个 token，侧栏与内容区同色） | 皮肤 token 扩到 63 个；新增侧栏面色 `--bg-nav`；Ocean / Graphite 重新取色 | TC-SE-02 六组由 FAIL 转 PASS：侧栏面色 ΔE 2.6～13 → 6.1～16.8；Ocean 首页明显变化像素 0.64% → 20.0%（浅色）、0.16% → 98.8%（深色） |
| F-02 顶栏选中态在四套皮肤下都是黑或白 | 改用皮肤主色 + 「强调色上的文字」 | 选中态底色 ΔE 2.3～16.7 → 11.6～145.9；对比度全部 ≥ 4.5:1（`check-skins` 强制） |
| F-03 浅色下入口色点不可见 | `preview` 改为各明暗的主色，门禁强制与强调色一致 | TC-SE-01-02：ΔE 0 → 72.6 |
| F-04 首屏白闪约 0.4～0.6 秒；皮肤样式在懒加载包里 | `index.html` 内联启动脚本；皮肤样式进首屏样式包 | TC-SE-04-02/03：第一帧即终态（59ms / 54ms），中间帧 0；TC-SE-07-06/07 通过 |
| F-05 多标签页不同步 | 监听 `storage` 事件 | TC-SE-04-04：4 秒内跟随 |
| F-06 换肤没有过渡 | 切换时临时加 `theme-transition` 类（240ms），尊重「减少动效」 | TC-SE-05-01/02 |
| F-07 `--background` 浅色取值非法；Toast 走 `next-themes` | 改为 `var(--bg-base)` 别名；应用级 Toast 取本项目的实际明暗 | TC-SE-07-09 |
| F-08 面板打开时焦点落在「浅色」 | 打开时把焦点放到已选档位 | TC-SE-01-05：焦点下标 0 → 1（已选「深色」） |
| F-09 存储读写无保护；Context value 每次新建；`--background-inverse-strong-foreground` 浅色缺值 | try/catch；memo；补值 | 单测：存储异常 4 条、Context 稳定性 1 条 |
| F-10 门禁缺口（不查色差 / 对比度 / 色点；深色色板比对被静默跳过） | `check-skins` 扩到 14 条规则 | 5 组反向验证全部拦下（见 §3） |

结论：**用户反馈的「切皮肤看不出变化」已解决**。在同样的量测条件下，Ocean 与 Graphite 的页面底色、侧栏面色、顶栏选中态、卡片层次都明显不同；TGC 深色整页不同，TGC 浅色与 Default 仍相近——这是设计包的纸感底与白底天然接近所致，已作为设计约束写进手册与门禁阈值。审计列出的 8 个缺陷全部修复；S-10（token 收敛）与 S-11（ratchet 扩面）按方案列为遗留。

## 2. 改动前后对比（同一台机器、同一视口 1440 × 900）

ΔE 为相对同一明暗下 Default 的色差；「明显变化」为 ΔE ≥ 10 的像素占比。「未跟随的 token」是 31 个受检 token（卡片、描边、弹层、文字、品牌色）里取值与 Default 相同的个数。

| 皮肤 / 明暗 | 侧栏面色 ΔE | 顶栏选中态 ΔE | 页面底色 ΔE | 首页明显变化像素 | 未跟随的 token |
|---|---|---|---|---|---|
| Ocean 浅 | 3.3 → **13.8** | 13.5 → **145.9** | 3.3 → 6.6 | 0.64% → **20.0%** | 31 → 0 |
| Graphite 浅 | 3.6 → **12.0** | 3.9 → **98.3** | 3.6 → 6.1 | 0.02% → **19.6%** | 31 → 0 |
| TGC 浅 | 2.6 → **6.1** | 16.7 → **34.9** | 2.6 → 2.6 | 0.64% → 0.67% | 31 → 0 |
| Ocean 深 | 5.5 → **16.7** | 5.3 → **107.3** | 5.5 → **12.4** | 0.16% → **98.8%** | 31 → 0 |
| Graphite 深 | 3.1 → **11.2** | 2.3 → **93.7** | 3.1 → **8.3** | 0.05% → **19.6%** | 31 → 0 |
| TGC 深 | 13 → 16.8 | 5.9 → **11.6** | 13 → 13 | 98.4% → 98.7% | 31 → 0 |

其它指标：

| 项 | 改动前 | 改动后 |
|---|---|---|
| 浅色入口色点与底色的 ΔE | 0（看不见） | 72.6 |
| 首帧 → 终态 | 首帧（63 / 130ms）就是白底，到 649 / 541ms 才变色，白屏持续 586 / 411ms | 第一帧即终态（深色 54ms / 浅色 59ms），中间帧 0 |
| 另一个标签页切换后本页跟随 | 不同步 | 4 秒内同步 |
| 换肤过渡 | 无 | 240ms，「减少动效」下为 0 |
| 深色面板打开时的焦点 | 「浅色」按钮 | 已选的「深色」按钮 |
| 首页次要文字相对 Default 的 ΔE | 7.6～13.3 | 8.2～15.1 |

对照图：`final/before-after-light.png`、`final/before-after-dark.png`（四套皮肤 × 改动前 / 改动后）。

## 3. 用例执行结果

| 用例组 | 验证点 | 改动前 | 改动后 | 说明 |
|---|---|---|---|---|
| TC-SE-01 入口与面板 | 7 | PASS 5 / FAIL 2 | PASS 7 | 色点可见；焦点落在已选档位；Esc 回焦 |
| TC-SE-02 换肤可辨 | 6 | PASS 0 / FAIL 6 | PASS 6 | 像素、计算样式、31 个受检 token |
| TC-SE-03 悬停预览 | 5 | PASS 5 | PASS 5 | 行为保持 |
| TC-SE-04 持久化 / 首屏 / 多标签页 / 存储异常 | 5 | PASS 1 / FAIL 4 | PASS 5 | 05 的口径已按事实收窄，见 §5 |
| TC-SE-05 换肤过渡 | 2 | PASS 1 / FAIL 1 | PASS 2 | |
| TC-SE-06 键盘与窄屏 | 4 | PASS 4 | PASS 4 | 行为保持 |
| TC-SE-07 静态门禁与产物反查 | 9 | PASS 5 / FAIL 4 | PASS 9 | 门禁 5 项在改动前后均通过；产物反查 4 项由 FAIL 转 PASS |
| **合计** | **38** | **PASS 21 / FAIL 17 / BLOCKED 0** | **PASS 38 / FAIL 0 / BLOCKED 0** | |

补充核对：

- 单元测试：皮肤相关 4 套由 39 条增至 59 条，全部通过（`main` @ `f7104f8` 上这 4 套为 15 + 8 + 6 + 10 条）。新增的 20 条都做了反向验证（去掉修复后会失败）。
- 全量单测：138 套件 / 1263 条全部通过（另有快照 2 条）。与 `main` @ `f7104f8` 同口径对照为 138 套件 / 1243 条，多出的 20 条全部是本轮新增，都落在皮肤相关 4 套里，其余 134 套的条数与结果不变。jest 收尾时有一条「worker 未优雅退出」的告警，main 上同样存在，不是本轮引入。
- 门禁反向验证（临时改坏后确认被拦下，再还原）：手改生成物、色点写回底色、`--background` 写回 hsl 三元组、侧栏面色调回接近 Default、强调色上的文字改成低对比，`check-skins` 均报错退出。
- 静态检查：`tsc --noEmit` 退出码 0；按项目 lint 口径（`eslint src` + `oxlint src`），15 个改动的 ts/tsx 文件零告警（`scripts/` 与 `vite.config.ts` 不在项目 lint 范围内，单独跑 eslint 只有与 `main` 相同的 `no-console` 警告）；`check-color-tokens` 基线 298 未新增；`check-theme-tokens` 184 个令牌无悬空引用。`check-skins` 有一条不阻断的提醒：`--bg-nav`、`--bg-accent` 在 `tailwind.css` 里只声明一次——前者是跟随 `--bg-base` 的别名，后者是原有声明，均符合预期。
- 构建：品牌版 2 分 34 秒、非品牌版 2 分 38 秒，均成功。两份产物的 `index.html` 分别带 `data-default-skin="tgc"` 与 `"default"`，皮肤样式都在主样式包 `main-1JHYAwD2.css` 内。
- 归档之后的一次注释修正：生成器输出到皮肤 CSS 的头注释里，原有一句把状态色说成「自动跟随皮肤」，与事实不符（成功 / 警示 / 错误三色全皮肤共用），已改正并重新生成。三份皮肤 CSS 去掉注释后与改前逐字节相同；门禁、`tsc`、皮肤 4 套单测复跑通过；品牌版重建后主样式包仍是 `main-1JHYAwD2.css`（Vite 按内容哈希命名），即归档的 38 项结果对当前代码原样有效。

## 4. 交付物清单

**源码与脚本（改动 17 个文件，新增 3 个；另有 4 个单测文件、2 份手册、1 个令牌基线）**

| 范围 | 文件 | 内容 |
|---|---|---|
| 皮肤取值 | `scripts/gen-skin-css.mjs`（新增）、`src/skins/{ocean,graphite,tgc}.css` | 皮肤样式生成器与生成物：每套皮肤只维护种子色，63 个 token 按固定规则派生 |
| 默认值 | `src/skins/defaults.ts`（新增）、`src/skins/index.ts`、`src/skins/manifest.json` | 存储键与实例默认皮肤的单一来源；色点改为主色；色板加可选 `nav` |
| 设计 token | `tailwind.css`、`scripts/theme-token-baseline.json` | `--bg-nav`、`--background` 别名、补浅色前景、换肤过渡样式 |
| 侧栏与导航 | `src/layouts/components/hub-layout.tsx`、`src/pages/user-setting/sidebar/index.tsx`、`src/layouts/components/global-navbar.tsx` | 侧栏改用 `bg-bg-nav`；顶栏选中态改用主色 |
| Provider | `src/components/theme-provider.tsx` | 存储保护、多标签页同步、过渡、Context memo |
| 面板 | `src/layouts/components/skin-menu.tsx`、`src/components/skin-picker/skin-card.tsx` | 打开时焦点落在已选档位；缩略图导航条取侧栏面色 |
| 首屏 | `index.html`、`vite.config.ts`、`src/main.tsx` | 内联启动脚本；存储键与默认皮肤经构建注入；皮肤样式进首屏样式包 |
| Toast | `src/components/app-toaster.tsx`（新增）、`src/app.tsx` | 取本项目的实际明暗传给 `ui/sonner`（`ui/` 未改动） |

**门禁**：`scripts/check-skins.mjs` 由 9 条规则扩到 14 条。

**测试资产**：`tests/e2e-tests/fixtures/skin-effect/{lib,run,sheet}.mjs`、`cases/skin-effect/TC-SE-01…07`、`outline/skin-effect{,-research}.md`、`spec/skin-effect-spec.md`、`results/skin-effect/`。

**文档**：`docs/skin-switcher-manual.md`（v2）、`docs/tgc-skin-manual.md`（v1.1）。

## 5. 需要知道的取舍与可见变化

1. **Default 皮肤有两处可感知的变化**：顶栏当前栏目由近黑 / 近白底改为品牌绿底 + 深色文字（默认按钮未动）；深色下粘性表头、Toast 的底色由 `#0B0A12` 变为与页面底一致。其余观感不变。
2. **Ocean 与 Graphite 重新取色**：浅色给页面底和侧栏着色相、卡片保持白色；深色 Ocean 改为藏青底，Graphite 改为暖黑底。这是视觉变更，建议上线前请设计确认。
3. **TGC 现有 27 个 token 的取值逐条未变**（脚本逐项核对），新增 token 只映射设计包的角色。TGC 浅色与 Default 仍相近，属设计约束。
4. **皮肤样式改为由脚本生成**：以后调色改 `scripts/gen-skin-css.mjs` 里的种子色再重新生成，手改 CSS 会被门禁拦下。
5. **「本地存储被禁」只做了模块级修复**：Provider 加了保护并有单测覆盖；但应用壳在这类浏览器里仍无法启动——语言初始化与鉴权工具同样直接读存储（43 个文件），不在本轮范围。e2e 的 04-05 据此改为验证「启动脚本不报错并回落默认外观」，应用级现状作为备注记录。
6. **执行器自身修正过四次**（与功能无关）：TGC 阈值查表键写错导致一条用例中断；窄屏抽屉在入场动画中取坐标导致点击落空；产物反查里选择器写成了正则字符类，导致改动前被误判通过；浅色卡片与 `text-muted-foreground` 两项判定口径与页面事实不符。前三处修正后重跑了基线，第四处修正后改动前后的记录都重跑过。

## 6. 受限注记（R6）

1. 后端是本机桩接口，页面内容比真实环境稀疏；真实页面卡片、表格更多，强调色占比可能略高。
2. 像素量测只在同一台机器、同一视口（1440 × 900，DPR 1）下可比。
3. 管理后台内页未量测（需要 admin 凭据）；后台侧栏的皮肤入口与顶栏是同一组件，由单测覆盖。
4. `text-muted-foreground` 类名（`src/` 内 168 处）在取样的两个页面上没有可见元素，只在 token 层面验证；页面上的次要文字以实际存在的 `text-text-secondary` 验证。
5. 「跟随系统」档位的实时跟随本轮未在界面上重测，由 Provider 单测与上一轮（skin-switcher）的记录覆盖。

## 7. 遗留建议（不阻塞）

| 项 | 说明 | 建议 |
|---|---|---|
| 应用级存储容错 | 存储被禁时语言初始化、鉴权工具直接抛错，应用无法启动 | 统一一个带保护的存储读写入口，逐模块替换 |
| S-10 token 收敛 | 四套命名并存，36 个颜色 token 已无引用 | 另立模块处理 |
| S-11 ratchet 扩面 | `bg-white` / `bg-black` 类工具类与 LESS 字面量未纳入 | 另立模块处理 |
| 后台登录页旧开关 | `src/pages/admin/login.tsx` 仍用 `ThemeSwitch` | 换成 `SkinMenu` |
| 生产验证 | 本轮只验证了本地产物，未触发发版 | 合并后按发版链路走一次，复看四套皮肤 |

## 8. 九步闭环声明

| 步骤 | 产物 | 状态 |
|---|---|---|
| 1 调研 | `outline/skin-effect-research.md` | 完成 |
| 2 业务手册 | `docs/skin-switcher-manual.md` v2、`docs/tgc-skin-manual.md` v1.1 | 完成 |
| 3 双向检视 | 大纲 §1（11 条差异 + 反向检视） | 完成 |
| 4 大纲 / 用例 / 夹具 | 大纲 §2、7 条用例、`lib.mjs` + `run.mjs` | 完成 |
| 5 执行 | `baseline/`、`baseline-static/` | 完成 |
| 批准门 | `spec/skin-effect-spec.md`（预先授权，留痕不阻塞） | 完成 |
| 6 修复 | §4 源码清单 | 完成 |
| 7 审查 / 构建 / 产物反查 | §3 补充核对 | 完成 |
| 8 回归 | `final/`：38 / 38 | 完成 |
| 9 终检 / 报告 / 归档 | 本报告；三方一致性见下表 | 完成 |

三方一致性（手册 ↔ 用例 ↔ 实测）：

| 手册条目 | 用例验证点 | 实测 |
|---|---|---|
| §1 换肤可辨、§1.1 皮肤一览 | TC-SE-02-11…23 | 6 / 6，数值见 §2 |
| §1 换肤过渡 | TC-SE-05-01/02 | 240ms；减少动效时 0 |
| §1 首屏一致、§3.8 | TC-SE-04-02/03 | 第一帧即终态 |
| §1 多标签页同步、§6 | TC-SE-04-04；单测 5 条 | 跟随并发出 `themechange` |
| §2 入口圆点 | TC-SE-01-02/03 | 浅色 ΔE 72.6、深色 86.8 |
| §3.1 打开面板与焦点 | TC-SE-01-04…07 | 焦点落在已选档位，Esc 回焦 |
| §3.2 明暗三档 | 单测「跟随系统」6 条；e2e 全程用真实点击切档 | 通过 |
| §3.3 切换皮肤 | TC-SE-02 选中态；TC-SE-04-01 | 顶栏主色高亮；刷新后保持 |
| §3.4 悬停预览 | TC-SE-03-01…05 | 通过 |
| §3.6 键盘 | TC-SE-06-01…03 | 通过 |
| §3.7 窄屏 | TC-SE-06-04 | 通过 |
| §4 存储被禁 | TC-SE-04-05；单测 4 条 | 模块级通过；应用级见 §5 第 5 条 |
| §4 非法值回落 | 单测（既有 + 多标签页） | 通过 |
| §5 状态色不随皮肤 | 静态核对：皮肤的 63 个 token 不含 `--state-*`，成功 / 警示 / 错误三色全皮肤共用；`--destructive` 各皮肤取值不同（TGC 取设计包） | 一致 |
| tgc 手册 §3 | TC-SE-02-13/23、TC-SE-01 | 通过 |
