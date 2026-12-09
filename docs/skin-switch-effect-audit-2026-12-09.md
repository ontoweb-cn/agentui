# 皮肤切换效果审计（skin-switch-effect-audit）

> **基线**：代码 `main` @ `830f5d8`（2026-12-09 13:26）；皮肤相关代码最后一次变更为 `188d635`（2026-12-08 23:55）。审计日期 2026-12-09。
> **量测对象**：仓库内现成的生产构建 `dist/`（2026-12-08 23:40 构建，TGC 品牌实例），样式包 `assets/css/main-kOn2jrhF.css` 与 `assets/css/theme-provider-DGLipY8d.css`。HEAD 比该构建多几个提交（开发专区菜单、文件共享等），均不涉及皮肤代码；构建产物里的皮肤 CSS 与 HEAD 源码逐值一致。
> **审计方法**：代码检索 + 颜色 token 使用量静态统计 + 无头 Chrome 真实页面量测（计算样式归因、截图逐像素比较）+ 真实 UI 流程走查。
> **文档定位**：只记录现状、证据与初步改进方向，**不是升级计划**；升级计划另行制订。

---

## 一、结论速览

1. **切换机制本身正确。** 真实 UI 走查通过：悬停预览会实时改写 `<html data-skin>`，移出还原，点击提交并写入 localStorage，刷新后保持。
2. **“看不出变化”是三层原因叠加：**
   - 皮肤色板与默认值差异极小。底色、面色与描边的 ΔE 多在 2～6（深色下 TGC 略大），浅色下四套皮肤的面色 `--bg-component` 全是 `#ffffff`；真正不同的只有强调色。
   - 皮肤只覆盖 27 个颜色 token，全项目另有 77 个在用的颜色 token 不随皮肤变化。
   - 界面本身近乎单色。页面“有色像素”只占 0.3%～1.8%，强调色几乎没有落点。
3. **实测差异：** 除 TGC 深色外，切换皮肤后“明显变化”的像素不超过 1.25%；TGC 深色是整页均匀偏移 ΔE≈13 的色调差。
4. **附带查出 8 处逻辑/体验缺陷**（§五）。其中入口色点在浅色下不可见、首屏白闪、多标签页不同步、`--background` 浅色取值非法已实测确认。
5. **切换面板的缩略图夸大了差异。** 缩略图里主色块醒目、四套看起来截然不同，点上去真实页面几乎不变，落差正对应“感觉没变”。

---

## 二、现状：皮肤机制如何工作

### 2.1 运行链路

| 环节 | 位置 | 说明 |
|---|---|---|
| Provider | `src/components/theme-provider.tsx` | 持有明暗偏好与皮肤 id；`useEffect` 把 `.dark` 与 `data-skin` 写到 `<html>`（`:145-173`），默认皮肤不写属性（`:69-76`） |
| 挂载 | `src/app.tsx:101-107` | `defaultTheme=Dark`，`defaultSkin=resolveDefaultSkin(isBranded)`（品牌实例为 `tgc`），`storageKey="intellect-ui-theme"` |
| 持久化 | localStorage | `intellect-ui-theme`（明暗）、`intellect-ui-theme-skin`（皮肤） |
| 皮肤清单 | `src/skins/manifest.json` | 4 套：default / ocean / graphite / tgc，含 `preview` 与 `palette` |
| 皮肤样式 | `src/skins/{ocean,graphite,tgc}.css` | 每套两段：`:root[data-skin='x']:not(.dark)` 与 `:root[data-skin='x'].dark`，特异性 (0,3,0)，压过 `tailwind.css` 的 `:root` / `.dark` |
| 装配 | `src/skins/index.ts:17-20` | 静态 import 各皮肤 CSS；经 `theme-provider.tsx` 引入，生产包里是独立的 `theme-provider-*.css`，随 app chunk 在运行时加载 |
| 入口 UI | `src/layouts/components/skin-menu.tsx`、`src/components/skin-picker/` | 明暗三档分段 + 两列皮肤网格 + 悬停预览；顶栏与管理后台侧栏各一处 |
| 守卫 | `scripts/check-skins.mjs` | 校验 manifest、两段完整性（L1 清单 23 个键，`:43`）、取值格式、品牌镜像、死键 |

悬停预览（`previewSkin`，`theme-provider.tsx:226-252`）只改 DOM 属性，用 rAF 合并写入，不落 storage、不发事件。

### 2.2 皮肤覆盖的范围

`check-skins.mjs` 的 L1 清单 23 个键加品牌镜像 4 个键，共 27 个：背景 7、文本 4、描边 3、强调色 2、shadcn 兼容层 7、TRAE 绿 4。完整取值对照见附录 A。

### 2.3 token 体系：四套命名并存

| 命名族 | 示例 | 消费格式 | 说明 |
|---|---|---|---|
| 设计色 | `--bg-*`、`--text-*`、`--border-*`、`--accent-*`、`--state-*` | 完整色值或 rgb 三元组 | 工具类形如 `bg-bg-base`、`text-text-primary` |
| shadcn 语义色 | `--primary`、`--muted`、`--popover`、`--sidebar-*` 等 | hsl 三元组 | `--card`、`--secondary`、`--border`、`--background`、`--foreground` 在 `tailwind.config.js` 里被映射到别的变量，对它们做皮肤覆盖不生效（`check-skins.mjs` 列为死键） |
| 旧语义别名 | `--colors-*`、`--background-*` | 多为 rgba | RAGFlow 遗留，部分在 `tailwind.css` 里指向设计色 |
| TRAE | `--trae-*` | 完整色值 | spec-013；皮肤只覆盖 `--trae-green` 系列 4 个，`--trae-ink / grey / line / surface / nav-bg` 不覆盖 |

静态统计（范围 `src/` 与 `packages/`，不含测试与 stories）：颜色 token 共 140 个 = 皮肤覆盖 27 + 未覆盖但在用 77 + 未覆盖且无引用 36。

