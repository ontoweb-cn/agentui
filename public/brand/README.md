# brand/ —— 品牌资产目录（构建期注入，勿提交标识资产）

本目录按品牌存放静态标识资产（`<brand>/logo.png`、`favicon-*.png`），由
`src/utils/brand.ts` 的 `brandLogo()/brandFavicon()` 按 `brand/<BRAND>/...` 约定引用。

**学校/客户标识资产不入本仓**（agentui 计划开源）。品牌化构建（如 `VITE_BRAND=tgc`）
所需的资产与标识字符串由部署方品牌包提供——见 tgc-aihub-web 仓 `brand/tgc/`
（assets + brand.env）及 `docs/brand-pack-design.md`。

- CI：Jenkins 参数 `BRAND_PACK_DIR` 指向品牌包目录，构建前自动拷入本目录（第四道
  防呆：tgc 构建缺包直接 error）。
- 本地调试：按品牌包 README 的「本地调试」一节手工拷入（`public/brand/*/` 已
  gitignore，不会误提交）。
