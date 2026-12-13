# 皮肤切换效果（skin-effect）· 调研笔记

> 模块：`skin-effect`（落实 `docs/skin-switch-effect-audit-2026-12-09.md` 的改进方向）
> 日期：2026-12-09 · 步骤 1 产物
> 上游：审计 [docs/skin-switch-effect-audit-2026-12-09.md](../../../docs/skin-switch-effect-audit-2026-12-09.md)
> 基线：`main` @ `1e94c83`；实现在独立 worktree 的 `feat/skin-effect` 分支上进行

---

## 1. 范围与目标

审计文档 §6 列出 12 条方向（S-1～S-12）。本轮目标：**让换肤肉眼可辨，并修掉审计查出的逻辑/体验缺陷**。皮肤机制（`data-skin` + CSS 变量覆盖）不变。

## 2. 机制定位（前端组件树）

| 关注点 | 位置 | 事实 |
|---|---|---|
| Provider | `src/components/theme-provider.tsx` | 明暗偏好 + 皮肤 id；`useEffect`（L145-173）把 `.dark` 与 `data-skin` 写到 `<html>`；悬停预览 `previewSkin`（L226-252）只改 DOM |
| 挂载 | `src/app.tsx:101-107` | `defaultTheme=Dark`、`defaultSkin=resolveDefaultSkin(isBranded)`、`storageKey="intellect-ui-theme"` |
| 持久化 | localStorage | `intellect-ui-theme`（明暗）、`intellect-ui-theme-skin`（皮肤） |
| 皮肤清单 | `src/skins/manifest.json` | 4 套：default / ocean / graphite / tgc；`preview` 与 `palette` |
| 皮肤样式 | `src/skins/{ocean,graphite,tgc}.css` | 两段：`:root[data-skin='x']:not(.dark)` / `.dark` |
| 装配 | `src/skins/index.ts:17-20` | 静态 import；经 `theme-provider.tsx` 进入懒加载的 app chunk，产物是独立的 `theme-provider-*.css` |
| 入口 UI | `src/layouts/components/skin-menu.tsx` | 桌面 Popover（L248-259）、移动端 Sheet（L223-245）；面板 `SkinPanel`（L42-153） |
| 卡片/网格 | `src/components/skin-picker/{skin-card,skin-grid}.tsx` | 缩略图 `SkinThumb` 取 `manifest.palette`；radiogroup + roving tabindex |
| 入口位置 | `src/layouts/components/header.tsx`、`src/pages/admin/layouts/navigation-layout.tsx:187` | 顶栏图标按钮；管理后台侧栏文字按钮 |
| 启动 | `index.html`、`src/main.tsx` | **没有主题启动脚本**；类名要等 React 挂载后的 effect |
| 品牌开关 | `src/utils/brand.ts`、`vite.config.ts:157-172` | `VITE_BRAND=tgc`；HTML 注入数据走 `createHtmlPlugin` 的 `injectOptions.data` |

## 3. 色彩 token 体系

四套命名并存，消费格式不同（见审计 §2.3）。静态统计：颜色 token 140 = 皮肤覆盖 27 + 未覆盖但在用 77 + 无引用 36。

| 格式 | 消费写法 | 代表 token | 约束 |
|---|---|---|---|
| 完整色值 | `var(--x)` | `--bg-base`、`--border-default`、`--trae-*` | 可直接覆盖 |
| rgb 三元组 | `rgb(var(--x) / <alpha>)` | `--text-primary`、`--accent-primary`、`--bg-list` | 必须保持 `R G B` |
| hsl 三元组 | `hsl(var(--x))` | `--primary`、`--muted-foreground`、`--input` | 必须保持 `H S% L%` |

别名在 `<html>` 上求值：`tailwind.css` 里 `--colors-*: var(--bg-*)`、`--chart-*: rgb(var(--accent-primary))` 这类别名，会在 `<html>` 上用皮肤覆盖后的值解析，**自动跟随皮肤**，不需要逐套覆盖。