| 分类 | token 数 | 类名引用 | 直接 `var()` 引用 |
|---|---|---|---|
| 皮肤覆盖 | 27 | 4734 | 80 |
| 未覆盖、在用 | 77 | 2295 | 76 |
| 未覆盖、无引用 | 36 | 0 | 0 |

引用数是源码里工具类的出现次数，按“类 → 属性 → 变量”展开，同一工具类作用于多个属性时各计一次。

引用最多的未覆盖 token：`--muted-foreground`（467）、`--state-error`（363）、`--background`（285）、`--sidebar-accent-foreground`（177）、`--primary-foreground`（117）、`--state-warning`（117）、`--bg-input`（115）、`--state-success`（109）、`--destructive-foreground`（97）。全表见附录 B。

另有三类颜色不经过 token：

- `src/**/*.less` 约 150 处 hex/rgb 字面量（16 个文件）；
- `bg-white` / `bg-black` 一类工具类 48 处，其中 `src/components/ui/` 9 处；
- 约 20 个文件只按明暗（`isDark`）选配色（代码高亮、Monaco、Markdown、空状态插图等），不跟皮肤。

`scripts/check-color-tokens.mjs` 的 ratchet 基线为 298 处 / 63 个文件，但只扫 `.ts` / `.tsx`，不认 `bg-white` / `bg-black`，还把整个 `src/components/ui/` 与 stories 列为白名单，上面两类都不在检查范围内。

### 2.4 既有文档已记录的相关问题

- `docs/skin-switcher-ui-refresh-plan.md` 的 U-1 已指出浅色下三套皮肤“几乎同色”，但那一轮改造只换了缩略图的表达方式，没有动色板。
- `docs/tgc-skin-manual.md` §3 预期结果第 4 条把“整页配色淡入过渡未实现”列为已知差距。
- 同一手册 §3 预期结果第 2、3 条写“主操作、链接、选中态为校方标准绿”“侧边栏、弹层、表格、表单、Toast 均随皮肤变化”，与实测不符（见 §三 3.2、3.3 与 §四 R-3）。

---

## 三、实测数据

### 3.1 切换后页面变了多少（像素级）

同一页面在同一明暗下，分别以 Default 与目标皮肤渲染并截图，逐像素计算 ΔE76。

| 页面 | 明暗 | 页面有色像素 | Ocean | Graphite | TGC |
|---|---|---|---|---|---|
| 首页 `/` | 浅 | 1.0% | 0.67% | 0.02% | 0.65% |
| 首页 `/` | 深 | 1.0% | 0.16% | 0.04% | 98.42% \* |
| 聊天 `/tasks/chat` | 浅 | 1.7% | 0.70% | 0.02% | 0.73% |
| 聊天 `/tasks/chat` | 深 | 1.7% | 0.21% | 0.05% | 96.48% \* |
| 知识库 `/datasets` | 浅 | 1.8% | 1.25% | 0.02% | 1.21% |
| 知识库 `/datasets` | 深 | 1.8% | 0.28% | 0.07% | 97.18% \* |
| 系统 `/system/apps` | 浅 | 0.6% | 0.62% | 0.02% | 0.60% |
| 系统 `/system/apps` | 深 | 0.7% | 0.54% | 0.14% | 99.12% \* |
| 设置 `/user-setting/model` | 浅 | 0.3% | 0.62% | 0.00% | 0.73% |
| 设置 `/user-setting/model` | 深 | 0.3% | 0.67% | 0.00% | 98.58% \* |

列含义：

- **页面有色像素**：Lab 彩度大于 15 的像素占比（隔行采样），衡量页面本身有多少非黑白灰的颜色。
- **Ocean / Graphite / TGC**：相对 Default 皮肤，ΔE76 ≥ 10（“明显变化”）的像素占比。
- **\* TGC 深色**：整页均匀偏移，平均 ΔE 12.5～14.0，没有任何像素达到 ΔE 25。这是并排才看得出的色调差，不是局部变化。
- 其余各组平均 ΔE 2.6～6.5，ΔE ≥ 25 的像素都不超过 0.15%。

列表为空时另测过 `/`、`/tasks/chat`、`/knowledge/dataset`、`/system/apps`、`/user-setting/model`，结论相同：明显变化 0～1.25%。

肉眼看截图：Default 与 Ocean 在浅色下只差一层极淡的偏蓝，在深色下基本分不出来。

### 3.2 未跟随皮肤的区域（计算样式归因）

对页面内每个可见元素读取计算样式，按“自身可见绘制面积”（盒子面积减去不透明子元素的遮挡）归因到驱动它的 token。

| 页面 / 明暗 | 未跟随的区域 | token | 面积 |
|---|---|---|---|
| 首页（8 张知识库卡片）/ 深 | 知识库卡片底 | `--bg-input`（未覆盖） | 约 11.2 万 px |
| 知识库 `/datasets` / 深 | 卡片底 | `--bg-input`（未覆盖） | 约 22 万 px |
| 设置 `/user-setting/model` / 深 | 下拉与输入框底 | `--bg-input`（未覆盖） | 约 7.5 万 px |
| 各页 / 深 | 侧栏 | `--bg-base`（已覆盖，Ocean / Graphite 下 ΔE 约 3～5.5） | 约 25 万 px |
| 聊天 `/tasks/chat` / 各明暗 | 文字 | `--trae-ink`、`--trae-grey-2`（未覆盖）及无 token 类名的元素 | 约 78% 的字符在任何皮肤下颜色不变 |

`--bg-input` 在深色下固定为 `rgba(255,255,255,0.05)`，被 `Card`、`Input`、`Textarea`、`Select`、`Command` 与 outline 按钮使用（`src/components/ui/card.tsx:12`、`input.tsx:74`、`select.tsx:35` 等），是界面里最常见的容器底色之一，皮肤没有覆盖它。

侧栏（`src/layouts/components/hub-layout.tsx:87`，`bg-bg-base`）是面积最大的单一表面，它与内容区底色相同，整页只有一个平面色。

### 3.3 四套皮肤下取值不变的工具类（探针实测）

