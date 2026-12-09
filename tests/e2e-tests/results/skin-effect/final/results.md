# 皮肤切换效果 e2e 结果 · final

- 产物：`.tmp/dist-tgc`
- 时间：2026-12-09T10:13:27.134Z
- 汇总：PASS 38 / FAIL 0 / BLOCKED 0
- 实例默认外观：dark + tgc
- 备注：存储被禁时应用壳节点数 0，页面异常：SecurityError: localStorage is blocked

| 验证点 | 结果 | 说明 |
| --- | --- | --- |
| TC-SE-01-01 顶栏有外观入口，名称为「外观：<皮肤名>」 | PASS | aria-label="外观: TGC" |
| TC-SE-01-02 浅色模式下入口色点清晰可见（与底色 ΔE ≥ 10） | PASS | 色点 rgb(0, 119, 61) / 底色 rgb(250, 249, 246) / ΔE 72.6 |
| TC-SE-01-03 深色模式下入口色点清晰可见（与底色 ΔE ≥ 10） | PASS | 色点 rgb(60, 219, 138) / 底色 rgb(12, 31, 21) / ΔE 86.8 |
| TC-SE-01-04 浅色面板：三档明暗 + 四套皮肤，焦点落在已选档位 | PASS | 档位 3 / 卡片 4 / 已选档位下标 0 / 焦点所在档位下标 0 / 选中卡片 ["TGC"] / 截图 .tmp/skin-effect-shots/final/TC-SE-01-01-panel-light.png |
| TC-SE-01-06 浅色面板按 Esc 关闭后焦点回到入口按钮 | PASS | activeElement 是否为入口：true |
| TC-SE-01-05 深色面板：三档明暗 + 四套皮肤，焦点落在已选档位 | PASS | 档位 3 / 卡片 4 / 已选档位下标 1 / 焦点所在档位下标 1 / 选中卡片 ["TGC"] / 截图 .tmp/skin-effect-shots/final/TC-SE-01-02-panel-dark.png |
| TC-SE-01-07 深色面板按 Esc 关闭后焦点回到入口按钮 | PASS | activeElement 是否为入口：true |
| TC-SE-02-11 浅色切到 ocean：面色/文字/描边跟随，整页差异达到设计目标 | PASS | sidebarDE=13.8 pillDE=145.9 baseDE=6.6 accentDE=145.9 homeCardDE=6.6 homeSecondaryDE=15.1 homeMutedDE=无 settingsCardDE=6.6 settingsSecondaryDE=15.1 settingsMutedDE=无 homePixel=20.04%/91.39% settingsPixel=19.87%/92.32% |
| TC-SE-02-12 浅色切到 graphite：面色/文字/描边跟随，整页差异达到设计目标 | PASS | sidebarDE=12 pillDE=98.3 baseDE=6.1 accentDE=98.3 homeCardDE=6.1 homeSecondaryDE=10.9 homeMutedDE=无 settingsCardDE=6.1 settingsSecondaryDE=10.9 settingsMutedDE=无 homePixel=19.62%/91.13% settingsPixel=19.25%/92.21% |
| TC-SE-02-13 浅色切到 tgc：面色/文字/描边跟随，整页差异达到设计目标 | PASS | sidebarDE=6.1 pillDE=34.9 baseDE=2.6 accentDE=34.9 homeCardDE=2.6 homeSecondaryDE=11.4 homeMutedDE=无 settingsCardDE=2.6 settingsSecondaryDE=11.4 settingsMutedDE=无 homePixel=0.67%/91.32% settingsPixel=0.77%/91.71% |
| TC-SE-02-21 深色切到 ocean：面色/文字/描边跟随，整页差异达到设计目标 | PASS | sidebarDE=16.7 pillDE=107.3 baseDE=12.4 accentDE=107.3 homeCardDE=88.8 homeSecondaryDE=13.3 homeMutedDE=无 settingsCardDE=88.8 settingsSecondaryDE=13.3 settingsMutedDE=无 homePixel=98.78%/99.59% settingsPixel=98.78%/99.8% |
| TC-SE-02-22 深色切到 graphite：面色/文字/描边跟随，整页差异达到设计目标 | PASS | sidebarDE=11.2 pillDE=93.7 baseDE=8.3 accentDE=93.7 homeCardDE=86.5 homeSecondaryDE=8.2 homeMutedDE=无 settingsCardDE=86.5 settingsSecondaryDE=8.2 settingsMutedDE=无 homePixel=19.59%/99.49% settingsPixel=18.8%/99.68% |
| TC-SE-02-23 深色切到 tgc：面色/文字/描边跟随，整页差异达到设计目标 | PASS | sidebarDE=16.8 pillDE=11.6 baseDE=13 accentDE=11.6 homeCardDE=86.8 homeSecondaryDE=10.6 homeMutedDE=无 settingsCardDE=86.8 settingsSecondaryDE=10.6 settingsMutedDE=无 homePixel=98.71%/99.59% settingsPixel=98.75%/99.79% |
| TC-SE-03-01 悬停 Ocean：整页切到 Ocean，状态栏提示预览中，不写入记忆 | PASS | data-skin=ocean / 状态栏「预览中Ocean」/ 记忆=tgc / 截图 .tmp/skin-effect-shots/final/TC-SE-03-03-hover-ocean.png |
| TC-SE-03-02 依次悬停 Graphite、Default：预览跟随，预览默认皮肤时不带 data-skin 属性 | PASS | Graphite→graphite / Default→null |
| TC-SE-03-03 移出卡片：回到已提交的 TGC，状态栏回到操作提示 | PASS | data-skin=tgc / 状态栏「悬停卡片可预览」 |
| TC-SE-03-04 快速划过两张卡片：停在最后悬停的皮肤上 | PASS | data-skin=tgc |
| TC-SE-03-05 关闭面板：仍是已提交的 TGC | PASS | data-skin=tgc / 记忆=tgc |
| TC-SE-04-01 刷新后保持已选的浅色 + Ocean | PASS | data-skin=ocean / class="light" / 记忆=ocean |
| TC-SE-04-02 浅色首屏：第一个绘制帧即为已选外观，无白闪 | PASS | 首帧 {class="light", data-skin=ocean, body=rgb(236, 242, 250), t=59ms} / 末帧 {class="light", data-skin=ocean, body=rgb(236, 242, 250), t=59ms} / 共 1 帧 / 与末帧不同的帧 0 个 |
| TC-SE-04-03 深色首屏：第一个绘制帧即为已选外观，无白闪 | PASS | 首帧 {class="dark", data-skin=graphite, body=rgb(35, 29, 22), t=54ms} / 末帧 {class="dark", data-skin=graphite, body=rgb(35, 29, 22), t=54ms} / 共 1 帧 / 与末帧不同的帧 0 个 |
| TC-SE-04-04 另一个标签页切到 TGC 后，本标签页无需刷新即跟随 | PASS | 4 秒内同步=true / data-skin=tgc / 记忆=tgc |
| TC-SE-04-05 浏览器禁止本地存储时：启动脚本不抛错，页面回落到实例默认外观 | PASS | class="dark" / data-skin=tgc / body=rgb(12, 31, 21)（实例默认 dark + tgc） |
| TC-SE-05-01 点击皮肤后 <html> 短暂带过渡类，整页颜色带 ≥ 0.2s 过渡，随后移除 | PASS | 切换瞬间 {过渡类=true, transition=color, background-color, border-color, outline-color, text-decoration-color, fill, stroke, box-shadow 0.24s, 0.24s, 0.24s, 0.24s, 0.24s, 0.24s, 0.24s, 0.24s} / 700ms 后 {过渡类=false} / 截图 .tmp/skin-effect-shots/final/TC-SE-05-04-transition-window.png |
| TC-SE-05-02 系统开启「减少动效」时不做过渡，皮肤照常切换 | PASS | transition-duration=0s / 最终 data-skin=graphite |
| TC-SE-06-01 Tab 到入口后回车展开面板 | PASS | Tab 走回入口=true / 面板展开=true |
| TC-SE-06-02 方向键只移动焦点，不改变已选皮肤 | PASS | 焦点 Default → Ocean → TGC / data-skin=null / 记忆=default |
| TC-SE-06-03 回车选中焦点所在的皮肤 | PASS | 焦点卡片「TGC」/ data-skin=tgc / 记忆=tgc |
| TC-SE-06-04 窄屏：底部抽屉打开并可切换皮肤，Esc 可关闭 | PASS | 抽屉=true / 3 秒内切到 Ocean=true / data-skin=ocean / Esc 关闭=true / 截图 .tmp/skin-effect-shots/final/TC-SE-06-05-mobile-sheet.png |
| TC-SE-07-01 check-skins：皮肤结构、格式、色板一致、色差目标 | PASS | 退出码 0 |
| TC-SE-07-02 check-color-tokens：裸色值基线未新增 | PASS | 退出码 0 |
| TC-SE-07-03 check-theme-tokens：令牌无悬空引用、键集合不减 | PASS | 退出码 0 |
| TC-SE-07-04 tsc --noEmit | PASS | 退出码 0 |
| TC-SE-07-05 jest 皮肤相关 4 套 | PASS | 退出码 0 |
| TC-SE-07-06 启动脚本随 HTML 下发：首屏脚本读取外观记忆并写入 class / data-skin | PASS | HTML 含 data-default-skin=true / 含存储键=true |
| TC-SE-07-07 皮肤样式进入主样式包（不再随懒加载 chunk 运行时插入） | PASS | 含皮肤规则的样式文件：main-1JHYAwD2.css |
| TC-SE-07-08 主样式包含新增的侧栏面色 token | PASS | --bg-nav 出现 8 次 |
| TC-SE-07-09 --background 不再是 hsl 三元组（bg-background 取值合法） | PASS | --background 声明：--background:var(--bg-base) |
