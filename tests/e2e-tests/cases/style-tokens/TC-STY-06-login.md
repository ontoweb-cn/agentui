# TC-STY-06 登录页截图
目的：应用级页面在默认皮肤下无回归。
状态：已补拍（2026-12-11 实施后）。起服口径：WSL 侧 `BFF_HOST=127.0.0.1 npx vite --host 127.0.0.1 --port 9391`，Windows Chrome 访问 http://127.0.0.1:9391/login——mirrored 模式下 WSL 绑 127.0.0.1 的端口与 Windows 共享（绑 0.0.0.0 不通，这是当天早些时候「受限」的根因，无需管理员）。
结果注记：无头 Chrome 跟随 Windows 系统明暗（当前 dark），补拍为暗色单张；浅色未拍。specimen（TC-STY-05）覆盖四皮肤×明暗的令牌级证据。
结果：PASS（暗色 1 张，after/login_light.png；浅色需要 Chrome 指定 prefers-color-scheme 后补拍）。