在真实页面里插入带工具类的探针元素，读取计算值：

| 工具类 | 映射 token | 浅色 | 深色 |
|---|---|---|---|
| `bg-background` | `--background` | 不变：透明（取值非法） | 不变：`rgb(11,10,18)` |
| `bg-popover` | `--popover` | 不变：`rgb(255,255,255)` | 随皮肤变 |
| `bg-card` | `--background-inverse-standard` | 随皮肤变 | 随皮肤变 |
| `text-card-foreground` | `--background-inverse-standard-foreground` | 不变：`rgb(92,81,81)` | 不变：`rgb(255,255,255)` |
| `bg-muted` | `--muted` | 随皮肤变 | 随皮肤变 |
| `text-muted-foreground` | `--muted-foreground` | 不变：`rgb(100,116,139)` | 不变：`rgb(127,142,163)` |
| `bg-accent` | `--accent` | 随皮肤变 | 随皮肤变 |
| `text-accent-foreground` | `--accent-foreground` | 不变：`rgb(15,23,42)` | 不变：`rgb(248,250,252)` |
| `bg-primary` | `--primary` | 随皮肤变 | 随皮肤变 |
| `text-primary-foreground` | `--primary-foreground` | 不变：`rgb(248,250,252)` | 不变：`rgb(2,2,5)` |
| `bg-secondary` | `--background-inverse-strong` | 随皮肤变 | 随皮肤变 |
| `text-secondary-foreground` | `--background-inverse-strong-foreground` | 随皮肤变（token 在浅色下未定义，回落到继承色） | 不变：`rgb(255,255,255)` |
| `border-input` | `--input` | 不变：`rgb(226,232,240)` | 不变：`rgb(29,40,58)` |
| `bg-sidebar` | `--sidebar-background` | 随皮肤变 | 随皮肤变 |
| `text-sidebar-foreground` | `--sidebar-foreground` | 随皮肤变 | 随皮肤变 |
| `border-sidebar-border` | `--sidebar-border` | 不变：`rgb(229,231,235)` | 不变：`rgb(39,39,42)` |
| `bg-bg-input` | `--bg-input` | 不变：透明 | 不变：`rgba(255,255,255,0.05)` |
| `text-trae-grey` | `--trae-grey` | 不变：`rgb(58,64,60)` | 不变：`rgb(200,204,201)` |
| `border-trae-line` | `--trae-line` | 不变：`rgba(0,0,0,0.18)` | 不变：`rgba(255,255,255,0.18)` |
| `bg-text-primary` | `--text-primary` | 随皮肤变（四套都是近黑） | 随皮肤变（四套都是近白） |
| `bg-accent-primary` | `--accent-primary` | 随皮肤变 | 随皮肤变 |
| `text-text-secondary` | `--text-secondary` | 随皮肤变 | 随皮肤变 |
| `bg-bg-card` | `--bg-card` | 随皮肤变 | 随皮肤变 |
| `bg-bg-component` | `--bg-component` | 不变：`rgb(255,255,255)` | 随皮肤变 |

### 3.4 真实 UI 流程走查

用真实鼠标事件驱动，结果如下：

| 步骤 | 结果 | 判定 |
|---|---|---|
| 首次访问（品牌实例，无历史选择） | `<html>` 为 `class="dark" data-skin="tgc"`，localStorage 写回 `tgc` / `dark` | 符合预期 |
| 悬停 Ocean / Graphite / TGC / Default | `data-skin` 依次变为 `ocean` / `graphite` / `tgc` / 属性移除，storage 不变 | 通过 |
| 移出网格 | 回到已提交的 `tgc` | 通过 |
| 点击 Ocean | `data-skin="ocean"`，`intellect-ui-theme-skin=ocean` | 通过 |
| 点“浅色” / “跟随系统” | `<html>` 类与 `intellect-ui-theme` 同步 | 通过 |
| Esc 关闭面板 | 皮肤保持 Ocean | 通过 |
| 刷新 | 皮肤与明暗保持 | 通过 |
| 另一个标签页切到 Graphite | 当前标签页仍是 Ocean，直到刷新 | **未同步**（D-4） |
| 加载过程逐帧记录 | 47ms 首帧为白底，388ms 才变成深色（普通刷新 51ms → 377ms） | **白闪约 340ms**（D-2） |

---

## 四、根因

### R-1　色板差异太小

皮肤的中性色与默认值几乎相同，只有强调色真正不同。关键 token 对照（完整表见附录 A）：

| token | Default | Ocean | Graphite | TGC |
|---|---|---|---|---|
| `--bg-base`（浅） | `#ffffff` | `#f7faff` | `#f6f5f3` | `#faf9f6` |
| `--bg-component`（浅） | `#ffffff` | `#ffffff` | `#ffffff` | `#ffffff` |
| `--bg-base`（深） | `#161618` | `#080d16` | `#131311` | `#0c1f15` |
| `--text-primary`（深，默认按钮与导航选中态的底色） | `#F6F6F7` | `#E9F0F9` | `#F4F3F0` | `#E6F0EA` |
| `--accent-primary`（浅） | `#11C566` | `#2563EB` | `#C86A08` | `#00773D` |
| `--accent-primary`（深） | `#11C566` | `#60A5FA` | `#F59E0B` | `#3CDB8A` |

TGC 深色的强调色与 Default 都是绿（ΔE 11.6）。所以在 TGC 实例上，Default 与 TGC 这两套最分不出来。

### R-2　皮肤覆盖面不足

140 个颜色 token 只覆盖 27 个；其余 113 个里 77 个在用（§2.3）。真实页面上已经看到后果：

- 深色下最常见的容器底色 `--bg-input` 不跟皮肤（§3.2）；
- `--muted-foreground`（467 处引用）、各 foreground 色、输入框与侧栏描边色在四套皮肤下完全相同（§3.3）；
- 还有 LESS 字面量、`bg-white` / `bg-black`、只按明暗选配色的第三方渲染器。

结果是即使色板有差异，页面上也总有一部分不跟着变。

### R-3　界面本身近乎单色

