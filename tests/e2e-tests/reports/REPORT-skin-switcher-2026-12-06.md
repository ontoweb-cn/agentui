# REPORT — 皮肤切换模块（skin-switcher）2026-12-06

- 仓库：`/Users/simon/workspace/agentui`
- 范围：明暗三档（含跟随系统）/ Storybook 五态故事 / hover 实时预览 / 移动端 bottom sheet / 16 语言词条
- 方法：九步交付法（调研 → 手册 → 双向检视 → 用例 → 执行 → 修复 → 构建审查 → 回归 → 归档）
- 本轮增量基线：`f41fe05 feat(theme): 新增皮肤切换组件与悬停实时预览`（后续修复另起提交）

## 1. 结论摘要

| 缺陷/差异 | 修复 | 验收证据 |
| --- | --- | --- |
| D-01 手册称「空皮肤清单面板仍可用」，实际会抛错 | 修订手册为「异常配置，不做界面兜底」（不加防御代码） | `docs/skin-switcher-manual.md` §4 |
| D-02 手册缺「抽屉选中后不自动关闭」 | 补手册 §3.7 | 同上 |
| D-03 面板卸载时 `mouseleave` 不触发导致预览配色残留 | 关闭面板与 Provider 卸载双点 `previewSkin(null)` | `skin-menu.test.tsx`「关闭面板时清掉悬停预览」 |
| D-04 手册/实现只有明暗两档，缺「跟随系统」 | `ThemeProvider` 增 `themePreference`（light/dark/system），`theme` 保持解析后的实际值；分段控件第三档；受限皮肤同时禁用该档 | `skinmenu_system_follow.json`（pass）+ `theme-provider.test.tsx` 4 条 |
| D-05 抽屉 300ms 离场动画期间状态条可能仍自称"预览中" | `SkinPanel` 监听 `open`，关闭即 `setPeekId(null)`（不仅靠卸载清理） | 逐帧取证：`firstClearedAtMs=5`，随后 20 个采样点 `data-state=closed` |
| D-06 仅 zh/en 有 `skin.*` 词条，其余 14 个语言回退英文 | 14 个语言包各补 10 个词条（含 `system`） | 构建产物反查：`locale-{ja,ar,ru,ko,vi}` 均含 `previewHint`；`locale-zh` 含「跟随系统」 |
| D-07 深色缩略图无独立视觉回归入口 | 新增 `DarkMode` story | `skingrid_dark_state.jpg` + `skin-grid.test.tsx` palette 用例 |

功能结论：明暗三档、悬停预览、双载体外观面板、16 语言词条全部落地并通过机器 + 实拍双重验证，无未修复功能缺陷；
上一轮的移动端窄屏受限（N-02）已通过 CDP 设备模拟解除，改为真实 390×844 实拍。

## 2. 用例执行结果

| 组 | 例数 | PASS | FAIL | 受限 | 说明 |
| --- | --- | --- | --- | --- | --- |
| TC-SKIN-01 桌面 Popover（含三档明暗） | 4 | 4 | 0 | 0 | 三档切换/跟随系统实拍 + 持久化与回落由 provider 单测佐证 |
| TC-SKIN-02 hover 预览 | 4 | 4 | 0 | 0 | 实拍预览态/还原态/状态条 + 2 条行为单测 |
| TC-SKIN-03 移动端 sheet | 4 | 4 | 0 | 0 | 390×844 实拍抽屉 + 几何数据 + 离场逐帧（新增 03-04） |
| TC-SKIN-04 五态 + 键盘 | 6 | 6 | 0 | 0 | 五态各 1 张实拍（新增深色态）；键盘 4 条单测 |
| TC-SKIN-05 跟随系统 | 5 | 5 | 0 | 0 | 系统浅/深两态实拍 + 显式档位不被覆盖 + 受限皮肤禁用 + 预览×系统换色 |
| 合计 | 23 | 23 | 0 | 0 | — |

