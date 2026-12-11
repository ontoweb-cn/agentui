# style-tokens 实施 spec（批准门）

状态：**已获用户预授权**（2026-12-11 会话：「同意，调用九步交付技能开始实施」；授权范围=T6 六步+T7+T8+T12、ui/ 下 5 文件、非默认皮肤主按钮跟各自品牌色）。按九步交付规则批准后连续执行至完成，不再中途确认。

## 缺陷清单=实施项（全部 P0/P1，来源审计文档）
F-1 四种颜色口径并存（T6）→ 根层=shadcn 31 官方变量（完整色值）+6 别名+扩展变量；@theme 37 行去包装；皮肤×3 重写；check-skins 重写；38 处直读改写。取舍：bg-input/bg-component 不并入官方名（值冲突，见调研笔记 §关键设计 2）。
F-2 主色四值（T7）→ --primary=各皮肤品牌色；--primary-foreground 按表；button.tsx 默认/highlighted 换品牌色、删 accent 变体、link 用文字安全品牌色；text-primary 18 处→text-accent-primary-text。取舍：默认皮肤浅色按钮边界对比度 2.28（用户知情）。
F-3 错误色三值（T8）→ --destructive=#DC2626/#F87171；tgc 覆盖学校红；graphite 浅色加深至 ≥4.5；--state-error/-trae-error* 别名；成功/警告补 -text 配对。
F-4 圆角八档（T12，含 T2）→ 四档 calc(--radius)；删 xs~4xl/trae 圆角映射；64 处类名改写。
F-5 死令牌（T6 附带）→ 删 36 个零引用令牌（逐个 grep 复核）。
F-6 顺手修：time-line rgb(var(--)) 空变量；--background-inverse-strong-foreground 浅色缺失（multi-select 一处观感）。T1/T11 明确不动。

## 验收与报告路径
验收=8 用例中 7 个全过 + TC-STY-06 按受限注记归档（R6-5：WSL mirrored 网络 Hyper-V 防火墙 loopback 未开，登录页无法截图，不伪造通过）；报告 tests/e2e-tests/reports/REPORT-style-tokens-2026-12-11.md；截图 results/style-tokens/。完成后勾选审计文档 T6/T7/T8/T12（T2/T3/T9 随勾）并更新 5.1。

## 基线与评审记录（2026-12-11 评审后补）
- jest 基线：首轮全量 2 套件/3 用例失败（1303 过），同参数复跑全绿——main 上存在**偶发**失败的用例。步 8 之前先定位到具体用例并复跑 3 次确认稳定性，偶发失败按 R6-6 记受限注记（如实记录用例名与失败现场）；属真实缺陷的修复后单独说明。
- 评审整改（2026-12-11）：gen-tokens 补 ocean 皮肤 --destructive 产出（否则新 L1 必挂）；shoot.sh 弃用 dev server 路径改静态 specimen；make-specimen 静态导入；check-classes 死变量；TC-STY-05/06 与大纲 R6 清单同步实际证据路径。
- 审计文档同步：5.2 别名表按「值冲突不并入」修正为 6 个（bg-input、bg-component 保留自有变量），2.4 修正表补记一行。