默认按钮与顶栏选中态都用 `bg-text-primary`，即近黑色或近白色，不是品牌色：

- 默认按钮：`src/components/ui/button.tsx:20-21`（`default` 变体 `bg-text-primary text-bg-base`）；
- 顶栏选中态：`src/layouts/components/global-navbar.tsx:154`、`:207`（`bg-text-primary border-b-2 border-b-accent-primary`）。

页面有色像素只占 0.3%～1.8%，皮肤唯一差异明显的强调色几乎没有落点。

### R-4　缩略图夸大了差异

缩略图（`src/components/skin-picker/skin-card.tsx` 的 `SkinThumb`）里主色块很醒目，四套看起来截然不同；真实页面上切到另一套皮肤后明显变化的像素只有 0～1.25%。这个落差就是“感觉没变”的直接来源。

---

## 五、逻辑与体验缺陷清单

| 编号 | 问题 | 位置 | 实测证据 |
|---|---|---|---|
| D-1 | 浅色模式下入口色点不可见。`preview[0]` 存的是底色而不是主色，四套皮肤在浅色下都是近白 | `src/skins/manifest.json:7` 等；`src/layouts/components/skin-menu.tsx:174-175`、`:202-206` | TGC 浅色下色点底色与边框都是 `rgb(250,249,246)` |
| D-2 | 每次加载先白屏再变色，约 340ms。`index.html` 没有主题启动脚本，类名要等 React 挂载后的 effect 才写 | `index.html`；`src/components/theme-provider.tsx:145` | 47ms 白底 → 388ms 深色（§3.4） |
| D-3 | 皮肤 CSS 在运行时加载的 chunk 里，即使加了启动脚本，首屏也先用不上皮肤色 | `src/skins/index.ts:17-20` | 构建产物是独立的 `theme-provider-*.css` |
| D-4 | 多标签页不同步，没有监听 `storage` 事件 | `src/components/theme-provider.tsx` | 标签页 2 切到 Graphite 后，标签页 1 仍是 Ocean（§3.4） |
| D-5 | `--background` 浅色值是 hsl 三元组，而消费侧直接 `var()` 取值，结果非法 | `tailwind.css:7`、`:174`；`tailwind.config.js:40` | `bg-background` 浅色为透明，深色固定 `rgb(11,10,18)` 不随皮肤（§3.3） |
| D-6 | 换肤没有过渡，瞬时切换让细微变化更难察觉 | — | 手册已记为已知差距 |
| D-7 | 面板打开时焦点落在“浅色”按钮并带焦点环，看起来像选中项 | `src/layouts/components/skin-menu.tsx:93-116` | 两种明暗下实测 `document.activeElement` 都是“浅色”按钮 |
| D-8 | Toast 走另一套主题：`useTheme` 来自 `next-themes`，应用里没有对应 Provider | `src/components/ui/sonner.tsx:3` | 代码走读：`theme` 取不到值，回落为 `system`；其样式类用了 `bg-background`（见 D-5） |

次要项（代码走读发现，未单独实测）：

- Context 的 value 对象每次渲染都新建，所有 `useTheme` 使用方随之重渲染（`theme-provider.tsx:266-278`）。
- `localStorage` 读写没有 try/catch，存储被禁用的环境下 Provider 会在启动时抛错（`theme-provider.tsx:91`、`:109`、`:160-161`）。
- `useTheme` 里的 `context === undefined` 检查是死代码，默认值是 `initialState`（`theme-provider.tsx:287`）。
- `--background-inverse-strong-foreground` 在浅色 `:root` 下未定义，`text-secondary-foreground` 回落到继承色（§3.3）。
- 管理后台登录页仍用旧的明暗开关 `ThemeSwitch`，与 `SkinMenu` 是两套入口（`src/pages/admin/login.tsx:38`、`:261`）。

---

## 六、初步改进方向（供制订升级计划参考）

以下是审计得出的方向，未排期，也不是最终方案。

### 6.1 方向清单

**让换肤看得出来**

| 编号 | 方向 | 说明 | 规模 |
|---|---|---|---|
| S-1 | 重定色板 | 侧栏/导航面与内容区拉开层次；各皮肤的底色、面色与 Default 的色差目标 ΔE ≥ 10；TGC 深色主色与 Default 拉开，或明确接受两者相近。在 `check-skins.mjs` 加色差阈值校验 | 中，需要设计确认 |
| S-2 | 覆盖扩到所有在用的颜色 token | 改成“少量种子变量 + 派生”，派生关系只在 `tailwind.css` 写一次，皮肤只提供种子值；避免手写 77 × 2 × N 条声明 | 中到大 |
| S-3 | 让品牌色出现在高显著度位置 | 顶栏选中态改用强调色。默认按钮在锁定目录 `src/components/ui/`，可不动；TGC 手册的承诺同步修正 | 小，属于视觉决策 |

**修缺陷**

| 编号 | 方向 | 说明 | 规模 |
|---|---|---|---|
| S-4 | 修 `preview` 浅色值 | 改为主色，并在 `check-skins.mjs` 加与 `--accent-primary` 的一致性校验 | 小 |
| S-5 | 消除首屏白闪 | `index.html` 内联主题启动脚本；皮肤 CSS 挪到入口样式 | 小 |
| S-6 | 跨标签页同步 | 监听 `storage` 事件 | 小 |
| S-7 | 换肤过渡 | 切换时给根节点临时加过渡类（约 250ms），尊重 `prefers-reduced-motion` | 小 |
| S-8 | 修 `--background` 与 Toast | `src/` 与 `packages/` 里没有 `hsl(var(--background))` 的消费方，把浅色值改成完整色值即可；Toast 在 `app.tsx` 里直接传 `theme`，不必改 `ui/` | 小 |
| S-9 | 小项 | Context value 加 memo、localStorage 读写加 try/catch、分段控件焦点样式、补齐 `--background-inverse-strong-foreground` 浅色值 | 小 |

**治本**

