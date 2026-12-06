# 皮肤切换模块 调研笔记（步骤 1）

- 模块：`<module>` = skin-switcher（外观入口：明暗模式 + 皮肤）
- 仓库：`/Users/simon/workspace/agentui`（React 18 + Vite 7 + Tailwind 3 + Radix，Jest + jsdom）
- 本轮范围：Storybook 四态故事、hover 实时预览、移动端 bottom sheet
- 采集时间：2026-12-06

## 1. 组件树与数据流

```
ThemeProvider (src/components/theme-provider.tsx)
├─ state: theme / skin；写 localStorage(`${storageKey}` / `${storageKey}-skin`)
├─ 副作用: html.classList[light|dark]、html[data-skin]（default 皮肤不写属性）
├─ 事件: emitHostEvent('themechange', {theme, skin})  // 运行时插件契约
└─ 出口: useTheme() / useSkin() / useIsDarkTheme()

SkinMenu (src/layouts/components/skin-menu.tsx)   ← 入口 UI
├─ Trigger: Button（icon: 明暗图标 + 皮肤主色圆点 / compact: 皮肤名 + 箭头）
├─ 明暗分段: 受当前皮肤 modes 约束（不允许的一侧 disabled）
├─ SkinGrid (src/components/skin-picker/skin-grid.tsx)  radiogroup + roving tabindex
│  └─ SkinCard (skin-card.tsx)  双色预览条 + 名称 + 选中对勾 + 受限角标
└─ 载体: 桌面 Popover / 移动端 Sheet（本轮新增）
```

接入点（两处，均已替换旧 `theme-button.tsx`）：
- `src/layouts/components/header.tsx`（icon 变体）
- `src/pages/admin/layouts/navigation-layout.tsx`（compact 变体）

## 2. 皮肤数据与 CSS 约束

| 文件 | 作用 |
| --- | --- |
| `src/skins/manifest.json` | `defaultSkinId` + 3 套皮肤（default/ocean/graphite），含 `preview: [浅色色, 深色色]`，可选 `modes` |
| `src/skins/index.ts` | `SKINS` / `DEFAULT_SKIN_ID` / `getSkin()`，静态 import `ocean.css`、`graphite.css` |
| `src/skins/*.css` | 两段选择器：`:root[data-skin='x']:not(.dark)` 与 `:root[data-skin='x'].dark` |

守卫脚本（改动后必须仍通过）：
- `node scripts/check-color-tokens.mjs`：ratchet 基线 298；`.tsx` 禁 hex/rgb()/hsl() 字面量（story/测试夹具一律用 `var(--token)`）
- `node scripts/check-skins.mjs`：light 段必须带 `:not(.dark)`；L1 变量两段齐全

## 3. 交互载体与技术前提

| 需求 | 现有可用件 | 结论 |
| --- | --- | --- |
| 桌面浮层 | `src/components/ui/popover.tsx`（Radix popover 1.1.4，Content `role="dialog"`、`sideOffset=4`） | 沿用 |
| 移动端抽屉 | `src/components/ui/sheet.tsx`（Radix dialog，`side: bottom`，默认带关闭按钮，需 `SheetTitle` 保 a11y） | 新增 `side="bottom"` 用法 |
| 断点判定 | `src/components/hooks/use-mobile.tsx` → `useIsMobile()`，`matchMedia('(max-width: 767px)')` | 复用，不新建 hook |
| 故事基线 | `src/stories/*.stories.tsx`（19 个），`@storybook/react-webpack5` 9.1.4，`tags: ['autodocs']`，`fn()` 来自 `storybook/test` | 沿用既有写法 |
| i18n | `skin.title/mode/skins/light/dark/lightOnly/darkOnly`（zh/en 已就绪） | 无新增 key |

## 4. 运行库与真实运行确认

| 项 | 实测 |
| --- | --- |
| 前端 dev | `npm run dev` → Vite 7.3.0，`http://localhost:9391/`，HTTP 200 |
| 登录门槛 | `/` 重定向 `/login`；BFF（9390）未运行，页面报 `/api/bff/admin/wizard/status` 500；仓库无可用测试账号 → **应用内 UI 无法自动化登录**（记为 R6 注记） |
| Storybook | `npm run storybook` → `http://localhost:6006/`，无需登录，加载真实组件与真实皮肤 CSS |
| 单测 | `npx jest <paths> --silent`，jsdom + i18n（`jest-setup.ts` 用 en 资源） |

结论：功能验收以 **Storybook 真实渲染 + Jest 断言** 为主证据；应用内（登录后）路径标注为受限项，不伪造通过。

## 5. 关键实现决策（本轮新增）

1. **hover 预览不走 React state**：`previewSkin(id|null)` 直接改写 `html[data-skin]`，不写 storage、不发 `themechange`。走 state 会让整棵子树随每次悬停重渲，且会污染"已提交皮肤"语义。
2. **受限皮肤不预览**：其配色未针对当前明暗适配，预览出来是会误导的中间态；受限角标已表达该限制。
3. **关闭即还原**：浮层/抽屉关闭时显式 `previewSkin(null)`——内容卸载后 `mouseleave` 不再触发，不显式处理会残留配色。
4. **载体共用一个面板**：`SkinPanel` 由 Popover 与 Sheet 复用，避免两处键盘语义/预览行为漂移。
5. **Storybook 四态用夹具而非真实皮肤**：受限/超长名称在 manifest 中不存在，夹具色值一律 `var(--token)` 以绕开色值守卫。

## 6. 风险清单

| # | 风险 | 处置 |
| --- | --- | --- |
| R-1 | 预览期间切换明暗：Provider effect 重写 `data-skin` 为已提交皮肤 | 视为预览结束，符合预期；用例覆盖 |
| R-2 | `useIsMobile` 首帧为 false（SSR/首渲染），桌面浮层可能闪现一帧 | 记录为已知行为，不阻断 |
| R-3 | 应用内登录不可达（BFF 未起） | R6 注记，验收改用 Storybook |
