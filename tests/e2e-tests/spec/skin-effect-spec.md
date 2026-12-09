# 皮肤切换效果 · 实施与修复方案（Spec）

> 模块：`skin-effect` · 2026-12-09 · 批准门产物
> 上游：审计 [docs/skin-switch-effect-audit-2026-12-09.md](../../../docs/skin-switch-effect-audit-2026-12-09.md) · 调研 [outline/skin-effect-research.md](../outline/skin-effect-research.md) · 大纲 [outline/skin-effect.md](../outline/skin-effect.md)
> 授权状态：用户已下达「调用九步交付技能实施」，视为**预先授权**；本 spec 作为留痕，不阻塞后续步骤（九步法批准门规则）。

---

## 1. 基线执行结果（步骤 5）

构建 `main` @ `1e94c83`（`VITE_BRAND=tgc`）。合计 **PASS 21 / FAIL 17 / BLOCKED 0**，逐项见大纲 §4。

## 2. 缺陷清单

| # | 缺陷 | 严重度 | 依据 |
|---|---|---|---|
| F-01 | 换肤肉眼不可辨：皮肤只覆盖 27 个 token，卡片 / 输入框、次要文字、描边不跟；侧栏与内容区同为 `--bg-base`；Ocean / Graphite 的中性色与 Default 的 ΔE 只有 3～5.5 | **P0**（用户反馈的原问题） | TC-SE-02 六组全 FAIL；审计 R-1、R-2 |
| F-02 | 顶栏选中态用近黑 / 近白底，四套皮肤下没有差别，品牌色没有落点 | P1 | TC-SE-02 顶栏选中态 ΔE 2.3～5.9；审计 R-3 |
| F-03 | 浅色模式下入口色点不可见（`preview[0]` 存的是底色） | P1 | TC-SE-01-02（ΔE 0）；审计 D-1 |
| F-04 | 首屏白闪 0.3～0.6 秒（首轮基线 335～401ms，归档基线 411 / 586ms）；皮肤样式在懒加载 chunk 里，即使有启动脚本首屏也用不上 | P1 | TC-SE-04-02/03、TC-SE-07-06/07；审计 D-2、D-3 |
| F-05 | 多标签页不同步 | P1 | TC-SE-04-04；审计 D-4 |
| F-06 | 换肤没有过渡 | P2 | TC-SE-05-01；审计 D-6 |
| F-07 | `--background` 浅色取值非法（`bg-background` 为透明）、深色固定不随皮肤；Toast 走 `next-themes`，本项目没有对应 Provider | P2 | TC-SE-07-09；审计 D-5、D-8 |
| F-08 | 面板打开时焦点落在「浅色」按钮并带焦点环，看起来像选中项 | P2 | TC-SE-01-05；审计 D-7 |
| F-09 | Provider 读写 `localStorage` 没有保护；Context value 每次渲染新建；`--background-inverse-strong-foreground` 浅色未定义 | P2 | 代码走读；TC-SE-04-05 |
| F-10 | 门禁缺口：`check-skins` 不校验色差与对比度、不校验色点取值；深色色板比对因选择器匹配错误（`.dark` 先命中 `@custom-variant`）而静默跳过 | P2 | 本轮扩门禁时发现 |

## 3. 修复方案

| 缺陷 | 落点 | 做法 |
|---|---|---|
| F-01 覆盖面 | `scripts/gen-skin-css.mjs`（新增）<br>`src/skins/{ocean,graphite,tgc}.css`（生成物） | 每套皮肤只维护「种子色」，其余 token 按固定规则派生成静态 CSS；token 从 27 个扩到 63 个。生成物入库，`check-skins` 校验其未过期 |
| F-01 色板 | 同上 | Ocean / Graphite 重新取色：浅色给页面底、侧栏着色相；深色 Ocean 改为藏青底、Graphite 改为暖黑底。TGC 现有 27 个取值逐条不变，新增 token 只映射设计包角色 |
| F-01 侧栏面 | `tailwind.css`<br>`src/layouts/components/hub-layout.tsx`<br>`src/pages/user-setting/sidebar/index.tsx` | 新增 `--bg-nav`（Default 为 `var(--bg-base)` 别名，观感不变）；两处侧栏容器改用 `bg-bg-nav` |
| F-02 | `src/layouts/components/global-navbar.tsx` | 选中态底色 `bg-text-primary` → `bg-accent-primary`，文字改用「强调色上的文字」token（按皮肤取白或深色，保证对比度 ≥ 4.5:1） |
| F-03 | `src/skins/manifest.json` | `preview` 改为各明暗的强调色 |
| F-04 | `index.html`<br>`vite.config.ts`<br>`src/skins/defaults.ts`（新增）<br>`src/main.tsx` | `<head>` 内联启动脚本：读存储、解析「跟随系统」、写入明暗类与 `data-skin`；实例默认皮肤与存储键经构建注入，与 Provider 共用同一个纯数据模块。入口模块 `import './skins'`，皮肤样式进主样式包 |
| F-05 | `src/components/theme-provider.tsx` | 监听 `storage` 事件，别的标签页修改时跟随；记忆被清空时保持现状 |
| F-06 | `src/components/theme-provider.tsx`<br>`tailwind.css` | 切换（含悬停预览）时给 `<html>` 临时加 `theme-transition` 类，约 300ms 后移除；样式只对颜色属性加 240ms 过渡，且仅在 `prefers-reduced-motion: no-preference` 下生效 |
| F-07 | `tailwind.css`<br>`src/app.tsx`、`src/components/app-toaster.tsx`（新增） | `--background` 改为 `var(--bg-base)` 别名；应用级 Toast 从 `ThemeProvider` 取实际明暗后传给 `ui/sonner`（`ui/` 不动） |
| F-08 | `src/layouts/components/skin-menu.tsx` | 打开面板时把焦点放到已选的明暗档位（`onOpenAutoFocus`） |
| F-09 | `src/components/theme-provider.tsx`<br>`tailwind.css` | 存储读写包 try/catch；Context value 加 memo；补 `--background-inverse-strong-foreground` 浅色值 |
| F-10 | `scripts/check-skins.mjs` | 扩 L1 清单与品牌镜像；修深色块匹配；新增：色点 = 强调色、生成物未过期、与 Default 的色差目标、关键对比度；色板新增可选 `nav` |
| 缩略图 | `src/skins/{manifest.json,index.ts}`<br>`src/components/skin-picker/skin-card.tsx` | 色板加可选 `nav`，缩略图导航条取 `--bg-nav`，让缩略图如实反映侧栏（审计 R-4） |