| 编号 | 方向 | 说明 | 规模 |
|---|---|---|---|
| S-10 | 收敛 token 体系 | 四套命名并存，36 个颜色 token 已无引用；清理死 token，别名只保留单一方向 | 中到大 |
| S-11 | 色值 ratchet 扩面 | 纳入 `bg-white` / `bg-black` 一类工具类、LESS 字面量与 `src/components/ui/` | 中 |
| S-12 | 回归脚本 | 把这次的像素差异量测做成脚本：皮肤与 Default 的差异低于阈值即失败 | 中 |

### 6.2 制订计划时需要先定的事

1. **皮肤的定位。** 是“整站配色方案”（现有手册的说法），还是“品牌色切换”。前者要重定色板并扩大覆盖；后者成本最低，但界面应如实表达，改成“主题色”选择器加色块。
2. **色板差异目标。** ΔE 阈值取多少，是否让侧栏/导航面着色。
3. **默认按钮与顶栏选中态是否改用品牌色。** 属于视觉变更。
4. **Default 与 TGC 的关系。** 两套在深色下几乎相同，保留两套还是合并。
5. **是否允许改 `src/components/ui/`。** 多数方向可以在目录外完成。

---

## 七、复现方法与局限

### 7.1 方法

- **环境**：WSL2 加 Windows 侧 Chrome 158（`--headless=new`），经 DevTools 协议驱动。视口 1440 × 900，DPR 1，`prefers-color-scheme` 为 dark。
- **服务**：零依赖的 node 静态服务托管 `dist/`，并在同一进程应答 `/api/bff/*` 桩接口。桩数据为 8 个知识库、8 个聊天会话。登录态用 `/?auth=<任意串>` 建立。
- **像素量测**：同一页面依次把 `<html>` 设为各皮肤（直接改 `data-skin` 与 `.dark`，等 550ms 让过渡结束），截图后逐像素比较（隔行采样）。
- **计算样式归因**：对 `#root *` 中的可见元素读计算样式，自身可见绘制面积 = 盒子面积 − 不透明子元素的遮挡；token 归因取元素或其祖先上驱动该属性的工具类。
- **探针**：向页面插入带工具类的元素，读取计算值。
- **UI 走查**：`Input.dispatchMouseEvent` 发真实鼠标事件。
- **阈值**：ΔE76，小于 2.3 记“看不出”，2.3～10 记“微弱”，10 以上记“明显”，25 以上记“强烈”。阈值是审计时取定的，不是行业标准。

量测脚本是针对本次审计写的一次性脚本，没有入库。

### 7.2 局限

- 量测的构建不是 HEAD。HEAD 多出的提交不涉及皮肤代码，结论不受影响。
- 后端是桩数据，页面内容比真实环境稀疏。真实页面卡片、表格、代码块更多，强调色占比可能略高，但中性色主导的结构不变。
- 没有覆盖聊天消息正文、代码高亮、PDF 与表格预览等内容区。这些区域多由只按明暗选配色的渲染器绘制，预计不跟皮肤。
- 管理后台只到了登录页（需要 admin 凭据），后台内页与其侧栏的皮肤入口没有量测；移动端底部抽屉也没有测。
- ΔE76 在深色区会高估差异（例如浅色下 `--text-primary` 的 ΔE 可到 13.5，但四套看起来都是黑），以像素量测为准。

---

## 附录 A：皮肤覆盖的 27 个 token 取值对照

ΔE 为在各自皮肤的底色（`--bg-base`）上合成后与 Default 比较的 ΔE76。

### A.1 浅色段

