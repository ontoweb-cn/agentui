# TC-BP：品牌包构建注入与防呆

组头：截图目录 `results/tgc-brand-portal/`｜前置：node20 宿主、品牌包夹具就位｜隔离：只读夹具+临时目录（用例末清理）｜R6 声明见大纲。

## TC-BP-01 缺省品牌构建形态

| # | 操作 | 预期结果 | 截图/证据 |
|---|---|---|---|
| 1 | `VITE_BUILD_SOURCEMAP=false npm run build`（无任何品牌 env） | 构建成功 | 构建日志 |
| 2 | 检查 `dist/index.html`、`dist/aihub.html` 的 `<title>` | 均为 `<title>INTELLECT</title>` | `TC-BP-01-default-title.txt` |
| 3 | 全 dist grep `brand/tgc/` | 0 处引用 | 同上 |
| 4 | 检查 `dist/` 无校徽资产 | `find dist -path '*brand/tgc*'` 为空 | 同上 |

## TC-BP-02 tgc 品牌构建（品牌包注入，模拟 CI）

前置：`mkdir -p public/brand/tgc && cp <品牌包>/assets/* public/brand/tgc/`；`set -a; . <品牌包>/brand.env; set +a`。

| # | 操作 | 预期结果 | 截图/证据 |
|---|---|---|---|
| 1 | `VITE_BASE_URL=/tgc/ VITE_BRAND=tgc VITE_BRAND_APP_NAME=… npm run build` | 构建成功 | 构建日志 |
| 2 | `dist/aihub.html` title | `<title>AI中台</title>`（= brand.env 的 APP_NAME） | `TC-BP-02-tgc-title.txt` |
| 3 | `dist/aihub.html` 含 `brand/tgc/` favicon 引用 | ≥1 处 | 同上 |
| 4 | 校徽资产 | `dist/brand/tgc/logo.png` 存在 | 同上 |
| 5 | 校训字符串进 JS（`grep -r '正则' dist/chunk dist/entry`） | ≥1 chunk 命中 | 同上 |
| 6 | 校名字符串进 JS | ≥1 chunk 命中 | 同上 |
| 7 | 思源宋体切片 | `find dist -name 'noto-serif*'` 非空 | 同上 |
| 8 | 清理 | `rm -rf public/brand/tgc`（gitignore 兜底防误提交） | — |

> 回归修订：2026-12-10 首轮检查 grep 目录误扫（JS 在 dist/chunk|entry 非 assets），
> 修正为全 dist 检查口径。

## TC-BP-03 CI 第四道防呆（tgc 缺品牌包）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | Jenkinsfile 逻辑级：`VITE_BRAND=tgc` 且 `BRAND_PACK_DIR` 空 → 参数校验阶段 | `error('VITE_BRAND=tgc 必须提供 BRAND_PACK_DIR…')` | 代码断言（Jenkinsfile 校验段） |
| 2 | brand.env 缺 VITE_BRAND_APP_NAME（构造临时包）→ Jenkinsfile 注入段 | `error('品牌包 … 未解析到 VITE_BRAND_APP_NAME…')` | `TC-BP-03-missing-key.md` |

## TC-BP-04 verify-image-brand.sh title 参数化

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 1 | `bash -n` 语法检查 | 通过 | — |
| 2 | 三参形态（`<img> tgc '<自定义title>'`）判定分支读取第 3 参 | 代码审查：`expect_title="${3:-AI中台}"` 且失败分支使用之 | `TC-BP-04-script-param.txt` |
| 3 | 真镜像判定 | R6-2：需 docker，本机不可用则受限（判据与 TC-BP-02 产物检查同源） | R6 注记 |

## TC-BP-03+ 评审硬化负例（2026-12-10 评审整改后新增）

| # | 操作 | 预期结果 | 证据 |
|---|---|---|---|
| 3 | BRAND_PACK_DIR 含单引号（`x';rm -rf /;echo '`）→ 参数校验段 | 正则白名单 `^[A-Za-z0-9._/-]+$` 不匹配 → error('BRAND_PACK_DIR 非法…') | `TC-BP-03-hardening-sim.txt` |
| 4 | BRAND_PACK_DIR 含 `..`（`../etc`）→ 参数校验段 | 路径穿越拒绝 → error('BRAND_PACK_DIR 禁止路径穿越片段…') | 同上 |
| 5 | brand.env 值含单引号（`VITE_BRAND_APP_NAME='AI'中台'`）→ 注入段 | fail-fast → error('…值含单引号(解析歧义,拒绝注入)') | 同上 |