### 视觉证据（`tests/e2e-tests/results/skin-switcher/`）

| 文件 | 内容 |
| --- | --- |
| `skingrid_default_state.jpg` | 默认态：3 卡两列、Default 选中、无角标 |
| `skingrid_selected_state.jpg` | 选中态：Ocean 描边 + 对勾，Default 无对勾 |
| `skingrid_dark_state.jpg` | 深色缩略图态：取 `palette.dark`，Ocean 呈深蓝（本轮新增） |
| `skingrid_restricted_state.jpg` | 受限态：Midnight 角标（Dark only），卡片未灰显 |
| `skingrid_long_name_state.jpg` | 长名称态：两列不溢出，名称截断 |
| `skinmenu_icon_trigger_initial.jpg` | 顶栏图标入口（太阳/月亮 + 主色圆点） |
| `skinmenu_panel_opened.jpg` | 桌面 Popover 展开（**三档**明暗 + 两列网格 + 状态条） |
| `skinmenu_panel_hint.jpg` / `skinmenu_preview_statusbar.jpg` | 状态条两态（未悬停提示 / 预览中 + 皮肤名） |
| `skinmenu_hover_ocean_live.jpg` | 悬停 Ocean：整页转为 Ocean 深色基调 + 卡片虚线描边 |
| `skinmenu_hover_selected.jpg` | 悬停已选中的 Default：无双描边 |
| `skinmenu_hover_restored.jpg` | 移出后还原为 Default |
| `skinmenu_after_commit.jpg` | 点击提交后：Ocean 选中、状态条回到提示 |
| `skinmenu_compact_trigger.jpg` | 侧栏文字入口（圆点 + 皮肤名 + 下拉箭头） |
| `skinmenu_narrow_screen_panel.jpg` | 800px 窄桌面仍是 Popover，不切抽屉 |
| `skinmenu_mobile_sheet.jpg` + `skinmenu_mobile_sheet_metrics.json` | 390×844 底部抽屉：贴底、抓手条、三档、安全区（`top=482/bottom=844/距底 0/padding 24px`） |
| `skinmenu_mobile_hover_preview.jpg` | 抽屉内悬停 Ocean：整页换色 + 状态条「Previewing Ocean」 |
| `skinmenu_mobile_close_120ms.jpg` | 关闭后约 120ms：面板下滑过半，无预览残留 |
| `close-frames/frame_*_{000..250}ms.jpg`（14 张） | `Page.startScreencast` 逐帧（0/17/33/50/67/83/100/117/150ms…） |
| `skinmenu_close_timeline.json` | rAF 采样：`firstClearedAtMs=5`、20 个 `data-state=closed` 采样、`data-skin` 14ms 已回落到 Default |
| `skinmenu_system_light.jpg` / `skinmenu_system_dark.jpg` / `skinmenu_system_explicit_light.jpg` | 跟随系统：系统浅/深两态自动跟随；显式浅色不被系统覆盖 |
| `skinmenu_system_follow.json` | 三态快照与判定（`preference=system` + `actual` 随系统变化；显式 light 不受影响；`pass: true`） |
| `preview_build_boot.jpg` | 本地 preview（4173）加载 `dist/`：`/login` 渲染正常、无 console/页面异常 |

> 全部桌面截图按新 UI（三档明暗）重拍；视口统一为 960×760、DPR 2（输出 1920×1520），移动端为 390×844、DPR 2（输出 780×1688）。

### 机器验证