| token | 取值格式 | Default | Ocean | Graphite | TGC |
| --- | --- | --- | --- | --- | --- |
| `--accent` | hsl | `210 40% 96.1%` | `214 46% 96%` <br>ΔE 0.7 | `36 9% 95%` <br>ΔE 3.3 | `140 21.4% 94.5%` <br>ΔE 4.2 |
| `--accent-primary` | rgb | `17 197 102` | `37 99 235` <br>ΔE 145.9 | `200 106 8` <br>ΔE 98.3 | `0 119 61` <br>ΔE 34.9 |
| `--accent-primary-text` | rgb | `10 122 64` | `29 78 216` <br>ΔE 126.6 | `154 78 4` <br>ΔE 75.0 | `0 98 50` <br>ΔE 10.9 |
| `--background-inverse-standard` | color | `rgba(230, 227, 246, 0.15)` | `rgba(37, 99, 235, 0.08)` <br>ΔE 8.5 | `rgba(28, 27, 25, 0.06)` <br>ΔE 7.1 | `rgba(26, 46, 34, 0.06)` <br>ΔE 6.0 |
| `--background-inverse-strong` | color | `rgba(255, 255, 255, 0.15)` | `rgba(37, 99, 235, 0.14)` <br>ΔE 15.7 | `rgba(28, 27, 25, 0.12)` <br>ΔE 12.7 | `rgba(26, 46, 34, 0.1)` <br>ΔE 9.6 |
| `--bg-base` | color | `#fff` | `#f7faff` <br>ΔE 3.3 | `#f6f5f3` <br>ΔE 3.6 | `#faf9f6` <br>ΔE 2.6 |
| `--bg-canvas` | rgb | `246 246 247` | `247 250 255` <br>ΔE 2.6 | `246 245 243` <br>ΔE 1.6 | `250 249 246` <br>ΔE 2.3 |
| `--bg-card` | color | `rgba(0, 0, 0, 0.05)` | `rgba(31, 78, 158, 0.05)` <br>ΔE 4.8 | `rgba(28, 27, 25, 0.05)` <br>ΔE 3.0 | `#eef4f0` <br>ΔE 3.0 |
| `--bg-component` | color | `#fff` | `#fff` <br>ΔE 0.0 | `#fff` <br>ΔE 0.0 | `#fff` <br>ΔE 0.0 |
| `--bg-list` | rgb | `246 246 247` | `238 244 253` <br>ΔE 4.6 | `237 235 232` <br>ΔE 4.4 | `242 240 234` <br>ΔE 4.2 |
| `--border-accent` | color | `#000` | `#12243d` <br>ΔE 23.1 | `#1c1b19` <br>ΔE 9.9 | `#1a2e22` <br>ΔE 21.1 |
| `--border-button` | color | `rgba(0, 0, 0, 0.1)` | `rgba(22, 32, 51, 0.1)` <br>ΔE 3.6 | `rgba(28, 27, 25, 0.1)` <br>ΔE 2.5 | `rgba(26, 46, 34, 0.1)` <br>ΔE 2.1 |
| `--border-default` | color | `rgba(0, 0, 0, 0.2)` | `rgba(22, 32, 51, 0.2)` <br>ΔE 4.4 | `rgba(28, 27, 25, 0.2)` <br>ΔE 1.4 | `#d7e2db` <br>ΔE 8.7 |
| `--colors-text-neutral-strong` | color | `rgba(17, 16, 23, 1)` | `rgba(22, 32, 51, 1)` <br>ΔE 12.2 | `rgba(28, 27, 25, 1)` <br>ΔE 7.7 | `rgba(26, 46, 34, 1)` <br>ΔE 20.2 |
| `--destructive` | hsl | `0 100% 50%` | `0 84% 60%` <br>ΔE 31.9 | `0 72% 51%` <br>ΔE 25.7 | `8.5 51% 48.8%` <br>ΔE 51.3 |
| `--muted` | hsl | `210 40% 96.1%` | `214 46% 96%` <br>ΔE 0.7 | `36 9% 95%` <br>ΔE 3.3 | `45 23.5% 93.3%` <br>ΔE 5.7 |
| `--popover` | hsl | `0 0% 100%` | `0 0% 100%` <br>ΔE 0.0 | `0 0% 100%` <br>ΔE 0.0 | `0 0% 100%` <br>ΔE 0.0 |
| `--primary` | hsl | `222.2 47.4% 11.2%` | `218 62% 22%` <br>ΔE 19.7 | `26 8% 18%` <br>ΔE 20.2 | `150.8 100% 23.3%` <br>ΔE 69.5 |
| `--sidebar-background` | hsl | `0 0% 98%` | `216 40% 97%` <br>ΔE 2.4 | `36 8% 96%` <br>ΔE 1.8 | `45 28.6% 97.3%` <br>ΔE 1.6 |
| `--sidebar-foreground` | hsl | `240 5.3% 26.1%` | `218 30% 26%` <br>ΔE 12.8 | `30 8% 24%` <br>ΔE 8.1 | `144 27.8% 14.1%` <br>ΔE 19.0 |
| `--text-disabled` | color | `#b2b5b7` | `#aeb9ca` <br>ΔE 8.6 | `#b3aea7` <br>ΔE 6.1 | `#65766c` <br>ΔE 27.1 |
| `--text-primary` | rgb | `22 22 24` | `22 32 51` <br>ΔE 13.5 | `28 27 25` <br>ΔE 3.9 | `26 46 34` <br>ΔE 16.7 |
| `--text-secondary` | rgb | `117 120 122` | `104 118 140` <br>ΔE 12.3 | `110 106 100` <br>ΔE 7.6 | `92 110 99` <br>ΔE 11.4 |
| `--trae-green` | color | `#11C566` | `#2563eb` <br>ΔE 145.9 | `#c86a08` <br>ΔE 98.3 | `#00773d` <br>ΔE 34.9 |
| `--trae-green-bright` | color | `#32F08C` | `#60a5fa` <br>ΔE 111.5 | `#f59e0b` <br>ΔE 99.6 | `#268b59` <br>ΔE 45.6 |
| `--trae-green-glow` | color | `rgba(17, 197, 102, .5)` | `rgba(37, 99, 235, 0.5)` <br>ΔE 70.3 | `rgba(200, 106, 8, 0.5)` <br>ΔE 52.0 | `rgba(0, 119, 61, 0.18)` <br>ΔE 30.5 |
| `--trae-green-soft` | color | `rgba(17, 197, 102, .12)` | `rgba(37, 99, 235, 0.12)` <br>ΔE 17.7 | `rgba(200, 106, 8, 0.12)` <br>ΔE 12.9 | `rgba(0, 119, 61, 0.12)` <br>ΔE 5.4 |

### A.2 深色段

