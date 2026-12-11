# style-tokens 调研笔记（九步交付·步 1）

日期：2026-12-11。任务：实施审计清单 `docs/ui-code-style-consistency-audit-2026-12-11.md` 的 T6（shadcn 31 官方变量为根、设计令牌做别名）、T7（主按钮改品牌色）、T8（错误色 TRAE 红）、T12（圆角四档）；T2（裸 rounded）并入 T12 的类名改写；T3、T9 随 T6 解决。T11（字号）明确不在本批。用户预授权：ui/ 下 5 个文件可改；非默认皮肤主按钮跟各皮肤品牌色。

## 代码定位（全部已核实）

- 令牌定义层：`tailwind.css`（`@theme inline` 32-299；`:root` 415-580；`.dark` 582-719）。
- 皮肤：`src/skins/{graphite,ocean,tgc}.css`（各 27 变量 × 明暗）+ `manifest.json`（缩略图四色，**不动**）。
- 守卫：`scripts/check-skins.mjs`（L1_REQUIRED 23 + BRAND_MIRROR 4 + DEAD_KEYS 5 + 三种格式校验）、`scripts/check-theme-tokens.mjs`、`scripts/check-color-tokens.mjs`（ratchet，基线 `scripts/color-token-baseline.json`）。三者都在 `npm run type-check` 链上，必须同步更新。
- 直读变量 38 处 14 文件：清单在审计文档 T6 做法（含画布插件 3 文件、`src/global.less` 两处带透明度）。
- `parseColorToRGB`（`src/utils/common-util.ts:168`）只认 hex 和三元组；调用方 `src/components/spotlight.tsx:31`、`src/components/originui/timeline.tsx:272`。
- 锁定目录改动（已获同意）：`ui/button.tsx`（默认/highlighted 变体、删 accent 变体、link 文字色）、`ui/sidebar.tsx:530`（两处 hsl 包装）、`ui/date-picker.tsx:300`、`ui/radio-group.tsx:34`、`ui/radio.tsx:86`。
- 类名改写：裸 `rounded` 21、`rounded-xs` 3 → `rounded-md`/`rounded-sm`；`rounded-xl` 15 → `rounded-lg`；`rounded-2xl`+`rounded-3xl` 17 → `rounded-xl`；`rounded-trae-*` 10 → 对应标准档；`variant="accent"` 0 使用可删。

## 运行环境与验证手段

- 编译验证：Tailwind v4 `compile()` 内存编译（内存配方 agentui-tailwind-v4-class-verify-recipe）。
- 视觉验证：Storybook（`npm run storybook`，:6006）+ 新增 specimen story（读 URL 参数 `?skin=&mode=` 设 `data-skin`/`.dark`）；登录页 `/login` 走 `npm run dev`。截图用 Windows 无头 Chrome（`/mnt/c/Program Files/Google/Chrome/Application/chrome.exe --headless --screenshot`），WSL2 localhost 转发。
- 构建口令：`VITE_BUILD_SOURCEMAP=false VITE_MINIFY=esbuild npm run build`（约 41s；不带会 OOM）。全量 jest：`CI=1 npx jest --silent --forceExit`（约 40s）。
- 部署口径：本交付只做本地构建 + served 反查；生产发版走 tag→Jenkins→ArgoCD 链路，不在本批（R6 注记）。

## 关键设计决定（与审计文档的差异已在此声明）

1. shadcn 层在本项目早已部分别名化：`--color-border`→`--border-default`、`--color-foreground`→`--colors-text-neutral-strong`、`--color-card`→`--background-inverse-standard`、`--color-secondary`→`--background-inverse-strong`。因此「两套类名指向同一组值」的视觉偏移比审计预估小，主要剩 muted-foreground、destructive、primary、暗色 background、ring。
2. 审计别名表两处修正：`bg-input`（透明底）**不**并入 `--input`（灰边框），保留自己的运行时变量——`border-input` 在 `ui/toggle.tsx` 等 6 处当可见边框，并入会消失；`bg-component`（实底白）**不**并入 `--card`（半透明纱），同理保留。别名落地 6 个：text-primary→foreground、text-secondary→muted-foreground、bg-base→background、bg-card→muted、border-default→border、state-error→destructive。
3. `--card`/`--secondary` 的官方根值取「现在 `--color-card`/`--color-secondary` 实际解析到的值」（即 inverse-standard/-strong 的值），皮肤继续覆盖 inverse-*，官方名经别名跟随——贴进来的主题重定义 `--card`/`--secondary` 时自然生效。
4. T7 文字色按 T7 表执行：`--primary-foreground` 深色 #0D0F0E（六种组合）+ ocean 浅/tgc 浅用白。`--accent-primary` 变 `var(--primary)` 别名；`--accent-primary-text` 保留各皮肤现值。
5. T8：`--destructive` = #DC2626/#F87171（全局），tgc 覆盖 #BC4F3D/#C77768；graphite 浅色 #DC2626 只有 4.43，改用更深一档（生成时算出 ≥4.5 的最近值）；ocean 两个皮肤覆盖删除。`--state-error`/`--trae-error`/`--trae-error-text` = `var(--destructive)`。成功/警告补成对文字色 `--state-success-text`/`--state-warning-text`（值生成时按 ≥4.5 计算）。
6. trae 品牌镜像从手写镜像改为派生：`--trae-green`=var(--primary)，bright/dim/glowl/soft/tint 用 color-mix（默认皮肤近似旧值，非默认皮肤与旧手写值有轻微色差，R6 注记）。`--trae-green-border`（零引用）删。
7. 删除 36 个零引用令牌前逐个 grep `var(--x)` 复核（审计 7.6 的 36/9 两表与新扫描有一处出入：`colors-text-title`，以 grep 为准）。
8. T12：`--radius` 保持 0.5rem，`sm/md/lg/xl` = calc(-4/-2/0/+4)；删 `xs/2xs/3xs/2xl/3xl/4xl` 和 trae 圆角映射；`--radius-px` 视使用情况保留。
9. 遗留不动：`--destructive-foreground`（官方 v4 已去掉，项目 3 处在用，保留为扩展变量）；`secondary-foreground` 浅色未定义的旧缺陷顺手修（`--background-inverse-strong-foreground` 补浅色值 = var(--foreground)），涉及 `ui/multi-select.tsx:114` 一处观感变化。

## 风险与现状口径（R6 预登记）

- R6-1 视觉证据以 Storybook specimen + 登录页为准，未覆盖需要后端的业务页。
- R6-2 非默认皮肤的 trae 绿色派生值与旧手写镜像存在轻微色差。
- R6-3 贴入第三方 shadcn 主题若用 oklch 以外写法或覆盖扩展变量，行为不保证。
- R6-4 graphite 浅色 destructive 取值比 TRAE 红深（为达 4.5 对比度）。
