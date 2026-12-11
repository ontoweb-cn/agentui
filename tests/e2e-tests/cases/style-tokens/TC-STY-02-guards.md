# TC-STY-02 守卫脚本
目的：type-check 链上三个令牌守卫全部通过。
步骤：npm run check:color-tokens && npm run check:skins && node scripts/check-theme-tokens.mjs。
预期：三个脚本退出码 0，无 error。
结果：PASS：check-color-tokens（基线 298 无新增）、check-skins（4 套皮肤）、check-theme-tokens（142 令牌、悬空 0、棘轮 142）全绿。