## 4. 谁在给界面上色（取色面）

| 表面 | 取色 | 位置 | 现状 |
|---|---|---|---|
| 页面底 / body | `--bg-base` | `tailwind.css` `body { @apply bg-bg-base }` | 皮肤已覆盖 |
| hub 侧栏（首页/任务/知识/开发专区） | `--bg-base` | `src/layouts/components/hub-layout.tsx:86-88` | 与内容区同色，整页一个平面 |
| 顶栏 | 透明（露出 body） | `src/layouts/components/header.tsx` | — |
| 顶栏选中态 | `--text-primary` | `src/layouts/components/global-navbar.tsx:154`、`:207` | 近黑/近白，不是品牌色 |
| 默认按钮 | `--text-primary` | `src/components/ui/button.tsx:20-21` | 锁定目录，本轮不动 |
| 卡片 / 输入框 / 下拉 | `--bg-input` | `src/components/ui/{card,input,select,textarea,command}.tsx` | **未覆盖**：深色固定 `rgba(255,255,255,0.05)` |
| 次要文字（shadcn） | `--muted-foreground` | 467 处引用 | **未覆盖**：固定 slate |
| 弹层 | `--popover` | `tailwind.config.js` | 已覆盖 |
| Toast | `--background` | `src/components/ui/sonner.tsx` | `next-themes` 无 Provider；`--background` 浅色取值非法 |
| `bg-background` 45 处 | `--background` | 粘性表头、Toast、日历、时间线圆点等 | 浅色为透明（粘性表头滚穿），深色固定 `rgba(11,10,18,1)` |
| 只按明暗选配色的渲染器 | — | 代码高亮、Monaco、Markdown、空状态插图等约 20 个文件 | 不跟皮肤，本轮不动 |

## 5. 设计包真源（TGC）

`tgc-aihub-web/vendor/sanzhi-uiux/design-tokens.css`（v1.3，本机 `../tgc-aihub-web/`）。TGC 皮肤的新增覆盖**只取设计包原值**，不另调色：

| 角色 | 浅色 | 深翠 |
|---|---|---|
| 纸感主底 / 次级纸感分区 | `#FAF9F6` / `#F2F0EA` | `#0C1F15` / `#12291C` |
| 面 / 次级面 / 弱面 | `#FFFFFF` / `#EEF4F0` / `#E4EDE7` | `#12291C` / `#1A3526` / `#214030` |
| 正文 / 次文 / 三级文 | `#1A2E22` / `#5C6E63` / `#65766C` | `#E6F0EA` / `#A7BCAF` / `#7A9184` |
| 描边 / 强描边 | `#D7E2DB` / `#B9CCC0` | `#2A4A36` / `#3A5F48` |
| 发丝线 / 强发丝线 | `rgba(26,46,34,.14)` / `.30` | `rgba(230,240,234,.14)` / `.30` |
| 品牌软底 / 微绿底 | `#E2EFE7` / `#F1F7F3` | `#163526` / `#0F2619` |
| 品牌深 / 更深 | `#006232` / `#004D27` | `#6BE6A8` / `#8FF0BE` |

设计包动效：`--motion-base: 180ms`、`--motion-slow: 240ms`；要求「一切切换 ≥ 淡入淡出」并尊重降低动效偏好。

## 6. 运行环境（真实运行库）