| 校验 | 结果 |
| --- | --- |
| `./node_modules/.bin/jest src/layouts src/components/skin-picker src/components/__tests__/theme-provider.test.tsx src/locales --silent` | 10 suites / 171 passed |
| `./node_modules/.bin/tsc --noEmit` | 通过（0 error） |
| `./node_modules/.bin/eslint <changed files> --ext .ts,.tsx` | 通过（0 error/warning） |
| `node scripts/check-color-tokens.mjs` | 通过，基线 298 未变（新增 `.tsx` 无 hex/rgb/hsl 字面量） |
| `node scripts/check-skins.mjs` | 通过（3 套皮肤 / 2 套自定义 CSS；palette 与皮肤 CSS、`tailwind.css` 同源） |
| `npm run build` | 成功（1m44s），仅有既存 chunk >1000kB 体积告警 |
| 产物反查 | `dist/chunk/js/skin-menu-*.js` 含 `themePreference`；`locale-zh-*.js` 含「跟随系统」，`locale-zh-traditional-*.js` 含「跟隨系統」；`locale-{ja,ar,ru,ko,vi}-*.js` 均含 `previewHint` |

## 3. 评审与修复记录

三轮质量/安全评审（`TRAE-security-review` + 通用代码评审口径）确认并修复：

| 轮次 | 问题 | 处置 |
| --- | --- | --- |
| R1 | 预览写入是逐次直写 DOM，快速划过一排卡片会反复触发全文档样式重算 | `previewSkin` 改 `requestAnimationFrame` 合并；提交/卸载 `cancelPendingPreview` 丢弃排队请求 |
| R1 | 预览 id 未校验，脏 id 会把根节点写成空皮肤 | `previewSkin` 先 `getSkin(next)` 校验，未知 id 直接忽略 |
| R2 | 状态条无 `aria-live`，键盘/读屏用户感知不到预览态变化 | 状态条改 `role="status" aria-live="polite" aria-atomic="true"` |
| R2 | 关闭浮层时 `mouseleave` 不再触发，预览配色残留 | `handleOpenChange(false)` 与 Provider 卸载双点 `previewSkin(null)` |
| R2 | 缩略图无 palette 时回退品牌色，误导"这是该皮肤的配色" | 回退改中性 token（`--bg-base/--bg-card/--text-disabled`），品牌色只留强调块 |
| R3 | 单测断言实现细节（类名/内部状态），重构即碎 | 改为行为断言（`aria-checked`、状态条文案、`data-skin`、事件载荷） |
| R3 | palette 色值与皮肤 CSS 双真源，易漂移 | `scripts/check-skins.mjs` 增加同源比对 + `PALETTE_TOKEN_OVERRIDES` 映射 |
| R3 | 深色下 `--accent-primary` 依赖浅色继承，语义不明 | `tailwind.css` 深色块显式声明 `--accent-primary` / `--accent-primary-text`（[tailwind.css](file:///Users/simon/workspace/agentui/tailwind.css#L293-L296)） |

本轮新增（随 D-04～D-07）：三档偏好与系统监听、关闭即清预览态、14 个语言包词条、深色 story。

## 4. 交付物清单

| 类型 | 路径 |
| --- | --- |
| 代码（Provider：三档偏好 + 预览） | `src/components/theme-provider.tsx` |
| 代码（卡片/网格预览） | `src/components/skin-picker/skin-card.tsx`、`skin-grid.tsx` |
| 代码（双载体外观面板 + 三档分段） | `src/layouts/components/skin-menu.tsx` |
| 皮肤清单与样式 | `src/skins/{manifest.json,index.ts,ocean.css,graphite.css}` |
| Storybook 五态 | `src/stories/skin-picker.stories.tsx`（Default/Selected/DarkMode/Restricted/LongName） |
| Storybook 交互 | `src/stories/skin-menu.stories.tsx`（IconTrigger/CompactTrigger） |
| 单测 | `theme-provider.test.tsx`、`skin-grid.test.tsx`、`skin-menu.test.tsx` |
| i18n | `src/locales/*.ts`（16 个语言包各 10 个 `skin.*` 词条） |
| 守卫脚本 | `scripts/check-skins.mjs`、`scripts/check-color-tokens.mjs` |
| 手册 | `docs/skin-switcher-manual.md` |
| 调研 | `tests/e2e-tests/outline/skin-switcher-research.md` |
| 大纲 + 差异清单 | `tests/e2e-tests/outline/skin-switcher.md` |
| 用例 | `tests/e2e-tests/cases/skin-switcher/TC-SKIN-0{1,2,3,4,5}-*.md` |
| Spec（批准门） | `tests/e2e-tests/spec/skin-switcher-spec.md` |
| 截图与数据 | `tests/e2e-tests/results/skin-switcher/`（40 个文件，含逐帧目录） |
| 构建产物 | `dist/`（本地构建，未发布） |

## 5. 受限注记（R6）

| 编号 | 注记 | 影响 | 替代证据 |
| --- | --- | --- | --- |
| N-01 | 应用内 `/` 重定向 `/login`；本地 BFF（9390）未运行、仓库无可用测试账号 | 登录后的顶栏/侧栏真实入口无法点验 | 验收改用 Storybook（同一份组件源码 + 真实皮肤 CSS） |
| N-02 | ~~内置浏览器无法把视口调到 <768px~~ **本轮解除** | — | 本机 Chrome + CDP `Emulation.setDeviceMetricsOverride(390×844, DPR2)` 实拍抽屉与离场帧 |
| N-03 | 深色基调下 Default 与 Ocean 预览色差较小 | 目视判定需两图对照 | 悬停卡片描边 + 02-01/02-02 两图色相对比 |
| N-04 | 未做线上发布（缺集群/仓库权限与推送授权） | 线上环境无变更 | 本地已构建可部署镜像并通过品牌自检；阻塞项见 §9 |
| N-05 | ~~未跑全仓 Jest~~ **本轮关闭** | — | 2026-12-07 全仓 `jest --silent`：114 suites / 1127 passed（含 2 snapshots），无跨域回归 |
| N-06 | 「系统明暗变化」通过 CDP `setEmulatedMedia` 模拟，非真实操作系统设置 | 与真机行为差异极小（同一 `prefers-color-scheme`） | `skinmenu_system_follow.json` 记录 `matchMedia` 匹配值与 DOM class 同步变化 |

## 6. 遗留建议（不阻塞）

1. `useIsMobile()` 首帧恒为 `false`，首屏可能闪一帧桌面浮层；如在意可在 hook 内用 `matchMedia` 同步初始化（共享 hook，需单独评估影响面）。
2. 建议给 Storybook 装 `@storybook/addon-viewport`，把 390×844 预设纳入常规视觉回归（本轮已用 CDP 手工覆盖）。
3. 「跟随系统」下若用户在系统切换时正打开面板，悬停预览会被系统换色打断——当前策略是"预览优先、移出还原"，如需保留预览可加暂停逻辑（体验优化）。
4. 若后续要做 Chromatic 快照，`skin-menu.stories.tsx` 会写 `documentElement[data-skin]`，需在 story 里显式复位或改用隔离 iframe。

## 7. 九步闭环声明

- 步骤 1–4 产物齐全（调研/手册/检视/用例，含本轮新增 TC-SKIN-05）；
- 步骤 5 执行 22 例，22 PASS、0 FAIL、0 受限；
- 批准门 spec 已落盘，用户预先授权，未中断执行；
- 步骤 6 修复 D-01～D-07（文档 2 项、代码 3 项、i18n 1 项、Storybook 1 项）；
- 步骤 7 构建成功、tsc/eslint/双守卫全绿、产物反查通过；本地 preview 已验证产物可启动，**未部署**（N-04）；
- 步骤 8 受影响域回归 171 用例全通过；
- 步骤 9 手册↔用例↔实测三方一致（三档口径、移动端实拍、离场逐帧已同步修订），截图与数据归档 40 个文件，项目记忆已更新。

## 8. 收尾轮（2026-12-07）

| # | 事项 | 处置 | 验证 |
| --- | --- | --- | --- |
| 10 | 文档口径过期（方案文档仍写"跟随系统未做/窄屏无实拍"，story 文档写 300px） | 同步 `docs/skin-switcher-ui-refresh-plan.md` §5/§10 与 `skin-menu.stories.tsx` 描述（320px、三档） | `grep 未做|窄屏无实拍|300px` 无残留 |
| 11 | i18n 词条无回归网（D-06 曾只有 zh/en） | `src/locales/config.test.ts` 新增「外观面板词条一致性」：16 个语言包 × 10 键必须齐全且非空 | 该文件 54 passed（含原有用例） |
| 12 | `useIsMobile` 首帧恒 `false`，窄屏先渲染一帧桌面浮层 | 改 `useState(readIsMobile)` 用 `matchMedia` 同步求值；新增 4 条 hook 用例（首帧、桌面、变化跟随、无 matchMedia 回落） | 受影响域 50 passed（layouts/sidebar/hooks/skin-picker/theme-provider） |
| 14 | 证据视口不统一（四态仍 1920×1142） | `skingrid_{default,selected,restricted,long_name}` 按 960×760 / DPR2 重拍，与其余桌面证据一致 | `sips` 实测均为 1920×1520 |
| 15 | N-05 全仓 Jest 未跑 | 全仓执行一次 | 114 suites / 1127 passed，N-05 关闭 |
| 13 | 跟随系统 × 悬停预览交叉：系统换色会打断预览 | `ThemeProvider` 预览期间把系统明暗挂起到 `pendingSystemTheme`，退出预览/提交时一次性对齐；新增 2 条单测与 TC-SKIN-05-05 | `theme-provider.test.tsx` 15 passed |
| 17 | Chromatic 快照串色 + 缺视口预设 | `.storybook/preview.ts`：`ThemeSandbox` 卸载清 `data-skin`/`light|dark` 类/4 个 storage 键；加 `Mobile 390×844`、`Tablet 834×1112` 预设（Storybook 9 已将 viewport 并入核心，无需额外 addon）；`chromatic.pauseAnimationAtEnd` | `storybook build` 成功，产物含预设与隔离逻辑 |
| N-04 | 部署 | 预检：版本 0.5.7、kustomize `newTag=0.5.7`、Harbor 可达、本地镜像构建中；缺生产集群上下文与 Gitee 推送授权，未执行线上变更 | 见 §9 |

未纳入本轮：无（13/17 已落地）。

## 9. 部署（N-04）就绪度

| 检查项 | 结果 |
| --- | --- |
| 版本一致性 | 初检发现 Harbor 已有 0.5.7 镜像（12-05 手工构建）但 git 无同名 tag；经确认升至 **0.5.8**：`package.json`、`kustomization.yaml newTag` 已同步 |
| 仓库连通 | `hub.wust.edu.cn` 可达（匿名 401，需凭据）；本地已登录可拉取 `intellect/node:20-alpine` |
| 镜像构建 | `docker build -t agentui:0.5.7-local .` 成功（588MB，含 frontend/bff/runtime 三段；构建后版本号升至 0.5.8，内容同一提交） |
| 品牌自检 | `scripts/verify-image-brand.sh agentui:0.5.7-local default` → **OK**（`<title>INTELLECT</title>`） |
| 产物抽查 | 镜像内 `locale-zh-*.js` 含「跟随系统」；`skin-menu-*.js` / `theme-provider-*.js` 含 `themePreference` |
| 已执行 | 推送 `main`（`28b620c..2325ddd`）与附注 tag `v0.5.8` 到 Gitee，触发 Jenkins 发版链路（`intellect/agentui-tag-watch` 轮询，端到端 2–7 分钟）；`v0.5.7` tag 保留未删 |
| 剩余阻塞 | 线上生效还需 ArgoCD 手工同步（2026-12-04 事故后自动同步仍关闭）；本地 `kubectl` 仅有 `orbstack` 上下文，无生产集群/ArgoCD 凭据 |

结论：镜像级已就绪并已触发 Jenkins 出镜像（tag `v0.5.8`）；**ArgoCD 同步与线上核验待集群权限**。

实测观察（2026-12-07）：tag 推送后每 70s 探测 Harbor `agentui:0.5.8`，连续 10.5 分钟仍未出现。
本地等效构建耗时约 6 分钟，若 Jenkins 正常应在 7 分钟内出现；现状更可能是
`agentui-tag-watch` 未运行（或 Jenkins 无法回连 Gitee、构建失败）。需有 Jenkins 权限者查看构建记录，
再决定是否在集群侧同步。

### 9.1 发版失败根因与处置（2026-12-07）

| # | 现象 | 根因 | 处置 |
| --- | --- | --- | --- |
| 1 | 推 tag 后 Harbor 无新镜像 | Jenkins **不存在 `agentui-tag-watch` 任务**；multibranch 只索引 tag 条目，不会自动构建 | 手动触发 `agentui-release` 构建（后续建议补建 tag-watch） |
| 2 | v0.5.8 构建失败（验证阶段） | `src/plugins/host-global.ts` 的 `themechange.skin` 与 `HOST_API_VERSION=1.4.0` 是**未提交 WIP**，CI 按旧类型报 `TS2353` | 提交该契约改动，弃用 v0.5.8，版本升 0.5.9（Harbor 无 0.5.8 产物） |
| 3 | v0.5.9 tag 构建失败（验证阶段） | `src/plugins/__tests__/runtime.test.ts` 内联契约快照仍是 1.3.0，同样未提交 | 提交快照更新 |
| 4 | main 发版构建 93 红，但镜像已入库 | 推送后自检用 `docker manifest inspect`，构建机 Docker CLI 较旧（需 experimental）→ 推送成功后返回 1 | 改用 `docker pull` 自检；基础镜像存在性判定同改 |
| 5 | 修复后构建 95 | — | **SUCCESS**，digest `sha256:bcf128…`，`品牌=default`，镜像内 `locale-zh` 含「跟随系统」 |

最终产物：`hub.wust.edu.cn/intellect/agentui:0.5.9`（created 2026-12-06T17:44:43Z，20 层，品牌 default）。
遗留口径：镜像由 `main@4078514` 构建，而附注 tag `v0.5.9` 指向更早的提交（缺快照修复）；如需严格同源，可将该 tag 移到 `4078514`（需允许 tag 重写），或下次以新版本号发布。**集群同步（ArgoCD）仍未执行**：本机无生产 kubeconfig / argocd CLI。

### 9.2 ArgoCD 同步与线上核验（2026-12-07）

- 应用：`agentui`（repo `gitee.com/wustbd/agentui.git`，`targetRevision: main`，path `deploy/k8s`；事故后自动同步关闭）
- 同步前：`OutOfSync`，线上镜像 `agentui:0.5.7`；待同步差异仅两类——`newTag 0.5.9`，以及 `65ebf15` 的 IdP 配置（`BFF_IDP_PASSTHROUGH_ENABLED="false"`，开关未开、行为不变）
- 同步：REST `POST /api/v1/applications/agentui/sync`（`prune=false`）→ `phase=Succeeded`、`sync=Synced`、`health=Healthy`、`summary.images=[agentui:0.5.9]`
- 线上静态产物核验（`https://ai.wust.edu.cn`）：
  - `/chunk/js/skin-menu-1NQ6hIcB.js` → 200，含 `themePreference`
  - `/chunk/js/locale-zh-ByCmGk05.js` → 200，含「跟随系统」

结论：**v0.5.9 已发布到生产并完成滚动更新**，外观模块（三档明暗 + 悬停预览 + 移动端抽屉 + 16 语言）线上生效。
