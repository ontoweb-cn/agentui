# TC-STY-04 构建与 served 反查
目的：生产构建成功且新令牌链进入产物。
步骤：VITE_BUILD_SOURCEMAP=false VITE_MINIFY=esbuild npm run build；起静态服务；curl 产物 CSS grep "--background: #ffffff" 与 "--primary: #11c566"（大小写不敏感）。
预期：构建 0 错误；产物含新根变量串；主 CSS 体积与基线相差 <5%。
结果：PASS：NODE_OPTIONS=--max-old-space-size=6144 + 降耗旗标，built in 1m19s；产物反查 --destructive:#dc2626 ×2、--state-error:#f87171 ×1、三元组残留 0。（注：默认 4GB 堆在本批改动后 OOM，需提堆，已记入记忆）