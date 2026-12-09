# 皮肤切换效果 · 测试大纲

> 模块：`skin-effect` · 版本：v1.0 · 2026-12-09
> 上游：审计 [docs/skin-switch-effect-audit-2026-12-09.md](../../../docs/skin-switch-effect-audit-2026-12-09.md) · 调研 [skin-effect-research.md](./skin-effect-research.md)
> 手册：[皮肤切换用户手册 v2](../../../docs/skin-switcher-manual.md) · [tgc 皮肤手册 v1.1](../../../docs/tgc-skin-manual.md)
> 夹具：`tests/e2e-tests/fixtures/skin-effect/{lib,run}.mjs` · 结果：`tests/e2e-tests/results/skin-effect/<label>/`
> 隔离声明（R3/R5）：本模块不产生业务数据；用例只读写浏览器 `localStorage` 里的两个外观键与构建产物，不触碰共享/演示数据。桩后端只在本机进程内应答。
> 弹窗约定：本模块无文件上传、无原生对话框（R2 不适用）。
> 环境口径（R6）：**有真实浏览器**——Windows 侧 Chrome 158（`--headless=new`）经 DevTools 协议驱动，WSL 用零依赖 node 客户端连接；外观的设置一律走真实鼠标/键盘事件。受限之处见 §6。

---

## 1. 手册 ↔ 代码双向检视（步骤 3 产物）

手册已先改写为目标口径（v2）。下表是目标口径与**改动前代码**（`main` @ `1e94c83`）的逐条差异。

| # | 手册口径（v2） | 代码事实（基线） | 处置 |
|---|---|---|---|
| D-1 | 换肤可辨：页面底色、侧栏面色、卡片与输入框面色、次要文字与描边、强调色一起变化 | 皮肤只覆盖 27 个 token；`--bg-input`（卡片/输入框）、`--muted-foreground`（467 处引用）、描边等 77 个在用 token 不跟。侧栏与内容区同为 `--bg-base`。Ocean / Graphite 的中性色与 Default 的 ΔE 只有 3～5.5 | 本轮实现（S-1 / S-2）：token 扩到 63 个，新增 `--bg-nav`，Ocean / Graphite 重新取色 |
| D-2 | 顶栏当前栏目用该皮肤的主色高亮 | 选中态用 `bg-text-primary`（近黑 / 近白），四套皮肤下都是黑或白（`global-navbar.tsx:154`、`:207`） | 本轮实现（S-3） |
| D-3 | 入口色点在浅色和深色下都清晰可见 | `manifest.preview[0]` 存的是底色；TGC 浅色下色点与底色 ΔE 0 | 本轮实现（S-4） |
| D-4 | 切换皮肤或明暗时整页平滑过渡（约四分之一秒）；系统「减少动效」时即时 | 全站瞬时切换。上一轮（tgc-skin）手册曾按「立即生效」改写，记为 P1 差距 | 本轮实现（S-7），手册恢复目标口径 |
| D-5 | 页面第一帧就是已选的外观，不白闪 | 首帧白底，411 / 586ms 后才变色（首轮基线为 335～401ms，随加载耗时波动）；`index.html` 没有启动脚本，皮肤样式在懒加载 chunk 里 | 本轮实现（S-5） |
| D-6 | 其它已打开的标签页自动跟随 | 没有监听 `storage` 事件 | 本轮实现（S-6） |
| D-7 | 面板打开时焦点落在当前选中的明暗档位 | 焦点恒落在「浅色」按钮并带焦点环 | 本轮实现（S-9） |
| D-8 | 粘性表头、提示消息等底色跟随皮肤 | `--background` 浅色取值非法（`bg-background` 为透明）、深色固定；Toast 走 `next-themes`，本项目没有对应 Provider | 本轮实现（S-8） |
| D-9 | 浏览器禁止本地存储时外观回落到默认、不报错 | Provider 初始化直接读 `localStorage` | 本轮实现（S-9，模块级）；应用级现状见 §6 |
| D-10 | 状态色的语义与色相在所有皮肤下一致 | `--state-success / warning / error` 不被皮肤覆盖，一致；`--destructive` 各皮肤略有明暗差异（TGC 取设计包危险色） | 手册措辞校正为「语义与色相不变，明暗可按设计规范微调」 |
| D-11 | 缩略图取自皮肤的真实取值 | 规则 9 已保证四色一致；但缩略图不画侧栏，而侧栏是换肤后面积最大的变化 | 本轮给色板加可选 `nav`，缩略图导航条取 `--bg-nav` |