### 取舍说明

1. **皮肤的定位是「整站配色方案」**，不是「品牌色切换」。这是手册一直以来的说法，本轮让实现兑现它；如果只做品牌色切换，成本最低，但界面要改成「主题色」选择器加色块——没有采用。
2. **不碰 `src/components/ui/`**（锁定目录）。默认按钮仍是墨色，不改为品牌色填充；品牌色的落点改为顶栏选中态与侧栏选中项。TGC 手册「按钮保持墨色」的说法不变。
3. **TGC 与 Default 的关系：保留两套，接受浅色下相近**。两者都是「绿 + 近白底」，设计包的纸感底与白底天然接近（ΔE 2.6）；区分点是侧栏的次级纸感、绿灰文字与描边、更沉稳的标准绿。深色下差异明显（ΔE 13）。
4. **TGC 只取设计包原值**：现有 27 个 token 逐条不变；新增 token 只映射设计包已有的角色，派生仅限透明度与混合，逐条注明来源。
5. **派生结果写成静态 CSS，不用 `color-mix()`**：三种取值格式的消费侧写法是固定的，`var()` 派生不了；`color-mix()` 会改变取值格式。
6. **状态色不随皮肤**：`--state-success / warning / error` 所有皮肤共用，保证「红色代表错误」的语义不变。`--destructive` 保留各皮肤现有取值（TGC 是设计包的危险色）。
7. **Default 的观感基本不变**，只有两处可感知的小变化：深色下 `bg-background` 表面（粘性表头、Toast）从 `#0B0A12` 变为与页面底一致（消除色差接缝）；顶栏选中态从墨色底改为品牌绿底 + 深色文字（默认按钮不变）。
8. **存储被禁只做模块级修复**：Provider 加保护并用单测覆盖；应用壳在这类浏览器里无法启动，来源是语言初始化与鉴权工具（`src/utils/authorization-util.ts:54` 等），涉及 43 个文件，不在本轮范围。
9. **S-10 token 收敛、S-11 ratchet 扩面不做**：跨模块重构，回归面大，列入遗留。
10. **过渡只对颜色属性生效，不加 `!important`**：带自身 `transition` 的组件与内联样式保持原样；动画（`animation`）不受影响。

## 4. 验收口径

- 界面回归：`node tests/e2e-tests/fixtures/skin-effect/run.mjs --dist <产物> --label final --static` → 38 个验证点全部 PASS。
- 门禁：`check-skins`、`check-color-tokens`、`check-theme-tokens`、`tsc --noEmit` 通过；jest 皮肤相关套件全绿。
- 构建：`VITE_BRAND=tgc` 与非品牌两种构建都成功；品牌构建的 served `index.html` 含启动脚本，主样式包含皮肤选择器与 `--bg-nav`。
- 三方一致：手册条目 ↔ 用例验证点 ↔ 实测结果逐条对得上。

## 5. 回退方案

整体回退：还原 `src/skins/`、`tailwind.css`、`src/components/theme-provider.tsx`、`src/layouts/`、`src/pages/user-setting/sidebar/`、`index.html`、`src/main.tsx`、`vite.config.ts`、`src/app.tsx`、`scripts/check-skins.mjs` 的改动，并删除 `scripts/gen-skin-css.mjs`、`src/skins/defaults.ts`、`src/components/app-toaster.tsx`。各缺陷的改动互不依赖，可单独回退。

## 6. 遗留（不在本轮）

- 应用在「本地存储被禁」的浏览器里无法启动（语言初始化、鉴权工具未保护读取）。
- S-10：四套 token 命名并存，36 个颜色 token 已无引用；S-11：色值 ratchet 未覆盖 `bg-white` / `bg-black` 类工具类与 LESS 字面量。
- 管理后台登录页仍用旧的明暗开关 `ThemeSwitch`（`src/pages/admin/login.tsx`），与 `SkinMenu` 是两套入口。
- 管理后台内页的换肤效果没有量测（需要 admin 凭据）。
