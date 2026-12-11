# REPORT：UI 风格审计整改批（ui-style-audit）——七项实施 + 死文件清理

- 日期：2026-12-11（深夜交付）
- 方法：九步交付（用户预授权清单，spec 见 `tests/e2e-tests/spec/ui-style-audit-spec.md`；调研 `outline/ui-style-audit-research.md`；用例 `cases/ui-style-audit/TC-UA.md`）
- 清单源：`docs/ui-code-style-consistency-audit-2026-12-11.md`（勾选与决策记录已回写）
- 分支：simon（八笔提交，未推 gitee；合流待令）

## 1. 结论摘要

| 项 | 优先级 | 结果 | 主提交 |
|---|---|---|---|
| T1 border-0.5 迁移回归 | P0 | ✅ @theme 补 `--border-width-0.5: 0.5px`，编译 A-B 验证键为充要条件；divide 家族 4 处改任意值 | 1278e70 |
| F3 零引用文件 | P2 | ✅ store-util.ts 删除 | 2a902de |
| index.css 删除判定 | （用户指定） | ✅ 全仓零引入（上游库独立构建入口，38 处硬编码色从未进产物），已删 | 2a902de |
| U1 提示条 | P1 | ✅ 口径落定：全站 top-center、成功/信息 2.5s、错误 4s；唯一 sonner 挂载；radix toast 三件退役 | aaf095e |
| T11 字号归并 | P1 | ✅ 任意值 49 + trae 字号 23 + less 10 → 六档清零 | 8bfe652 |
| F1 Prettier | P1 | ✅ 独立提交 463 文件；--check 全绿 | b3b7b26 |
| U2 弹层统一 dialog | P1 | ✅ 32 消费方迁移 + ui/confirm-dialog 命令式封装 + ui/modal 目录退役 | 9711af9 |
| I1 i18n 英文支持 | P1 | ✅ portal.* 960 键（21 文件）+ data.* +133（12 文件）+ core +23（admin/plugins）；uid manifest 挂载 | 2a8cf6c |

回归门禁：`npm run type-check` 绿（含 locale-en/token 棘轮）+ 全量 jest **157 套件 / 1355 用例绿** + `prettier --check` 绿 + eslint 零错误。

## 2. 实施要点与修正记录

- **T1**：审计「修复前跑守卫失败」的基线被本轮复测**修正**——首轮 "NO RULE" 系验证正则不容换行空白造成的假阴性；真正的 A-B（键在/键注释掉）证明 `@theme inline` 字面点号键 `--border-width-0.5` 即可恢复全部 border-0.5 家族（@theme inline 不落盘变量名，非法字符无副作用）。审计转义写法 `--border-width-0\.5` 等价。
- **U1**：审计称 message.ts/notification.ts 为两条独立链路，实测**两者皆已是 sonner 封装**——统一成本远低于预期：改 GlobalToaster/notification 的 position + message.error 时长即可；21 个直接 toast.* 文件经唯一挂载自动收编位置，不强迁。
- **U2**：`useShowDeleteConfirm` 实际有 2 个 .ts 消费方（首轮 .tsx-only grep 漏计），契约 `Promise<number>` 保持（消费方以 `resCode===0` 判成功）；取消路径由旧「永不 settle（悬挂缺陷）」改为显式 `resolve(-1)`。plugin-sdk `SHARED_UI_MODULE_KEYS` 单源同步删 modal。
- **I1**：六代理并行迁移 + KEYMAP 集中回填（脚本生成词条）；`portal.persons.status` 叶/支同路径冲突改 `statusOption.*`；`app-perm-contract.ts`（纯函数）与 `uid-scope.tsx`（门控壳）为批次拆分遗漏，集成阶段补迁；plugins 宿主桥接/契约诊断文案判定为开发者向日志，不迁（SKIPPED 清单在代理报告）。

## 3. 受限注记（R6）

- **R6-1 浏览器视觉验收未执行**（本地五上游停机）：按钮 outline 细边框、toast 位置/时长观感、弹层走查、英文逐页走查（审计 I1 验收原文）待环境恢复补录，清单在 `cases/ui-style-audit/TC-UA.md`。
- **R6-2 8px 微缩标签**（setting-model .modelTags）：改 12px 会破 40px 截断版式，仅单位规范化为 0.5rem，档位外值留设计裁决。
- **R6-3 U2 文件名**：`*-modal.tsx → *-dialog.tsx` 重命名未做（验收只要求 ui/modal 清零）；U9 分隔线/零引用组件等锁审批项不在本批。
- **R6-4 I1 残留**：`dataset/user-setting/next-chats/chunk` 等目录仍有历史中文（审计范围外遗留，约 300 处），建议后续批次；`syncModeLabel` 等非 React 调用走 i18next 单例模式已迁。

## 4. 遗留建议

1. G1/G2（husky pre-commit + CI lint）现可低成本启用（F1 已完成，顺序条件满足）。
2. 视觉口径五项推荐（T6/T7/T8/T12 + T3）确认后按审计 7.4 第 3 步改令牌定义层。
3. U3（21 处原生 confirm/prompt）挂 confirm-dialog 承接，随时可做。

## 5. 九步闭环声明

步骤 1 调研（七项+css 逐项实测）→ 2/3 手册口径以审计清单+约定文档承载（R6 注记）→ 4 大纲/用例/spec → 5 现状盘点（编号并入 spec）→ 批准门（用户指令即预授权）→ 6 修复（八笔提交，每项独立可回滚）→ 7 门禁（tsc+全量 jest+prettier+grep）→ 8 回归（1355 用例全绿；1 处旧断言按新口径修订并单独成提交）→ 9 本报告+审计勾选+记忆。
