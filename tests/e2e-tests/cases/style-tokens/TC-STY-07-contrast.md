# TC-STY-07 对比度
目的：T7 文字色表与 T8 验收达标。
步骤：node fixtures/style-tokens/gen-tokens.mjs --report 输出新值全表；核对 8 组合 primary-foreground ≥4.5、state-error 文字 ≥4.5（八组合）、state-success-text/warning-text ≥4.5。
预期：全部 ≥4.5；默认皮肤浅色按钮边界对比度 ≈2.28 记录为已知取舍（手册 §3）。
结果：PASS：品牌按钮文字 5.06–10.71、错误文字浅 ≥4.61/深 6.21、成功/警告文字 ≥4.51；填充按钮白字压 #DC2626 两种模式 4.83；默认皮肤浅色按钮边界 2.28 为已知取舍（手册 §3）。