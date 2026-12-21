# TC — model-page-error-copy（2026-12-21）

> 组头约定见 outline。截图目录 `results/model-page-error-copy/`；夹具：无文件夹具（纯拦截器/UI 用例）。

---

## TC-01 已知五码映射正确（P0，单元）

| 项 | 内容 |
|---|---|
| 目的 | rag-go v2 五码在两个拦截器通用分支渲染友好标题，description 带原码 |
| 前置 | 无（纯函数/组件级 mock） |
| 数据 | 构造响应 `{code, message}` 五组 |
| 步骤 | 1. mock notification；2. 分别注入 40001/40101/40301/40401/50001 信封；3. 断言 message=对应 ragCode* 文案、description 含原始 message 与 code |
| 预期 | 五码全命中；en 环境下文案为英文 |

## TC-02 未知码旧形态零变化（P0，单元）

| 项 | 内容 |
|---|---|
| 目的 | 未登记码（如 102、-1、409）维持「提示 : <code>」 |
| 步骤 | 注入 `{code:102,message:"not allowed"}` 断言旧形态 |
| 预期 | title=`提示 : 102`（en: `hint : 102`） |

## TC-03 语言包一致性（P0，单元+守卫）

| 项 | 内容 |
|---|---|
| 目的 | zh/zh-traditional/en 三包新增五键；en 无中文；缺键语言回退 en |
| 步骤 | 1. import 三包断言五键非空；2. `node scripts/check-locale-en.mjs` 退出 0 |
| 预期 | 全过 |

## TC-04 拦截器行为不误伤（P0，单元）

| 项 | 内容 |
|---|---|
| 目的 | code=0 / code=100 / code=401 / code=undefined 四分支行为与改前一致 |
| 步骤 | 注入四形态响应，断言 toast 行为（0 无 toast；100 message.error(原文)；401 走会话复验分支；undefined 无 toast） |
| 预期 | 与旧实现逐项一致 |

## TC-05 UI 非 owner 成员选模型 → 友好 toast（P1，浏览器）

| 项 | 内容 |
|---|---|
| 目的 | 真实 40401 走到友好文案（用户级验收） |
| 前置 | S-OV 本地栈；可登录的非 owner 账号（e2ecopy 前缀自建，R5） |
| 步骤 | 1. 登录 e2ecopy 成员；2. /setting/model 打开系统模型设置；3. LLM 栏任选模型；4. 截图 toast |
| 预期 | toast 第一行=「目标不存在，或当前账号无权操作」，详情含 not found（code 40401） |
| R6 | 若注册/登录通道不可用 → 降级注记，以 jest+发版后产线复核替代 |

## TC-06 UI owner（simon）选模型 → 修改成功（P1，浏览器）

| 项 | 内容 |
|---|---|
| 目的 | 问题 2 数据修复（owner 行）的 UI 级验收回归 |
| 前置 | simon 登录态（用户自助或既有会话） |
| 步骤 | /setting/model → 系统模型设置 → LLM 选模型 → 断言成功提示与回填 |
| 预期 | 「修改成功」 |

## TC-07 台账登记一致性（P0，人工检视）

| 项 | 内容 |
|---|---|
| 目的 | #20 条目入账：标题行 20 条六域、六、身份/租户域、结构判断同步 |
| 步骤 | 通读 pyexit ledger 修改段，对照本批 research §5 |
| 预期 | 三处口径一致（条目/标题计数/结构判断） |

---

> 回归修订 2026-12-21（执行后据实修订）：
> - TC-05 触发器修订：非 owner 成员账号不可自建（SSO 生产账号），实际以「simon 登录态下页面加载期
>   tenants 探活天然 40401」作为友好文案的 UI 级取证（DOM 快照留痕），判读口径不变。
> - TC-06 补记：gateway 源下 UI 选模型的写入复合值为网关形态
>   （`model@AIStack (model catalog sync)@AIStack (model catalog sync)`），与 kb 三表实例行
>   不同形——选择动作本身成功（owner 门通过）但绑定消费面存在阻抗（登记为遗留 F-MP-03）。
>   执行时曾短暂改写产线 0000 租户 embd 默认值，已按 R3 用原值精确恢复并复核
>   （qwen3-embedding-4b@kb-0000…@GPUStack）。