**反向检视（代码行为 → 手册条目）**，均已在手册 §3 / §4 / §6 有对应条目，基线实测通过：

- 悬停预览只改 DOM、不写存储、不发 `themechange`；移出即还原（TC-SE-03-01～05）。
- 方向键只移动焦点，回车才切换；Esc 关闭后焦点回到入口（TC-SE-06-01～03、TC-SE-01-06/07）。
- 预览默认皮肤时不带 `data-skin` 属性；非法皮肤 id 回落默认（单测覆盖）。
- 历史选择优先于实例默认值；刷新后保持（TC-SE-04-01）。

---

## 2. 用例矩阵

| 组 | 主题 | 轴 | 用例 | 文档 |
|---|---|---|---|---|
| 01 | 入口与面板 | 正常 / 边界 | TC-SE-01-01…07 | [TC-SE-01](../cases/skin-effect/TC-SE-01-entry.md) |
| 02 | 换肤可辨（像素与计算样式） | 正常 | TC-SE-02-11…23 | [TC-SE-02](../cases/skin-effect/TC-SE-02-visible.md) |
| 03 | 悬停预览 | 正常 / 边界 | TC-SE-03-01…05 | [TC-SE-03](../cases/skin-effect/TC-SE-03-preview.md) |
| 04 | 持久化、首屏、多标签页、存储异常 | 正常 / 边界 / 错误 | TC-SE-04-01…05 | [TC-SE-04](../cases/skin-effect/TC-SE-04-persistence.md) |
| 05 | 换肤过渡 | 正常 / 边界（减少动效） | TC-SE-05-01…02 | [TC-SE-05](../cases/skin-effect/TC-SE-05-transition.md) |
| 06 | 键盘与窄屏 | 正常 / 边界 | TC-SE-06-01…04 | [TC-SE-06](../cases/skin-effect/TC-SE-06-keyboard-mobile.md) |
| 07 | 静态门禁与产物反查 | 正常 / 错误 | TC-SE-07-01…09 | [TC-SE-07](../cases/skin-effect/TC-SE-07-static.md) |

覆盖说明：

- **直达入口**：首页 `/` 与设置页 `/user-setting/model` 的顶栏外观入口；窄屏（390 × 800）下的底部抽屉；第二个标签页。
- **正常**：四套皮肤 × 两种明暗的切换与量测；**边界**：预览默认皮肤、快速划过、减少动效、窄屏、首帧；**错误**：本地存储访问抛错。
- **跨模块联动**：品牌开关（`VITE_BRAND=tgc` 决定实例默认皮肤）× 启动脚本；宿主事件 `themechange`（单测覆盖，不在此重测）。
- **不在本轮范围**：聊天正文、代码高亮、PDF / 表格预览（只按明暗选配色，手册 §5 已声明）；管理后台内页（需要 admin 凭据）。

## 3. 设计目标（TC-SE-02 的判定阈值）

ΔE76：小于 2.3 看不出，2.3～10 微弱，10 以上明显，25 以上强烈。阈值是审计时取定的，不是行业标准。

| 皮肤 | 侧栏面色 | 页面底色 | 顶栏选中态底色 | 整页「明显变化」像素 |
|---|---|---|---|---|
| Ocean | ≥ 10 | 浅 ≥ 5 / 深 ≥ 8 | ≥ 10 | 浅 ≥ 10% / 深 ≥ 10% |
| Graphite | ≥ 10 | 浅 ≥ 5 / 深 ≥ 5 | ≥ 10 | 浅 ≥ 10% / 深 ≥ 10% |
| TGC | 浅 ≥ 4 / 深 ≥ 8 | 浅 ≥ 2.3 / 深 ≥ 8 | ≥ 10 | 浅不设 / 深 ≥ 30% |

