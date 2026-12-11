# TC-UA UI 风格审计整改批（七项 + 死文件清理）

> 截图目录：`results/ui-style-audit/待补录/`（本地五上游停机，浏览器断言全部 R6 受限，见 spec）
> 前置：无 UI 依赖；验证手段=Tailwind 编译产物断言 / grep 门禁 / jest / type-check
> 隔离：不制造业务数据；无原生弹窗场景

## TC-UA-1 T1 border-0.5 迁移回归

| # | 目的 | 操作（编译验证） | 预期结果 |
|---|---|---|---|
| 1-1 | 令牌生效 A-B | `--border-width-0.5` 键在/不在两种状态下编译 tailwind.css | 键在：`.border-0\.5` 及 b/t/l/r 单边变体规则生成且 `border-width:0.5px`；键不在：NONE（已实测） |
| 1-2 | divide 家族 | 编译含 `divide-x-[0.5px]`/`max-md:divide-y-[0.5px]` 的源文件 | 生成 0.5px 计算规则（已实测） |
| 1-3 | 浏览器视觉 | 浅/暗模式看 button outline 变体细边框 | R6-1 待补录 |

## TC-UA-2 F3 + index.css 死文件

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| 2-1 | store-util 零引用 | `grep -r store-util src packages` | 无引用（删除前实测 0）；type-check 绿 |
| 2-2 | index.css 零引入 | `grep -rn "jsonjoy-builder/index.css" src packages` | 无引入（删除前实测 0）；jsonjoy-builder 组件链路编译不受影响 |

## TC-UA-3 U1 提示条统一

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| 3-1 | 唯一挂载 | `grep -rn "ui/toast\|ui/toaster\|hooks/use-toast" src` | 零业务引用；app.tsx 仅 `<GlobalToaster />` |
| 3-2 | 位置统一 | global-toaster.test.tsx 断言 data-x-position | `top`+`center`（3 用例绿） |
| 3-3 | 时长分级 | 代码断言：message.error→4000、success→2500、notification→4000 top-center | 编译级确认（代码审阅） |
| 3-4 | 浏览器视觉 | 触发成功/报错各一次看位置 | R6-1 待补录 |

## TC-UA-4 T11 字号归并

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| 4-1 | 任意值清零 | `grep -rE "text-\[[0-9]+px\]" src packages` | 0 命中 |
| 4-2 | trae 字号清零 | `grep -rEo "text-trae-(xs\|sm\|base\|lg\|xl)"` | 0 命中（trae 颜色类不受影响） |
| 4-3 | less px 字号清零 | `grep "font-size" src --include=*.less` | 无 px 字面量（8px 微缩标签为 0.5rem+R6 注记） |

## TC-UA-5 F1 Prettier

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| 5-1 | 全量格式化 | `npx prettier --check src packages(canvas)` | All matched files use Prettier code style |
| 5-2 | 零功能回归 | 全量 jest + type-check | 157 套件/1355 用例绿（已实测） |

## TC-UA-6 U2 ui/modal 退役

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| 6-1 | 引用清零 | `git grep "ui/modal" src packages` | 仅剩 confirm-dialog.tsx 注释提及（说明性），无 import |
| 6-2 | 目录删除 | `ls src/components/ui/modal/` | 不存在 |
| 6-3 | 命令式等价 | use-warn-empty-model/useShowDeleteConfirm 走 confirmDialog（AlertDialog） | jest 绿；行为差异注记：旧 onCancel 悬挂 Promise → 新显式 resolve(false) |
| 6-4 | 浏览器走查 | user-setting/数据集各弹层开合、遮罩点击、Esc | R6-1 待补录 |

## TC-UA-7 I1 门户+data 英文支持

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| 7-1 | 词条挂载 | uid manifest i18n lazy 加载 portal/locales | 切英文后界面无 key 裸露 |
| 7-2 | 中文残留门禁 | 抽查 portal 页面 grep 中文字面量 | 仅剩注释/console（白名单口径） |
| 7-3 | 回归 | 全量 jest + type-check | 全绿（测试断言随迁移口径修订） |
| 7-4 | 浏览器逐页 | 应用详情/角色/项目/审计日志英文逐页走查 | R6-1 待补录（审计 I1 验收原文） |