| token | 取值格式 | Default | Ocean | Graphite | TGC |
| --- | --- | --- | --- | --- | --- |
| `--accent` | hsl | `216 34% 17%` | `217 36% 18%` <br>ΔE 2.0 | `40 5% 20%` <br>ΔE 16.4 | `149 32% 19%` <br>ΔE 26.8 |
| `--accent-primary` | rgb | `17 197 102` | `96 165 250` <br>ΔE 107.3 | `245 158 11` <br>ΔE 93.7 | `60 219 138` <br>ΔE 11.6 |
| `--accent-primary-text` | rgb | `50 240 140` | `147 197 253` <br>ΔE 94.4 | `252 211 77` <br>ΔE 75.4 | `107 230 168` <br>ΔE 24.4 |
| `--background-inverse-standard` | color | `rgba(230, 227, 246, 0.15)` | `rgba(255, 255, 255, 0.06)` <br>ΔE 12.9 | `rgba(255, 255, 255, 0.06)` <br>ΔE 10.5 | `rgba(230, 240, 234, 0.08)` <br>ΔE 13.9 |
| `--background-inverse-strong` | color | `rgba(255, 255, 255, 0.15)` | `rgba(255, 255, 255, 0.12)` <br>ΔE 8.5 | `rgba(255, 255, 255, 0.12)` <br>ΔE 5.1 | `rgba(230, 240, 234, 0.14)` <br>ΔE 11.0 |
| `--bg-base` | color | `#161618` | `#080d16` <br>ΔE 5.5 | `#131311` <br>ΔE 3.1 | `#0c1f15` <br>ΔE 13.0 |
| `--bg-canvas` | rgb | `0 0 0` | `8 13 22` <br>ΔE 6.6 | `19 19 17` <br>ΔE 5.9 | `12 31 21` <br>ΔE 15.3 |
| `--bg-card` | color | `rgba(255, 255, 255, 0.05)` | `rgba(255, 255, 255, 0.06)` <br>ΔE 6.1 | `rgba(255, 255, 255, 0.06)` <br>ΔE 2.7 | `#1a3526` <br>ΔE 18.1 |
| `--bg-component` | color | `#202025` | `#111a28` <br>ΔE 8.2 | `#1c1c19` <br>ΔE 6.2 | `#12291c` <br>ΔE 17.0 |
| `--bg-list` | rgb | `56 56 58` | `27 38 55` <br>ΔE 14.2 | `43 43 39` <br>ΔE 7.4 | `18 41 28` <br>ΔE 17.7 |
| `--border-accent` | color | `#fff` | `#fff` <br>ΔE 0.0 | `#fff` <br>ΔE 0.0 | `#e6f0ea` <br>ΔE 7.7 |
| `--border-button` | color | `rgba(255, 255, 255, 0.1)` | `rgba(255, 255, 255, 0.1)` <br>ΔE 6.3 | `rgba(255, 255, 255, 0.1)` <br>ΔE 2.8 | `rgba(230, 240, 234, 0.12)` <br>ΔE 11.7 |
| `--border-default` | color | `rgba(255, 255, 255, 0.2)` | `rgba(255, 255, 255, 0.2)` <br>ΔE 5.2 | `rgba(255, 255, 255, 0.2)` <br>ΔE 2.4 | `#2a4a36` <br>ΔE 19.7 |
| `--colors-text-neutral-strong` | color | `rgba(255, 255, 255, 1)` | `rgba(255, 255, 255, 1)` <br>ΔE 0.0 | `rgba(255, 255, 255, 1)` <br>ΔE 0.0 | `rgba(230, 240, 234, 1)` <br>ΔE 7.7 |
| `--destructive` | hsl | `0 63% 31%` | `0 62% 45%` <br>ΔE 21.3 | `0 62% 42%` <br>ΔE 16.8 | `9.5 45.9% 59.4%` <br>ΔE 32.6 |
| `--muted` | hsl | `223 47% 11%` | `217 36% 14%` <br>ΔE 5.8 | `40 5% 16%` <br>ΔE 18.7 | `146.7 34.2% 15.5%` <br>ΔE 29.7 |
| `--popover` | hsl | `224 71% 4%` | `219 44% 8%` <br>ΔE 5.0 | `40 5% 11%` <br>ΔE 10.8 | `146.1 39% 11.6%` <br>ΔE 21.5 |
| `--primary` | hsl | `210 40% 98%` | `214 40% 96%` <br>ΔE 2.5 | `40 8% 96%` <br>ΔE 2.4 | `149.4 68.8% 54.7%` <br>ΔE 68.5 |
| `--sidebar-background` | hsl | `240 5.9% 10%` | `219 40% 9%` <br>ΔE 7.3 | `40 5% 12%` <br>ΔE 5.1 | `148.4 44.2% 8.4%` <br>ΔE 13.4 |
| `--sidebar-foreground` | hsl | `240 4.8% 95.9%` | `215 30% 88%` <br>ΔE 9.6 | `40 6% 88%` <br>ΔE 6.9 | `144 25% 92.2%` <br>ΔE 5.5 |
| `--text-disabled` | color | `#75787a` | `#5a6678` <br>ΔE 12.5 | `#6b675f` <br>ΔE 9.3 | `#7a9184` <br>ΔE 14.0 |
| `--text-primary` | rgb | `246 246 247` | `233 240 249` <br>ΔE 5.3 | `244 243 240` <br>ΔE 2.3 | `230 240 234` <br>ΔE 5.9 |
| `--text-secondary` | rgb | `178 181 183` | `150 165 187` <br>ΔE 13.3 | `168 164 157` <br>ΔE 8.2 | `167 188 175` <br>ΔE 10.6 |
| `--trae-green` | color | `#11C566` | `#3b82f6` <br>ΔE 129.0 | `#f59e0b` <br>ΔE 93.7 | `#3cdb8a` <br>ΔE 11.6 |
| `--trae-green-bright` | color | `#32F08C` | `#93c5fd` <br>ΔE 94.4 | `#fbbf24` <br>ΔE 86.9 | `#6be6a8` <br>ΔE 24.4 |
| `--trae-green-glow` | color | `rgba(17, 197, 102, .5)` | `rgba(59, 130, 246, 0.5)` <br>ΔE 74.9 | `rgba(245, 158, 11, 0.5)` <br>ΔE 55.6 | `rgba(60, 219, 138, 0.22)` <br>ΔE 20.8 |
| `--trae-green-soft` | color | `rgba(17, 197, 102, .12)` | `rgba(59, 130, 246, 0.14)` <br>ΔE 26.1 | `rgba(245, 158, 11, 0.12)` <br>ΔE 17.3 | `rgba(60, 219, 138, 0.16)` <br>ΔE 12.5 |

---

## 附录 B：皮肤未覆盖但在用的 77 个颜色 token

按引用数降序；“引用”含类名引用与直接 `var()` 引用。带变体前缀的工具类（如 `hover:bg-x`）没有列在示例列。

