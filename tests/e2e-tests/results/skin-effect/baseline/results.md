# 皮肤切换效果 e2e 结果 · baseline

- 产物：`.tmp/dist-baseline`
- 时间：2026-12-09T10:17:07.586Z
- 汇总：PASS 16 / FAIL 13 / BLOCKED 0
- 实例默认外观：dark + tgc
- 备注：存储被禁时应用壳节点数 0，页面异常：SecurityError: localStorage is blocked

| 验证点 | 结果 | 说明 |
| --- | --- | --- |
| TC-SE-01-01 顶栏有外观入口，名称为「外观：<皮肤名>」 | PASS | aria-label="外观: TGC" |
| TC-SE-01-02 浅色模式下入口色点清晰可见（与底色 ΔE ≥ 10） | FAIL | 色点 rgb(250, 249, 246) / 底色 rgb(250, 249, 246) / ΔE 0 |
| TC-SE-01-03 深色模式下入口色点清晰可见（与底色 ΔE ≥ 10） | PASS | 色点 rgb(60, 219, 138) / 底色 rgb(12, 31, 21) / ΔE 86.8 |
| TC-SE-01-04 浅色面板：三档明暗 + 四套皮肤，焦点落在已选档位 | PASS | 档位 3 / 卡片 4 / 已选档位下标 0 / 焦点所在档位下标 0 / 选中卡片 ["TGC"] / 截图 .tmp/skin-effect-shots/baseline/TC-SE-01-01-panel-light.png |
| TC-SE-01-06 浅色面板按 Esc 关闭后焦点回到入口按钮 | PASS | activeElement 是否为入口：true |
| TC-SE-01-05 深色面板：三档明暗 + 四套皮肤，焦点落在已选档位 | FAIL | 档位 3 / 卡片 4 / 已选档位下标 1 / 焦点所在档位下标 0 / 选中卡片 ["TGC"] / 截图 .tmp/skin-effect-shots/baseline/TC-SE-01-02-panel-dark.png |
| TC-SE-01-07 深色面板按 Esc 关闭后焦点回到入口按钮 | PASS | activeElement 是否为入口：true |
| TC-SE-02-11 浅色切到 ocean：面色/文字/描边跟随，整页差异达到设计目标 | FAIL | 侧栏面色 ΔE 3.3 < 10；页面底色 ΔE 3.3 < 5；未跟随的 token：--bg-nav --bg-input --background --muted-foreground --popover-foreground --accent-foreground --input --sidebar-border --sidebar-ring --ring --text-title --text-sub-title --text-primary-inverse --text-secondary-inverse --text-sub-title-invert --text-title-invert --input-border --background-header-bar --background-card --background-highlight --bg-title --bg-accent --sidebar-accent --sidebar-accent-foreground --trae-grey --trae-grey-2 --trae-ink --trae-line --trae-line-strong --trae-green-dim --trae-on-accent；home 明显变化像素 0.64% < 10%；settings 明显变化像素 0.63% < 10% |
| TC-SE-02-12 浅色切到 graphite：面色/文字/描边跟随，整页差异达到设计目标 | FAIL | 侧栏面色 ΔE 3.6 < 10；顶栏选中态底色 ΔE 3.9 < 10；页面底色 ΔE 3.6 < 5；未跟随的 token：--bg-nav --bg-input --background --muted-foreground --popover-foreground --accent-foreground --input --sidebar-border --sidebar-ring --ring --text-title --text-sub-title --text-primary-inverse --text-secondary-inverse --text-sub-title-invert --text-title-invert --input-border --background-header-bar --background-card --background-highlight --bg-title --bg-accent --sidebar-accent --sidebar-accent-foreground --trae-grey --trae-grey-2 --trae-ink --trae-line --trae-line-strong --trae-green-dim --trae-on-accent；home 明显变化像素 0.02% < 10%；settings 明显变化像素 0% < 10% |
| TC-SE-02-13 浅色切到 tgc：面色/文字/描边跟随，整页差异达到设计目标 | FAIL | 侧栏面色 ΔE 2.6 < 4；未跟随的 token：--bg-nav --bg-input --background --muted-foreground --popover-foreground --accent-foreground --input --sidebar-border --sidebar-ring --ring --text-title --text-sub-title --text-primary-inverse --text-secondary-inverse --text-sub-title-invert --text-title-invert --input-border --background-header-bar --background-card --background-highlight --bg-title --bg-accent --sidebar-accent --sidebar-accent-foreground --trae-grey --trae-grey-2 --trae-ink --trae-line --trae-line-strong --trae-green-dim --trae-on-accent |
| TC-SE-02-21 深色切到 ocean：面色/文字/描边跟随，整页差异达到设计目标 | FAIL | 侧栏面色 ΔE 5.5 < 10；顶栏选中态底色 ΔE 5.3 < 10；页面底色 ΔE 5.5 < 8；home 卡片/输入框面色未跟随（ΔE 0）；settings 卡片/输入框面色未跟随（ΔE 0）；未跟随的 token：--bg-nav --bg-input --background --muted-foreground --popover-foreground --accent-foreground --input --sidebar-border --sidebar-ring --ring --text-title --text-sub-title --text-primary-inverse --text-secondary-inverse --text-sub-title-invert --text-title-invert --input-border --background-header-bar --background-card --background-highlight --bg-title --bg-accent --sidebar-accent --sidebar-accent-foreground --trae-grey --trae-grey-2 --trae-ink --trae-line --trae-line-strong --trae-green-dim --trae-on-accent；home 明显变化像素 0.16% < 10%；settings 明显变化像素 0.68% < 10% |
| TC-SE-02-22 深色切到 graphite：面色/文字/描边跟随，整页差异达到设计目标 | FAIL | 侧栏面色 ΔE 3.1 < 10；顶栏选中态底色 ΔE 2.3 < 10；页面底色 ΔE 3.1 < 5；home 卡片/输入框面色未跟随（ΔE 0）；settings 卡片/输入框面色未跟随（ΔE 0）；未跟随的 token：--bg-nav --bg-input --background --muted-foreground --popover-foreground --accent-foreground --input --sidebar-border --sidebar-ring --ring --text-title --text-sub-title --text-primary-inverse --text-secondary-inverse --text-sub-title-invert --text-title-invert --input-border --background-header-bar --background-card --background-highlight --bg-title --bg-accent --sidebar-accent --sidebar-accent-foreground --trae-grey --trae-grey-2 --trae-ink --trae-line --trae-line-strong --trae-green-dim --trae-on-accent；home 明显变化像素 0.05% < 10%；settings 明显变化像素 0.01% < 10% |
| TC-SE-02-23 深色切到 tgc：面色/文字/描边跟随，整页差异达到设计目标 | FAIL | 顶栏选中态底色 ΔE 5.9 < 10；home 卡片/输入框面色未跟随（ΔE 0）；settings 卡片/输入框面色未跟随（ΔE 0）；未跟随的 token：--bg-nav --bg-input --background --muted-foreground --popover-foreground --accent-foreground --input --sidebar-border --sidebar-ring --ring --text-title --text-sub-title --text-primary-inverse --text-secondary-inverse --text-sub-title-invert --text-title-invert --input-border --background-header-bar --background-card --background-highlight --bg-title --bg-accent --sidebar-accent --sidebar-accent-foreground --trae-grey --trae-grey-2 --trae-ink --trae-line --trae-line-strong --trae-green-dim --trae-on-accent |
| TC-SE-03-01 悬停 Ocean：整页切到 Ocean，状态栏提示预览中，不写入记忆 | PASS | data-skin=ocean / 状态栏「预览中Ocean」/ 记忆=tgc / 截图 .tmp/skin-effect-shots/baseline/TC-SE-03-03-hover-ocean.png |
| TC-SE-03-02 依次悬停 Graphite、Default：预览跟随，预览默认皮肤时不带 data-skin 属性 | PASS | Graphite→graphite / Default→null |
| TC-SE-03-03 移出卡片：回到已提交的 TGC，状态栏回到操作提示 | PASS | data-skin=tgc / 状态栏「悬停卡片可预览」 |
| TC-SE-03-04 快速划过两张卡片：停在最后悬停的皮肤上 | PASS | data-skin=tgc |
| TC-SE-03-05 关闭面板：仍是已提交的 TGC | PASS | data-skin=tgc / 记忆=tgc |
| TC-SE-04-01 刷新后保持已选的浅色 + Ocean | PASS | data-skin=ocean / class="light" / 记忆=ocean |
| TC-SE-04-02 浅色首屏：第一个绘制帧即为已选外观，无白闪 | FAIL | 首帧 {class="", data-skin=null, body=rgb(255, 255, 255), t=130ms} / 末帧 {class="light", data-skin=ocean, body=rgb(247, 250, 255), t=541ms} / 共 2 帧 / 与末帧不同的帧 1 个 |
| TC-SE-04-03 深色首屏：第一个绘制帧即为已选外观，无白闪 | FAIL | 首帧 {class="", data-skin=null, body=rgb(255, 255, 255), t=63ms} / 末帧 {class="dark", data-skin=graphite, body=rgb(19, 19, 17), t=649ms} / 共 2 帧 / 与末帧不同的帧 1 个 |
| TC-SE-04-04 另一个标签页切到 TGC 后，本标签页无需刷新即跟随 | FAIL | 4 秒内同步=false / data-skin=ocean / 记忆=tgc |
| TC-SE-04-05 浏览器禁止本地存储时：启动脚本不抛错，页面回落到实例默认外观 | FAIL | class="" / data-skin=null / body=rgb(255, 255, 255)（实例默认 dark + tgc） |
| TC-SE-05-01 点击皮肤后 <html> 短暂带过渡类，整页颜色带 ≥ 0.2s 过渡，随后移除 | FAIL | 切换瞬间 {过渡类=false, transition=all 0s} / 700ms 后 {过渡类=false} / 截图 .tmp/skin-effect-shots/baseline/TC-SE-05-04-transition-window.png |
| TC-SE-05-02 系统开启「减少动效」时不做过渡，皮肤照常切换 | PASS | transition-duration=0s / 最终 data-skin=graphite |
| TC-SE-06-01 Tab 到入口后回车展开面板 | PASS | Tab 走回入口=true / 面板展开=true |
| TC-SE-06-02 方向键只移动焦点，不改变已选皮肤 | PASS | 焦点 Default → Ocean → TGC / data-skin=null / 记忆=default |
| TC-SE-06-03 回车选中焦点所在的皮肤 | PASS | 焦点卡片「TGC」/ data-skin=tgc / 记忆=tgc |
| TC-SE-06-04 窄屏：底部抽屉打开并可切换皮肤，Esc 可关闭 | PASS | 抽屉=true / 3 秒内切到 Ocean=true / data-skin=ocean / Esc 关闭=true / 截图 .tmp/skin-effect-shots/baseline/TC-SE-06-05-mobile-sheet.png |
