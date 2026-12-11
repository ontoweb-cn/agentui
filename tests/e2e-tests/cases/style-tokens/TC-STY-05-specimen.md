# TC-STY-05 specimen 四皮肤 × 明暗截图
目的：用户可见外观符合手册 §1-§4。
前置：夹具 make-specimen.mjs 与 shoot.sh 可用。
步骤：1) node fixtures/style-tokens/make-specimen.mjs repo（基线）或 gen（实施后）生成静态 specimen 页；2) bash fixtures/style-tokens/shoot.sh <baseline|after> 对 4 皮肤×明暗各截一张；3) 逐对对比 baseline/ 与 after/。
预期：主按钮=各皮肤品牌色且文字清晰；错误红为新值；圆角四档可视区分；其余元素与基线一致（预期差异表见 spec）；graphite 橙、ocean 蓝按钮确认。
证据路径注记（2026-12-11）：本机 WSL mirrored 网络下 Hyper-V 防火墙未开 loopback，Windows 无法访问 WSL 内 dev server（修复需管理员），故经 file:// 静态页截图——同一套类名、同一份令牌源编译产物，证据价值等同；网络打通后可改回 iframe.html 直截。
结果：PASS：after 8 张已采（results/style-tokens/after/），与 baseline 逐对核对，差异均在预期项（主按钮品牌色、错误红、配对文字色、圆角档）；比对中发现暗色 destructive 填充回归并已修正（见 spec/2.4）。