# 调研笔记：tgc 品牌门户（sanzhi 风格 + D5 锁定卡 + 品牌包）

> 九步交付①调研｜2026-12-10｜分支 `feat/tgc-aihub-ui-san`（6ebefec=A+B、102f99f=D5、品牌包迁移未提交）

## 1. 模块边界

对用户可见的三块：

1. **aihub.html 独立入口门户**（五中心顶栏 + 中心页 + launcher 卡片）——tgc 品牌构建下呈现 sanzhi 家族风格；
2. **主 SPA 的 /aihub/* 路由**（同 pages 树）——缺省品牌渲染零变化；
3. **登录页（login-next/admin）品牌元素**——产品名/大标题走品牌包 env。

构建期机制（无 UI）：品牌包注入（Jenkins BRAND_PACK_DIR → Dockerfile ARG → vite env）、
第四道防呆、verify-image-brand.sh 形态门槛。

## 2. 前端组件树/取数链

| 面 | 组件 | 依据 |
|---|---|---|
| 门户壳 | `src/aihub/aihub-root-layout.tsx`（isBranded 分流）、`aihub-topbar.tsx`（校徽 brandLogo/产品名 brandAppName/校训 brandEyebrow/五中心 tab pathMap） | html[data-brand='tgc'] 作用域 |
| 令牌 | `src/aihub/theme.css`（仅 aihub 入口 import；思源宋体 fontsource 600） | shadcn HSL + RAGFlow 语义别名 + tgc 扩展轨 |
| 中心页 | `src/ee/features/tgc-aihub/pages/center.tsx`（HubLayout variant='san'）、`launcher.tsx`（双轨：isBranded=san 卡+锁定卡 / 缺省=原 outline Button） | D1/D5 |
| 锁定态 | `nav.ts centerEntriesWithLockState`（锁定=feature-off；加载中暂不渲染）+ launcher 点击 sonner toast `portal.lockedHint` | D5 |
| 品牌取数 | `src/utils/brand.ts`（BRAND/isBranded/brandAppName/brandTitle/brandEyebrow/brandUniversity/brandLogo/brandFavicon，VITE_BRAND_* env） | D-A |
| 登录页 | `src/pages/login-next/index.tsx`、`src/pages/admin/login.tsx`（brandAppName/brandTitle） | 既有机能 |

## 3. 构建/部署链（真实运行库口径）

- **本地运行库**：vite dev `:9391`（PID 8868，随工作树热跟随）+ BFF `:9390`（PID 69699）；
  登录态已失效（SSO），无凭据 → 门户内页 UI 实测受限（R6 注记）。
- **构建产物链**：`npm run build` → `dist/`；tgc 部署形态 = `deploy/Dockerfile`（tgc-aihub-web 仓）
  以 aihub.html 为 index；CI 链 = Jenkinsfile（BRAND_PACK_DIR 第四道防呆 → cp assets →
  Groovy 解析 brand.env → docker build --build-arg）→ `deploy/subpath/Dockerfile` ARG/ENV 透传
  → `verify-image-brand.sh`（title + brand/tgc 引用）。
- **品牌包真源**：tgc-aihub-web 仓 `brand/tgc/{assets,brand.env}`（e72ad77）。

## 4. 环境基线

- node 20 宿主（CI parity：type-check/jest 本地同版本跑）；
- 字体：@fontsource/noto-serif-sc 600（unicode-range 切片，构建产物 woff/woff2）；
- jest esbuild transformer 把 import.meta.env 映射 process.env（brand.test 的 withEnv 模式）。

## 5. 风险/受限预判

- 门户内页截图级 E2E 需登录态（无凭据）→ 组件级渲染验证（jest + Testing Library，
  withEnv 模拟 VITE_BRAND=tgc）+ 构建产物形态检查作技术印证，R6 注记登记；
- dev server 长驻旧进程（周三启动）：品牌包改动后 vite 热跟随，但 **主 SPA dev 端口无品牌 env**——
  tgc 登录页实测需第二实例带 env 启动（端口自动递增）。

## 6. 步骤③手册↔代码双向检视——差异清单（2026-12-10）

| # | 差异 | 定性 | 处置 |
|---|---|---|---|
| 1 | 手册初稿写「知识中心页签直接进入知识区」「头像进用户设置」——独立入口（aihub.html portal router）未挂载 /knowledge、/user-setting 路由，点击经 `*` 兜底回开发中心 | 既有 IA 缺口（P1 既知，非本模块引入）；代码行为如实 | 手册改为「已知限制」如实呈现（§5）；代码不在本模块修（登记 tgc-aihub-web docs 遗留项） |
| 2 | 手册初稿未覆盖窄屏行为（标语隐藏/页签图标化/校徽隐藏） | 手册遗漏 | 手册 §5 补条目（aihub-topbar responsive 类核对） |
| 3 | 「模型市场」入口 label 与 nav.ts D29-A 一致，初稿无差异 | — | — |
| 4 | 其余手册口径逐条对上代码：三态卡片（launcher 双轨+locked 分支）、锁定点击 toast（sonner lockedHint）、15s 重试（refetchInterval）、裸地址 index redirect、深链回落（resolveCenterFromPathname+Navigate）、CI 缺包防呆（Jenkinsfile 第四道）、品牌元素取数链（brand.ts→env） | 一致 | — |

## 7. 步骤⑤执行补录——双品牌构建产物形态（技术印证）

| 检查项 | 缺省构建 | tgc 构建（品牌包注入模拟 CI） |
|---|---|---|
| 双入口 `<title>` | INTELLECT / INTELLECT ✅ | —（aihub.html=`AI中台` ✅） |
| brand/tgc 引用 | 0 / 0 ✅ | aihub.html=1（favicon）✅ |
| 校徽 logo.png 进产物 | —（不进） | dist/brand/tgc/logo.png ✅ |
| 校训进 JS | —（不进） | 5 个 chunk 命中 ✅ |
| 校名进 JS | —（不进） | 2 个 chunk 命中 ✅ |
| 思源宋体切片 | —（共享） | 196 个 woff/woff2 ✅ |

> 方法注记：首轮 grep 误扫 dist/assets（JS 实际在 dist/chunk、dist/entry）报 0 命中，
> 复查全 dist 后确认命中——非缺陷，检查口径修正。
