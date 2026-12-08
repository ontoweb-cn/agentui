# TC-TGC-03 · 运行时 DOM 与持久化

> 截图目录：`tests/e2e-tests/results/tgc-skin/TC-TGC-03/`
> 前置依赖：jest（jsdom）可运行
> 隔离声明：每个用例使用独立 `storageKey`（`tgc-skin-test-*`），结束后清空；不触碰共享数据（R3/R5）
> 原生弹窗：无
> R6 口径：本机无浏览器，采用 jsdom 渲染真实 React 组件树并断言 `documentElement`，属 DOM 级真实行为，非伪造

---

## TC-TGC-03-01 品牌实例无存储时默认 `tgc`

| 项 | 内容 |
|---|---|
| 目的 | D3「tgc 实例默认启用」生效 |
| 前置 | `localStorage` 无皮肤键 |
| 测试数据 | `defaultSkin='tgc'`（由品牌开关解析而来） |
| 优先级 | P0 |
| 关联手册 | §4 默认皮肤的规则 |

| # | 操作（组件渲染） | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 渲染 `<ThemeProvider defaultSkin="tgc" storageKey="tgc-skin-test-a">` | `documentElement.dataset.skin === 'tgc'` | jest 输出 |
| 2 | 同上 | `localStorage['tgc-skin-test-a-skin'] === 'tgc'` | jest 输出 |

## TC-TGC-03-02 非品牌实例不写 `data-skin`

| 项 | 内容 |
|---|---|
| 目的 | 默认皮肤保持宿主原行为 |
| 前置 | 无存储 |
| 测试数据 | `defaultSkin='default'` |
| 优先级 | P0 |
| 关联手册 | §4 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 渲染 `<ThemeProvider defaultSkin="default" storageKey="tgc-skin-test-b">` | `documentElement.hasAttribute('data-skin') === false` | jest 输出 |

## TC-TGC-03-03 历史选择优先于默认值

| 项 | 内容 |
|---|---|
| 目的 | 不覆盖用户已选皮肤 |
| 前置 | `localStorage['tgc-skin-test-c-skin'] = 'graphite'` |
| 测试数据 | 同上 + `defaultSkin='tgc'` |
| 优先级 | P0 |
| 关联手册 | §4 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 渲染 Provider 并读取 | `dataset.skin === 'graphite'` | jest 输出 |

## TC-TGC-03-04 切换到 `tgc` 后落盘

| 项 | 内容 |
|---|---|
| 目的 | 切换可持久化，刷新不丢 |
| 前置 | 默认皮肤 `default` |
| 测试数据 | `setSkin('tgc')` |
| 优先级 | P0 |
| 关联手册 | §3-1 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 触发 `setSkin('tgc')` | `dataset.skin === 'tgc'` 且 storage 为 `tgc` | jest 输出 |

## TC-TGC-03-05 深色模式下皮肤与明暗共存

| 项 | 内容 |
|---|---|
| 目的 | 深翠暗色由 `.dark` + `data-skin` 共同决定 |
| 前置 | `defaultTheme=Dark` |
| 测试数据 | `defaultSkin='tgc'` |
| 优先级 | P0 |
| 关联手册 | §3-2 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 渲染后读 `documentElement.classList` | 含 `dark`，且 `dataset.skin === 'tgc'` | jest 输出 |

## TC-TGC-03-06 悬停预览后还原

| 项 | 内容 |
|---|---|
| 目的 | 预览不污染已提交皮肤 |
| 前置 | 已提交 `tgc` |
| 测试数据 | `previewSkin('ocean')` → `previewSkin(null)` |
| 优先级 | P1 |
| 关联手册 | §2 悬停预览 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 预览 `ocean` | `dataset.skin === 'ocean'`，storage 仍为 `tgc` | jest 输出 |
| 2 | 结束预览 | `dataset.skin === 'tgc'` | jest 输出 |

## TC-TGC-03-07 非法皮肤 id 被忽略

| 项 | 内容 |
|---|---|
| 目的 | 脏 id 不写坏根节点 |
| 前置 | 默认皮肤 `default` |
| 测试数据 | `setSkin('not-a-skin')` |
| 优先级 | P1 |
| 关联手册 | §5 错误路径 |

| # | 操作 | 预期结果 | 证据文件 |
|---|---|---|---|
| 1 | 触发非法 id | `dataset.skin` 不变（无属性） | jest 输出 |