「明显变化」像素的下限取 10%：浅色下页面底只做淡着色（ΔE 5～7，属于「微弱」），可辨性主要来自侧栏面（约占视口两成），所以用 10% 卡住「侧栏必须明显变色」；深色下 Ocean 的页面底本身就明显不同，TGC 深色整页都变（下限 30%）。TGC 浅色与 Default 同为「绿 + 近白底」，设计包的纸感底与白底天然接近（ΔE 2.6），只要求侧栏面色可辨；这是设计约束，不是缺陷。所有皮肤另需：卡片 / 输入框面色（浅色要求与页面底分出层次，深色要求跟随）、页面上的次要文字跟随（取样页面上实际存在的 `text-text-secondary`，ΔE ≥ 2.3），31 个受检 token 全部变化（`text-muted-foreground` 在取样的两个页面上没有可见元素，只在 token 层面判定）。

## 4. 基线执行结果（步骤 5，改动前）

构建：`VITE_BRAND=tgc npx vite build --mode production` @ `1e94c83`。合计 **PASS 21 / FAIL 17 / BLOCKED 0**。

| 用例组 | 结果 | 失败项 | 证据 |
|---|---|---|---|
| TC-SE-01 | PASS 5 / FAIL 2 | 02 浅色色点 ΔE 0；05 深色面板焦点落在「浅色」 | `results/skin-effect/baseline/results.md` |
| TC-SE-02 | PASS 0 / FAIL 6 | 六组全部未达标：侧栏 ΔE 2.6～13、首页明显变化 0.02%～0.64%、设置页 0%～0.75%（TGC 深色 98%）、每组 31 个受检 token 全部未跟随 | `baseline/TC-SE-02-data.json` |
| TC-SE-03 | PASS 5 / FAIL 0 | — | 同上 |
| TC-SE-04 | PASS 1 / FAIL 4 | 02/03 首帧白底、411 / 586ms 后才变色；04 标签页不同步；05 无启动脚本 | 同上 |
| TC-SE-05 | PASS 1 / FAIL 1 | 01 无过渡（`transition: all 0s`） | 同上 |
| TC-SE-06 | PASS 4 / FAIL 0 | — | 同上 |
| TC-SE-07 | PASS 5 / FAIL 4 | 06 无启动脚本；07 皮肤样式不在主样式包；08 无 `--bg-nav`；09 `--background` 浅色为 hsl 三元组 | `results/skin-effect/baseline-static/results.md` |

基线里通过的项是本来就该通过的行为（悬停预览、持久化、键盘操作、Esc 回焦），回归时必须保持通过。

## 5. 回归口令

```bash
# 门禁与单测
node scripts/check-skins.mjs && node scripts/check-color-tokens.mjs && node scripts/check-theme-tokens.mjs
npx tsc --noEmit
npx jest src/components/__tests__/theme-provider.test.tsx src/layouts/components/__tests__/skin-menu.test.tsx \
  src/components/skin-picker/__tests__/skin-grid.test.tsx src/skins/__tests__/tgc-skin.test.tsx

# 构建 + 界面回归（需先启动带远程调试端口的无头 Chrome）
NODE_OPTIONS=--max-old-space-size=4096 VITE_BRAND=tgc npx vite build --mode production --outDir .tmp/dist-tgc
node tests/e2e-tests/fixtures/skin-effect/run.mjs --dist .tmp/dist-tgc --label final --static
```

## 6. 受限注记（R6）

1. **后端是桩**：页面内容由本机桩接口返回（8 个知识库、8 个会话），比真实环境稀疏；真实页面卡片、表格更多，强调色占比可能略高。
2. **存储被禁时的应用级现状**：浏览器禁止本地存储时应用壳无法启动——语言初始化（`src/utils/authorization-util.ts:54`）与鉴权工具同样直接读存储，与外观无关。TC-SE-04-05 只验证外观链路（启动脚本不抛错并回落默认外观）；应用级问题列入遗留。
3. **管理后台内页未量测**（需要 admin 凭据）；后台侧栏的皮肤入口沿用同一组件，行为与顶栏入口一致，由单测覆盖。
4. **像素量测对环境敏感**：字体、系统明暗、窗口尺寸都会影响截图，阈值只在同一台机器、同一视口（1440 × 900，DPR 1）下可比。
