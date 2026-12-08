# tgc 皮肤（sanzhi 设计包 P0）· 调研笔记

> 模块：`tgc-skin`（agentui 皮肤机制新增一套 `data-skin='tgc'`，并在 tgc 实例默认启用）
> 日期：2026-12-08 · 步骤 1 产物
> 关联方案：[tgc-aihub-web/docs/tgc-sanzhi-theme-handoff.md](../../../../tgc-aihub-web/docs/tgc-sanzhi-theme-handoff.md)（D46–D49 已拍板）

---

## 1. 机制定位（前端组件树）

| 关注点 | 位置 | 事实 |
|---|---|---|
| 皮肤真源 | `src/skins/manifest.json` | `defaultSkinId: 'default'`；现有 `default` / `ocean` / `graphite` 三套 |
| 皮肤清单与类型 | `src/skins/index.ts` | `SKINS` 来自 manifest；`DEFAULT_SKIN_ID`；静态 `import './ocean.css'`、`'./graphite.css'` —— **新增皮肤必须在此 static import，否则样式不打包** |
| 皮肤样式 | `src/skins/ocean.css`、`graphite.css` | 每套两段：`:root[data-skin='x']:not(.dark)` + `:root[data-skin='x'].dark` |
| Provider | `src/components/theme-provider.tsx` | `defaultSkin` prop（缺省 `DEFAULT_SKIN_ID`）；`applySkinToRoot()`：默认皮肤**移除** `data-skin`，其它写入；明暗用 `html.classList` 的 `light`/`dark` |
| 持久化 | 同上 L88/L108-L114/L160-L161 | `localStorage['intellect-ui-theme']`（明暗偏好）、`localStorage['intellect-ui-theme-skin']`（皮肤）；**stored 优先于 defaultSkin** |
| 挂载点 | `src/app.tsx` L88-L103 `RootProvider` | 当前只传 `defaultTheme={ThemeEnum.Dark}` 与 `storageKey="intellect-ui-theme"`，**未传 `defaultSkin`** |
| 用户入口 | `src/layouts/components/header.tsx` L156；`src/pages/admin/layouts/navigation-layout.tsx` L180 | 顶栏 `SkinMenu`；内部 `SkinGrid`（radiogroup + roving tabindex，悬停预览不提交） |
| 品牌开关 | `src/utils/brand.ts` | `VITE_BRAND=default|tgc`；`isBranded`；`brandLogo()`/`brandFavicon()` 走 `public/brand/tgc/` |
| 品牌资产 | `public/brand/tgc/` | `logo.png`（官方 2000px 标准色）、`logo.svg`（几何近似）、`favicon-32/64/180/512.png` |
| 构建注入 | `vite.config.ts` L156/L167 | 按 `VITE_BRAND` 取 brandId 与页面 title |

## 2. 校验链路（改动即门禁）

| 脚本 | 作用 | 与本模块关系 |
|---|---|---|
| `scripts/check-skins.mjs` | 两段齐全、light 段必须带 `:not(.dark)`、两段都覆盖 L1 全量、取值格式、死键、品牌镜像、index.ts 静态 import、孤儿 CSS、palette 与真实值一致 | **主要门禁**，新增皮肤必须通过 |
| `scripts/check-color-tokens.mjs` | ts/tsx 里禁止裸 hex 与默认调色板类，基线条目只减不增 | 只扫 `src/**/*.ts(x)`，皮肤 CSS 不受影响 |
| `npm run type-check` | 串联两个脚本 + `tsc --noEmit` | 交付前必跑 |
| `npm run lint` | eslint + oxlint | 改动文件须零错误 |
| `npm test` | jest（含 `theme-provider.test.tsx`、`skin-menu.test.tsx`、`brand.test.ts`） | 皮肤相关单测须保持通过 |

### L1 变量清单（24 个，两段必填）与格式

