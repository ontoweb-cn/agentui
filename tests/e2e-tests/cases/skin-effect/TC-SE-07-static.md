# TC-SE-07 · 静态门禁与产物反查

> 模块：`skin-effect` · 2026-12-09 · 关联：[测试大纲](../../outline/skin-effect.md) · 手册：[皮肤切换 v2](../../../../docs/skin-switcher-manual.md) §1、§3.8
> 执行：`node tests/e2e-tests/fixtures/skin-effect/run.mjs --dist <构建产物> --label <标签> --only TC-SE-07 --static`
> 隔离声明：只读仓库源码与构建产物，不产生业务数据 · 原生弹窗：无
> 结果：`results.md`
> 说明：本组是技术印证——把「手册承诺的东西真的进了发布产物」固化成可重复执行的检查。门禁脚本跑在**当前源码树**上，产物反查跑在 `--dist` 指向的构建上。

---

## 门禁脚本（源码树）

| # | 命令 | 印证什么 | 关联手册 |
|---|---|---|---|
| 01 | `node scripts/check-skins.mjs` | 皮肤结构、取值格式、两段键集合一致、生成物未过期、色板 / 色点一致、与 Default 的色差目标、关键对比度 | §1.1、§3.3 |
| 02 | `node scripts/check-color-tokens.mjs` | 组件代码没有新增裸色值 | — |
| 03 | `node scripts/check-theme-tokens.mjs` | `@theme` 令牌无悬空引用、键集合不减 | — |
| 04 | `npx tsc --noEmit` | 类型 | — |
| 05 | jest 皮肤相关 4 套 | Provider、面板、网格、TGC 取值的单元行为 | §3、§4、§6 |

## 产物反查（真实 served 产物）

| # | 检查 | 预期 | 关联手册 | 基线 |
|---|---|---|---|---|
| 06 | `index.html` 内容 | 含实例默认皮肤（`data-default-skin`）、存储键与启动脚本 | §3.8 首屏 | FAIL |
| 07 | HTML 链接的主样式包 | 含三套皮肤的全部选择器，不再随懒加载 chunk 运行时插入 | §3.8 首屏 | FAIL |
| 08 | 主样式包含 `--bg-nav` | 出现 | §1.1 侧栏面色 | FAIL |
| 09 | `--background` 声明 | 不再是 hsl 三元组（`bg-background` 取值合法、随皮肤） | 粘性表头 / 提示消息底色 | FAIL |

证据文件：`results.md` 各行说明列（退出码或命令输出尾部、命中的样式文件名、声明原文）。