| token | 引用 | 文件数 | 工具类示例 |
| --- | --- | --- | --- |
| `--muted-foreground` | 467 | 170 | `bg-muted-foreground` `text-muted-foreground` `bg-muted-foreground/10` |
| `--state-error` | 363 | 130 | `bg-state-error` `bg-state-error-5` `bg-state-error/5` |
| `--background` | 285 | 95 | `bg-background` `ring-background` `border-background` |
| `--sidebar-accent-foreground` | 177 | 17 | — |
| `--primary-foreground` | 117 | 93 | `text-primary-foreground` |
| `--state-warning` | 117 | 43 | `bg-state-warning` `bg-state-warning/5` `text-state-warning` |
| `--bg-input` | 115 | 64 | `bg-bg-input` |
| `--state-success` | 109 | 41 | `bg-state-success` `bg-state-success-5` `bg-state-success/5` |
| `--destructive-foreground` | 97 | 75 | `text-destructive-foreground` |
| `--sidebar-border` | 80 | 61 | `bg-sidebar-border` `border-sidebar-border` |
| `--trae-card-bg-hover` | 80 | 63 | `bg-trae-card-hover` |
| `--trae-line-strong` | 74 | 60 | — |
| `--input` | 41 | 20 | `bg-input` `border-input` |
| `--text-primary-inverse` | 19 | 14 | `text-text-primary-inverse` |
| `--text-title` | 19 | 14 | `text-text-title` |
| `--text-secondary-inverse` | 16 | 13 | — |
| `--text-sub-title` | 15 | 12 | — |
| `--trae-grey-2` | 15 | 7 | `text-trae-grey-2` |
| `--accent-foreground` | 13 | 8 | `text-accent-foreground` `text-accent-foreground/50` |
| `--trae-grey` | 13 | 8 | `text-trae-grey` |
| `--bg-title` | 11 | 8 | `bg-bg-title` |
| `--text-sub-title-invert` | 11 | 10 | `text-text-sub-title-invert` |
| `--sidebar-ring` | 7 | 2 | `ring-sidebar-ring` |
| `--trae-ink` | 7 | 7 | `text-trae-ink` |
| `--trae-line` | 7 | 6 | `bg-trae-line` `border-trae-line` |
| `--trae-error` | 6 | 5 | `text-trae-error` |
| `--popover-foreground` | 5 | 4 | `text-popover-foreground` |
| `--background-card` | 4 | 3 | `bg-background-card` `divide-background-card` |
| `--chart-axis-text` | 4 | 2 | — |
| `--text-title-invert` | 4 | 4 | `bg-text-title-invert` `text-text-title-invert` |
| `--trae-on-accent` | 4 | 4 | `text-trae-on-accent` |
| `--background-highlight` | 3 | 3 | `bg-background-highlight` |
| `--bg-accent` | 3 | 3 | `bg-bg-accent` |
| `--colors-outline-neutral-standard` | 3 | 2 | `bg-colors-outline-neutral-standard` `border-colors-outline-neutral-standard` |
| `--input-border` | 3 | 3 | `border-input-border` |
| `--ring` | 3 | 2 | — |
| `--trae-card-bg` | 3 | 3 | `bg-trae-card` |
| `--background-header-bar` | 2 | 2 | `bg-background-header-bar` |
| `--background-inverse-standard-foreground` | 2 | 2 | `text-card-foreground` |
| `--background-inverse-strong-foreground` | 2 | 2 | `text-secondary-foreground` |
| `--chart-gpu` | 2 | 2 | — |
| `--chart-tooltip-bg` | 2 | 2 | — |
| `--chart-tooltip-border` | 2 | 2 | — |
| `--chart-tooltip-text` | 2 | 2 | — |
| `--colors-outline-neutral-strong` | 2 | 1 | `border-colors-outline-neutral-strong` |
| `--metallic` | 2 | 1 | `bg-metallic-gradient` |
| `--sidebar-accent` | 2 | 2 | — |
| `--text-badge` | 2 | 2 | `bg-text-badge` `text-text-badge` |
| `--background-core-weak` | 1 | 1 | — |
| `--bg-member` | 1 | 1 | `bg-bg-member` |
| `--border` | 1 | 1 | — |
| `--card` | 1 | 1 | — |
| `--card-foreground` | 1 | 1 | — |
| `--chart-1` | 1 | 1 | — |
| `--chart-2` | 1 | 1 | — |
| `--chart-3` | 1 | 1 | — |
| `--chart-4` | 1 | 1 | — |
| `--chart-5` | 1 | 1 | — |
| `--chart-6` | 1 | 1 | — |
| `--chart-accent-text` | 1 | 1 | — |
| `--chart-cpu` | 1 | 1 | — |
| `--chart-grid` | 1 | 1 | — |
| `--chart-ram` | 1 | 1 | — |
| `--chart-track` | 1 | 1 | — |
| `--chart-vram` | 1 | 1 | — |
| `--colors-background-neutral-standard` | 1 | 1 | `bg-colors-background-neutral-standard` |
| `--colors-text-neutral-standard` | 1 | 1 | `text-colors-text-neutral-standard` |
| `--foreground` | 1 | 1 | — |
| `--secondary` | 1 | 1 | — |
| `--secondary-foreground` | 1 | 1 | — |
| `--sidebar-primary` | 1 | 1 | — |
| `--sidebar-primary-foreground` | 1 | 1 | — |
| `--team-member` | 1 | 1 | — |
| `--trae-green-dim` | 1 | 1 | — |
| `--trae-green-tint` | 1 | 1 | — |
| `--trae-ink-2` | 1 | 1 | — |
| `--trae-surface` | 1 | 1 | — |

---

## 附录 C：皮肤未覆盖且已无引用的 36 个颜色 token

`--background-badge`、`--background-core-standard`、`--background-core-standard-foreground`、`--background-core-weak-foreground`、`--background-inverse-weak`、`--background-inverse-weak-foreground`、`--background-note`、`--bg-department`、`--bg-group`、`--button-blue-text`、`--colors-background-inverse-standard`、`--colors-background-inverse-strong`、`--colors-background-inverse-weak`、`--colors-background-neutral-card`、`--colors-background-neutral-component`、`--colors-background-neutral-input`、`--colors-background-neutral-list`、`--colors-background-neutral-strong`、`--colors-background-neutral-weak`、`--colors-outline-neutral-button`、`--colors-outline-sentiment-accent`、`--colors-outline-sentiment-primary`、`--colors-text-core-standard`、`--colors-text-functional-danger`、`--colors-text-inverse-strong`、`--colors-text-inverse-weak`、`--colors-text-neutral-disabled`、`--colors-text-neutral-weak`、`--colors-text-persist-light`、`--colors-text-subtitle`、`--colors-text-title`、`--team-department`、`--team-group`、`--text-input-tip`、`--trae-green-border`、`--trae-nav-bg`
