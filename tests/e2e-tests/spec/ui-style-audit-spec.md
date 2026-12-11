# UI 风格审计整改批 spec（ui-style-audit）

- 日期：2026-12-11｜依据：docs/ui-code-style-consistency-audit-2026-12-11.md §6
- 用户预授权项（2026-12-11 指令）：U1（提示条口径待定→本 spec 定）、I1/T11/U2（按清单）、T1/F1/F3（随时可做）、jsonjoy-builder/index.css（确认后删）
- 批准门：用户指令即预授权，连续执行至完成；范围外项（T2/T3/T4/T5/U3/G1-G6…）一律不动

## 提交序列（每项独立提交于 simon，验收证据见各 TC）

| # | 提交 | 内容 | 验收门 |
|---|---|---|---|
| 1 | fix(ui): T1 border-0.5 迁移回归 | tailwind.css `--border-width-0\.5: 0.5px`；divide-*0.5 4 处改任意值 | 编译产物含 `.border-0\.5{border-width:.5px}`；修复前编译无该规则（已实测） |
| 2 | chore(ui): 死样式清理 | 删 src/utils/store-util.ts（零引用）；删 src/components/jsonjoy-builder/index.css（零引入） | tsc 过；grep 零残留 |
| 3 | refactor(ui): U1 提示条统一 | 位置统一 top-center；时长 成功 2.5s/错误 4s；删 radix toast 三件；use-import-json 迁 message.error | grep 无 ui/toast|ui/toaster|use-toast 业务引用；全仓唯一 Sonner 挂载 |
| 4 | refactor(ui): T11 字号归并 | 任意值 49 处、trae 字号、less 10 处归并六档 | `text-[Npx]`/字号 `text-trae-*`/less font-size 降 0 |
| 5 | style: F1 Prettier 全量格式化 | prettier --write src+canvas-plugin（独立提交，无功能改动） | `prettier --check` 零输出 |
| 6 | refactor(ui): U2 弹层统一 dialog | 32 消费方迁移 + AlertDialog 命令式确认框 + 删 ui/modal/ | `git grep "ui/modal" src` 无结果；tsc+ jest 绿 |
| 7 | feat(i18n): I1 门户+data 英文支持 | portal locales 新建 + uid manifest 挂载 + data locales 补齐 + 零散文件 + plugins 甄别 | 抽查组件无中文字面量；jest/type-check 绿（浏览器逐页走查列 R6 补录） |

## U1 口径（本 spec 正式决策）

- **位置**：全站 top-center。依据：52 文件的 message 链现状即 top-center（多数派），改动面最小；报错从右上迁到顶部居中是唯一的用户可见变化。
- **时长**：成功/信息 2.5s；错误 4s。依据：错误文案通常更长且需留读，4s 沿用现 notification 通道口径；sonner 默认时长恰为 4000ms，直接 toast.error 天然合规。
- **封装**：业务代码统一走 `@/components/ui/message`（message.success/error）或请求层 `notification`；直接 sonner 仅限挂载点与两封装内部。存量 21 个直接 toast.* 文件不在本批强迁（audit U1 验收只要求"位置一致+唯一挂载"，两者已达成）。

## 受限注记（预登记）

- R6-1 浏览器视觉验收（按钮 outline 细边框、toast 位置、弹层观感、英文逐页走查）因本地五上游停机全部不可执行——以编译产物断言+单测+类型门禁替代，浏览器补录待环境恢复（清单见报告）。
- R6-2 canvas-plugin 为独立构建，其 eslint 3 错误 35 告警（G3）不在本批范围，prettier 会触达其文件（格式化不引为行为变更）。
