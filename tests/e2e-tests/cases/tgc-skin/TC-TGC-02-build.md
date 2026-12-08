# TC-TGC-02 · 构建与产物

> 截图目录：`tests/e2e-tests/results/tgc-skin/TC-TGC-02/`
> 前置依赖：`npm run build` 可用；Node 20+
> 隔离声明：只写 `dist/`（构建产物），不写业务数据
> 原生弹窗：无
> R6 口径：本组用「产物反查」替代「打开页面看颜色」，因为本机无浏览器；反查对象是**真实 served 产物**，不是源码

---

## TC-TGC-02-01 品牌构建成功

| 项 | 内容 |
|---|---|
| 目的 | tgc 品牌构建零错误 |
| 前置 | 代码已实施 |
| 测试数据 | 环境变量 `VITE_BRAND=tgc` |
| 优先级 | P0 |
| 关联手册 | §3 预期结果 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `VITE_BRAND=tgc npm run build` | 退出码 0，`dist/index.html` 生成 | `01-build.log` |
| 2 | `ls dist/assets/*.css` | 至少 1 个 css 资源 | `01-build.log` |

## TC-TGC-02-02 产物含 tgc 皮肤 token

| 项 | 内容 |
|---|---|
| 目的 | 皮肤真的进了发布产物（不是只在源码里） |
| 前置 | 02-01 成功 |
| 测试数据 | `--bg-base:#faf9f6`（或压缩后等价写法）、`0 119 61` |
| 优先级 | P0 |
| 关联手册 | §3 预期结果 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `grep -o -- "data-skin=tgc" dist/assets/*.css \| head` | 命中（选择器被保留） | `02-bundle-grep.txt` |
| 2 | `grep -oi -- "117 61\|#00773d" dist/assets/*.css \| head -3` | 命中品牌绿 | `02-bundle-grep.txt` |

## TC-TGC-02-03 非品牌构建仍内置 tgc 皮肤

| 项 | 内容 |
|---|---|
| 目的 | 皮肤注册与品牌开关解耦：非品牌实例也能在菜单里选到 TGC |
| 前置 | 无 |
| 测试数据 | 无 `VITE_BRAND` |
| 优先级 | P1 |
| 关联手册 | §1 皮肤清单 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `npm run build`（不带品牌） | 退出码 0 | `03-build-default.log` |
| 2 | `grep -o -- "data-skin=tgc" dist/assets/*.css \| head -1` | 命中 | `03-bundle-grep.txt` |

## TC-TGC-02-04 品牌标题回归

| 项 | 内容 |
|---|---|
| 目的 | 确认既有品牌链路未被皮肤改动破坏 |
| 前置 | 02-01 成功 |
| 测试数据 | 无 |
| 优先级 | P1 |
| 关联手册 | §3 预期结果 |

| # | 操作（命令） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | `grep -o "<title>[^<]*</title>" dist/index.html` | `<title>AI中台</title>` | `04-title.txt` |
