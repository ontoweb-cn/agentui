# UI 风格审计整改批（ui-style-audit）调研笔记

- 日期：2026-12-11
- 源清单：`docs/ui-code-style-consistency-audit-2026-12-11.md`（基线 7324541；本批实施时 HEAD=main=simon=30fa4a3）
- 范围（用户指定七项+一删除判定）：U1 提示条、I1 i18n、T11 字号、U2 弹层、T1 border-0.5、F1 Prettier、F3 零引用文件、jsonjoy-builder/index.css 删除判定

## 逐项现场（2026-12-11 实测，与审计数字的出入已标注）

### T1 border-0.5 迁移回归（P0）
- `border-0.5` 家族当前 77 处（审计 79，含 divide 家族 4 处）。
- `divide-x-0.5` 3 处：knowledge-chunk/index.tsx:234（另有 `max-md:divide-y-0.5` 同文件）、dataset-setting/index.tsx:291、testing/index.tsx:41（md:divide-x-0.5）。
- 修法（审计已验证）：`tailwind.css` 的 `@theme inline` 加 `--border-width-0\.5: 0.5px;`；divide 家族改任意值 `divide-x-[0.5px]`。
- 编译验证：`@tailwindcss/postcss`（deps 有）进程内编译 `tailwind.css`，产物 grep `.border-0\.5` 规则与宽度值；修复前应无规则、修复后 `border-width:.5px`。

### F3 零引用文件（P2）
- `src/utils/store-util.ts`：src+packages 全仓 grep 零外部引用（2026-12-11 实测）→ 删。

### jsonjoy-builder/index.css 删除判定
- **判定：可删**。jsonjoy-builder 目录本体被 canvas-plugin 经 `@/components/jsonjoy-builder`（index.ts API）引用，**但 index.css 全仓零引入**（内部组件也不引任何 css）——它是上游库的独立构建入口（自带 `@import 'tailwindcss'` + @theme 主题，280 行），本仓 vite 构建不加载，38 处硬编码色不进产物。
- 风险注记：`scripts/sync-upstream-web.mjs` 若未来配置上游 remote 可能带回该文件（审计确认该机制从未配置、从未跑过）。

### U1 提示条（P1，本批设计决策）
- 现状：message.ts（sonner 封装，top-center 2.5s，52 文件）、notification.ts（sonner 封装，top-right 4s，2 请求层）、直接 sonner 23 文件（跟随挂载 top-right）、radix `<Toaster/>`（app.tsx:72）+ `use-toast` 仅 1 个业务消费者（pages/agents/use-import-json.ts）+ stories 未见。
- **决策（用户授权待你定）**：
  - 位置统一 **top-center**（多数派：52 文件的 message 链已是 top-center，改少数派）；
  - 时长分级：成功/信息 **2.5s**、错误 **4s**（错误可读时间优先；sonner 默认 4000ms 恰好覆盖直接 toast.error）；
  - 挂载点唯一化：删 radix `ui/toast.tsx`+`ui/toaster.tsx`+`components/hooks/use-toast.tsx`，`use-import-json.ts` 迁 message.error；
  - GlobalToaster position 改 top-center（offset 逻辑保留），注释同步。

### T11 字号归并（P1，按清单采纳推荐）
- 实测：`text-[Npx]` 49 处、trae 颜色+字号类 45 行（字号子集按 `text-trae-(xs|sm|base|lg|xl)` 过滤）、less font-size 10 处（审计 12）。
- 归并规则（审计 5.2）：10/11px→text-xs；13/13.5/14.5/15px→text-sm；16px→text-base；18→lg；20→xl；24→2xl；trae 12px→text-xs、13/14px→text-sm；less 同规则。`text-5xl` 零使用不动；3xl/4xl（登录页/空状态）保留。

### U2 ui/modal→dialog（P1，已决策）
- 消费方实测 **32 文件**（审计 30）：含 `stories/modal.stories.tsx`、`plugins/host-externals.ts`（需甄别：疑似 external 模块名字符串而非 import）、`hooks/common-hooks.tsx`、`hooks/use-warn-empty-model.tsx`（Modal.warning 单点）。
- 对应关系照审计 §U2；命令式 11 处用 `alert-dialog` 包命令式确认框（U3 的 window.confirm 不在本批范围）。
- 验收：`git grep "ui/modal" src` 无结果 + `src/components/ui/modal/` 删除。

### F1 Prettier（P1）
- 独立提交：`npx prettier --write "src/**/*.{ts,tsx,css,less}" "packages/canvas-plugin/src/**/*.{ts,tsx,css,less}"`；先于其他项会污染本批 diff、后于其他项会混入格式噪音——按审计 7.4 顺序放在 T1/F3/css 之后、U1/T11/U2/I1 之前执行。

### I1 i18n（P1，已决策支持英文）
- 规模：src/pages/portal 28 文件 1064 处、ee/features/data 14 文件 193 处、零散 16 文件约 200 处、plugins 56 处（先甄别日志类，日志不翻）。
- 词条落点（审计已定）：新建 `src/pages/portal/locales/{zh,en}.ts` 命名空间 `portal.*`；data 补进已有 `src/ee/features/data/locales/`；挂载沿用 feature manifest i18n lazy（uid manifest 加 i18n 字段，对齐 tasks 模块先例）。
- 执行策略：先字段标签/表头/按钮，后句子；英文句首大写（CLAUDE.md）。

## 环境现状注记
- 本地上游全停（BFF 9390/前端 9391 未运行）→ 浏览器视觉验收类断言全部转 R6 受限注记，以编译产物/单测/类型门禁替代；浏览器补录项写入报告遗留。
- 并发会话并行作业中：每项提交前重新 fetch+status 核对。
