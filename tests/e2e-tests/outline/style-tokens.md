# style-tokens 测试大纲（九步交付·步 4）

被测对象：T6+T7+T8+T12 令牌层改造（分支 feat/style-tokens-shadcn-root）。
手册：docs/style-tokens-manual.md。步 3 检视结论：手册口径与实施项一一对应，无遗漏；「按钮内文字对比度 8.4:1」「边界对比度 2.3:1」两条数字来自 t7.mjs 计算脚本。

- 截图目录：results/style-tokens/
- 夹具目录：fixtures/style-tokens/
- 隔离（R3/R5）：不产生业务数据；storybook/dev 服务只读。
- 原生弹窗：无上传/确认场景，不适用。
- R6 现状口径：R6-1 视觉证据=file:// 静态 specimen 页（WSL mirrored 网络 Hyper-V 防火墙未开 loopback，dev server 从 Windows 不可达，修复需管理员）；R6-2 trae 绿派生色差；R6-3 第三方主题 oklch 以外写法不保证；R6-4 graphite 浅色 destructive 加深至 #CC2424；R6-5 登录页截图受限（TC-STY-06）；R6-6 jest 基线非全绿：main 既有用例偶发失败（首轮全量 2 套件/3 用例失败，复跑全绿，定位记录见报告）。详见 spec。
- 基线策略：改动前先采基线截图与 jest 基线（步 5），实现后同参数重跑比对（步 8）。

| 用例 | 验证点 | 优先级 |
| --- | --- | --- |
| TC-STY-01 | 编译验证：设计令牌/shadcn/扩展三类类名 + 改写后类名全部生成规则；被删令牌类名不再生成 | P0 |
| TC-STY-02 | 守卫脚本：check-skins / check-theme-tokens / check-color-tokens 全绿 | P0 |
| TC-STY-03 | jest 全量回归与基线持平 | P0 |
| TC-STY-04 | 生产构建 + served 产物反查新变量串 | P0 |
| TC-STY-05 | specimen 4 皮肤 × 明暗截图（file:// 静态页），与基线逐张对比（预期差异=主按钮色/错误红/圆角档） | P0 |
| TC-STY-06 | 登录页截图对比——受限（R6-5），见用例文件 | P1 |
| TC-STY-07 | 对比度：T7 表 8 组合、错误/成功/警告文字 ≥4.5（graphite 按新值） | P0 |
| TC-STY-08 | 直读变量与类名改写复核：38 处直读清零、rgb(var(--)) 空变量清零、圆角/trae 类残留清零、parseColorToRGB 行为 | P0 |

破坏性用例：无。执行顺序：01→02→03（实现后一并跑）；04/05/06/07/08 收尾时段。