| 分组 | 变量 | 格式 |
|---|---|---|
| 背景 | `--bg-base` `--bg-component` `--bg-card` `--background-inverse-standard` `--background-inverse-strong` | color |
| 背景（三元组） | `--bg-canvas` `--bg-list` | rgb |
| 文本 | `--text-primary` `--text-secondary` | rgb |
| 文本 | `--text-disabled` `--colors-text-neutral-strong` | color |
| 描边 | `--border-default` `--border-accent` `--border-button` | color |
| 强调 | `--accent-primary` `--accent-primary-text` | rgb |
| shadcn 兼容 | `--primary` `--muted` `--accent` `--popover` `--destructive` `--sidebar-background` `--sidebar-foreground` | hsl |

品牌镜像（覆盖 `--accent-primary` 时强制）：`--trae-green` `--trae-green-bright` `--trae-green-glow` `--trae-green-soft`（color）。

死键（禁止覆盖）：`--background` `--foreground` `--card` `--secondary` `--border`。

## 3. 设计包取值（来自 `tgc-aihub-web/vendor/sanzhi-uiux/design-tokens.css`，v1.3）

| 角色 | 浅色 | 深翠 |
|---|---|---|
| 品牌 | `#00773D`（`0 119 61`） | `#3CDB8A`（`60 219 138`） |
| 品牌深 | `#006232` | `#6BE6A8` |
| 纸感底 | `#FAF9F6` | `#0C1F15` |
| 卡片面 | `#FFFFFF` | `#12291C` |
| 次级面 | `#EEF4F0` | `#1A3526` |
| 正文墨 | `#1A2E22`（`26 46 34`） | `#E6F0EA`（`230 240 234`） |
| 次文 | `#5C6E63`（`92 110 99`） | `#A7BCAF`（`167 188 175`） |
| 描边 | `#D7E2DB` | `#2A4A36` |

hsl 换算（node 实测）：`#00773D → 150.8 100.0% 23.3%`；`#3CDB8A → 149.4 68.8% 54.7%`。

## 4. 运行环境（真实运行库）

| 层 | 事实 |
|---|---|
| 本地 dev | `npm run dev`（vite, `--host`）；`npm run dev:all` 附带 BFF |
| 本地产物 | `npm run build`（`vite build --mode production`）→ `dist/`；可用 `npx vite preview` 起静态服务 |
| 品牌构建 | `VITE_BRAND=tgc npm run build` 才会切到校徽与「三峡职大AI中台」字标 |
| 本机浏览器 | **无任何浏览器/Playwright/Puppeteer**（`which chromium|google-chrome|firefox` 全空，python playwright 未安装）→ R1「真实 UI 截图」在本机不可执行，按 R6 记受限注记；以「served bundle 反查 + jsdom DOM 断言」替代技术印证，目视验收转交有浏览器的环境 |
| 集群实例 | tgc 实例部署链为 Jenkins→Harbor→ArgoCD（见 tgc-aihub-web `docs/tgc-deployment-chain.md`），本轮不改版本号、不触发发布 |

## 5. 基线事实（改动前实测）

- `node scripts/check-skins.mjs` → 3 套皮肤通过（`skins ok: 3 套皮肤(2 套自定义 CSS)通过校验`）
- `grep -r "data-skin='tgc'" src` → 0 命中（皮肤不存在）
- `src/app.tsx` 的 `ThemeProvider` 无 `defaultSkin` → 任意实例默认都是 `default` 皮肤
- `manifest.json` 只有 default / ocean / graphite

## 6. 风险与观察点

1. `check-skins.mjs` 对非白名单变量只告警不阻断 → P0 只覆盖 L1，圆角/字体/金色留给 P1。
2. palette 四色必须与 CSS 实际值逐字一致（`--bg-base` / `--bg-component` / `--accent-primary` / `--text-primary`）。
3. 深色下 `--accent-primary` 必须提亮（`3CDB8A`），否则深翠底上对比不足。
4. `defaultSkin` 只在 localStorage 无值时生效 → 存量浏览器不会自动切换，需在手册与验收中写明。
5. 皮肤 id `tgc` 满足 `^[a-z][a-z0-9-]*$`。
