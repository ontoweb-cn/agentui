# 皮肤切换效果 e2e 结果 · baseline-static

- 产物：`.tmp/dist-baseline`
- 时间：2026-12-09T09:15:47.619Z
- 汇总：PASS 5 / FAIL 4 / BLOCKED 0
- 实例默认外观：dark + default


| 验证点 | 结果 | 说明 |
| --- | --- | --- |
| TC-SE-07-01 check-skins：皮肤结构、格式、色板一致、色差目标 | PASS | 退出码 0 |
| TC-SE-07-02 check-color-tokens：裸色值基线未新增 | PASS | 退出码 0 |
| TC-SE-07-03 check-theme-tokens：令牌无悬空引用、键集合不减 | PASS | 退出码 0 |
| TC-SE-07-04 tsc --noEmit | PASS | 退出码 0 |
| TC-SE-07-05 jest 皮肤相关 4 套 | PASS | 退出码 0 |
| TC-SE-07-06 启动脚本随 HTML 下发：首屏脚本读取外观记忆并写入 class / data-skin | FAIL | HTML 含 data-default-skin=false / 含存储键=false |
| TC-SE-07-07 皮肤样式进入主样式包（不再随懒加载 chunk 运行时插入） | FAIL | 含皮肤规则的样式文件：无 |
| TC-SE-07-08 主样式包含新增的侧栏面色 token | FAIL | --bg-nav 出现 0 次 |
| TC-SE-07-09 --background 不再是 hsl 三元组（bg-background 取值合法） | FAIL | --background 声明：--background:0 0% 100% \| --background:#0b0a12 |