| 层 | 事实 |
|---|---|
| 构建 | `vite build --mode production` → `dist/`；需 `NODE_OPTIONS=--max-old-space-size=4096`（上轮默认堆 OOM），约 3.5 分钟；品牌构建加 `VITE_BRAND=tgc` |
| 本地运行 | 零依赖 node 静态服务托管 `dist/`，同进程应答 `/api/bff/*` 桩接口；登录态 `/?auth=<任意串>` |
| 浏览器自动化 | Windows 侧 Chrome 158（`--headless=new`）+ DevTools 协议，WSL 为 mirrored 网络可直接连 `127.0.0.1`；真实鼠标/键盘事件与截图可用 |
| 生产链路 | tag → Jenkins → Harbor → ArgoCD（见项目记忆 `agentui-release-chain`）；本轮不改版本号、不触发发布，以「本地产物 + served 反查」作为运行库验证 |
| CSP | nginx / docker 配置中没有 Content-Security-Policy，内联启动脚本可用 |

## 7. 校验链路

| 脚本 / 命令 | 作用 | 本轮关系 |
|---|---|---|
| `node scripts/check-skins.mjs` | manifest、两段完整性、格式、死键、品牌镜像、装配、色板一致 | 主门禁；需随 L1 清单扩展 |
| `node scripts/check-color-tokens.mjs` | ts/tsx 裸色值 ratchet（基线 298） | 新增代码不得引入裸色值 |
| `npx tsc --noEmit` | 类型 | — |
| `npm run lint` | eslint + oxlint | 改动文件零错误 |
| `npx jest`（皮肤相关 4 套） | `theme-provider` / `skin-menu` / `skin-grid` / `tgc-skin` | 行为变更需同步用例 |

## 8. 基线事实（改动前，见审计 §三）

- 像素差异：除 TGC 深色外，换肤后明显变化的像素不超过 1.25%；页面有色像素仅 0.3%～1.8%。
- UI 走查：切换链路正确；多标签页不同步；首屏白闪约 340ms。
- 缺陷 D-1～D-8：浅色入口色点不可见、首屏白闪、皮肤 CSS 在懒加载 chunk、多标签页不同步、`--background` 浅色非法、无换肤过渡、面板焦点落在「浅色」、Toast 走 `next-themes`。

## 9. 约束与风险

1. `src/components/ui/` 锁定（CLAUDE.md）：全部改动在目录外完成。
2. TGC 色值受设计包约束：只映射设计包 token，不派生新色。
3. 三元组格式不能改成完整色值（消费侧写死 `rgb(var())` / `hsl(var())`），所以派生 token 用脚本算出静态值写进皮肤 CSS，不使用 `color-mix()`。
4. Default 皮肤没有独立 CSS，取值即 `tailwind.css` 内置值；本轮不改 Default 的既有观感，只补缺失的浅色取值与新增 token。
5. 工作目录可能有并行会话：实现放在独立 worktree，主目录 `main` 不动。
6. `vite.config.ts` 不在 `tsc --noEmit` 的检查范围内，改动后以实际构建为准。

## 10. 实现要点（决策记录，详见 spec）

| 议题 | 取舍 |
|---|---|
| 皮肤定位 | 整站配色方案（审计 §6.2 第 1 条的前一种） |
| 侧栏/导航面 | 新增 `--bg-nav`，hub 侧栏改用它；Default 等于底色（观感不变），其余皮肤取带色相的面色 |
| 色板 | Ocean / Graphite 重新取色，拉开与 Default 的距离；TGC 全部取设计包原值；深色下 TGC 与 Default 同为绿系，接受相近 |
| 品牌色落点 | 顶栏选中态改用强调色；默认按钮不动 |
| 覆盖面 | 中性面色、次要文字、描边、强调淡底纳入皮肤；状态色（成功/警示/错误）不随皮肤，保证语义一致 |
| `--background` | 改为 `var(--bg-base)` 别名，自动跟随皮肤；粘性表头、Toast 随之修复 |
| 首屏 | `index.html` 内联启动脚本；皮肤 CSS 经入口模块进入主样式包 |
| 过渡 | 切换时给 `<html>` 临时加过渡类（240ms），`prefers-reduced-motion: reduce` 下不生效 |
| 本轮不做 | S-10 token 收敛、S-11 ratchet 扩面（跨模块重构，回归面大），列入遗留建议 |
