# 交付报告：tgc 品牌门户（sanzhi 风格 A+B + D5 锁定卡 + 品牌包迁出）

> 九步交付⑨｜2026-12-10｜分支 `feat/tgc-aihub-ui-san`（基线 62a1594=v0.5.5）
> 模块范围：aihub.html 独立入口门户 + 主 SPA /aihub 页 + 登录页品牌元素 + 构建期品牌机制

## 1. 结论摘要

**交付通过**。三批变更全部实施并验证：

| 变更 | 提交 | 验收证据 |
|---|---|---|
| A+B sanzhi 家族风格（令牌/壳层/卡片/宋体/品牌作用域隔离） | `6ebefec` | 双品牌构建形态 + jest 998 绿（详见 §2） |
| D5 锁定卡（盘点面全量入口，feature-off 可见不可入） | `102f99f` | launcher 组件级 5/5（锁定卡 DOM/点击不导航/加载期防闪烁/缺省 fail-closed） |
| 品牌包迁出（校徽/校名/校训出 agentui，D-A~D-D 落地） | 本次提交 | TC-BP-01~04 + TC-UI-01/02 截图（见 §2） |

缺陷：**0 个代码缺陷**。两起执行期疑点均判定为非缺陷（见 §4 受限注记）。

## 2. 用例执行结果

| 组 | 用例 | 结果 | 说明 |
|---|---|---|---|
| TC-BP 构建注入 | 01 缺省形态 | ✅ | 双入口 title=INTELLECT、brand/tgc 引用 0、无校徽资产 |
| TC-BP 构建注入 | 02 tgc 形态（模拟 CI 注入） | ✅ | title=AI中台、favicon 引用、校徽进产物、校训 5 chunk/校名 2 chunk、宋体切片 196 |
| TC-BP 防呆 | 03 第四道防呆 | ✅ | 代码断言 + brand.env 解析模拟（正例 5 项/负例缺 APP_NAME→error） |
| TC-BP 防呆 | 04 verify 脚本参数化 | ✅（部分受限） | bash -n 过、expect_title 三参落地；真镜像判定受 R6-2 |
| TC-UI 登录页 | 01 缺省品牌 | ✅ | 实测截图：Intellect/INTELLECT AGENT HARNESS/暗色（`TC-UI-01-login-default.png`） |
| TC-UI 登录页 | 02 品牌化实例 | ✅ | 实测截图：校徽/AI中台/三峡职大AI中台（`TC-UI-02-login-tgc.png`）；title 期望修订见用例注记 |
| TC-UI 卡片三态 | 03 组件级 | ✅ 5/5 | `launcher.test.tsx`：锁定卡 DOM/不导航/恢复可用/防闪烁/缺省原样 |
| TC-UI 门户壳层 | 04 顶栏/页签 | ⚠️ R6-1 受限 | 无登录态；代偿=jest nav 用例 + theme chunk 钩子 + 未登录深链正确重定向 |
| TC-RT 回归 | type-check/jest/lint | ✅ | 4 段全绿、998/998、0 error（2 个既有 no-console warning 非本次行） |

## 3. 交付物清单

| 侧 | 产物 |
|---|---|
| agentui（本次提交） | `src/aihub/theme.css`（新）、`aihub-topbar.tsx`（新）、`aihub-root-layout.tsx`（新）、`main/portal-app/router`、`hub-layout variant`、`nav.ts`（enName+lockState）、`center/launcher`、`locales`、`brand.ts` 中性化+accessors、`brand.test`、`vite.config` 兜底、`verify-image-brand.sh` 参数化、`Jenkinsfile` 第四道防呆+注入、`deploy/subpath/Dockerfile` ARG 透传、`public/brand/README.md`+`.gitignore`、`docs/tgc-brand-portal-manual.md`、测试资产（outline/cases/fixtures/results/launcher.test） |
| tgc-aihub-web | `brand/tgc/{assets,brand.env,README}`（e72ad77）、docs v0.4/v0.2 回填（3a645fb、361962a）+ 本次 sync |
| 构建 | dist 双形态验证通过（详见 TC-BP） |

## 4. 受限注记（R6 专节）

| # | 注记 | 影响/代偿 |
|---|---|---|
| R6-1 | 门户内页截图级 E2E 需登录态，本环境无 SSO 凭据 | 门户壳层/中心页以组件级渲染（RTL 5 用例）+ feature-registry jest + theme chunk 钩子 + 生产形态重定向行为代偿；**待登录态后补录截图**（生产 E2E 项） |
| R6-2 | verify-image-brand.sh 真镜像判定需 docker 守护进程 | 判据（title+brand/tgc 引用）已由 TC-BP-01/02 产物检查同源覆盖；Jenkins 发布门槛在线上照常执行 |
| R6-3 | F-1 假警报：新 dev 实例首白屏 | 根因=vite 依赖预优化首载竞态（日志 `optimized dependencies changed. reloading`），重载即恢复；stash 二分证实与改动集无关 |
| R6-4 | F-2 疑点：dev 下浏览器顶层导航 `/aihub*` 偶发落到主 SPA 入口（IAB 环境；curl 与页面内 fetch 均正确返回 aihub 入口） | 疑似浏览器导航请求与环境网络栈的分支差异；**生产形态不受影响**（nginx 直接映射 aihub.html，9397 静态服务实测 aihub 入口启动+登录重定向正确）。登记为 dev 工具疑点，不阻塞交付 |
| R6-5 | 独立入口缺 /knowledge、/user-setting 路由 | 既有 IA 缺口（非本模块引入），手册按「已知限制」如实呈现；随后续批次补挂 |

## 5. 遗留建议（不阻塞）

1. 登录门禁卡 san 化（P3 项）与 /knowledge、/user-setting 路由补挂（D5/IA 批次）。
2. dev 入口选择疑点（R6-4）可在 vite 中间件层加请求头无关的保险（低优先）。
3. §2.3 开源去标识化清单（deploy 文档/wustbd 链接/域名示例）→ 开源里程碑专项（D-D 已决策）。
4. 视觉人工冒烟：生产部署后补录门户五中心 + 锁定卡 + 顶栏截图（待发版窗口）。

## 6. 九步闭环声明

①调研（outline research）✅ ②手册（docs/tgc-brand-portal-manual.md）✅ ③双向检视（差异 4 条，手册修订）✅ ④大纲/用例/夹具 ✅ ⑤执行（§2）✅ — Spec 批准门：0 必修缺陷，免修复轮直接回归 — ⑥修复（无）— ⑦构建/部署形态验证（双构建+静态服务生产形态）✅ ⑧回归至全通（998/998）✅ ⑨终检+报告+归档+记忆（本文件+memory 更新）✅。

## 7. 评审整改补充（2026-12-10，报告发布后追加）

质量/安全评审提出 P1×1（Jenkinsfile BRAND_PACK_DIR 白名单+穿越拒绝）、P2×1（brand.env 值单引号
fail-fast）、P3×3（mask 前缀/依赖注释/ENV 元数据留痕记录）。除 ENV 留痕记为已知风险（brand-pack
设计文档 §7）外全部整改并提交；负例模拟证据 `results/tgc-brand-portal/TC-BP-03-hardening-sim.txt`
（白名单放行 `brand-pack`/拦截引号逃逸与 `..` 穿越/单引号值 fail-fast，全符合预期）。

## 8. 边界与镜像仓纪律修正（2026-12-10 推送阶段追加）

- **边界精确化（用户澄清）**：gitee.com/wustbd 全系**闭源**（正常提交无影响）；
  **github.com/onteweb-cn/agentui 为开源环境**，同步前须按 D-C 以干净起点新建——
  本分支历史含校方资产（public/brand/tgc 于 f307faf 才移除、2eaae00 起的 brand 字符串），
  **禁止直接推分支到 github**。本分支仅推送了 gitee。
- **镜像仓 src 同步撤回**：tgc-aihub-web 自 12-08 起为归档仓（src 冻结，README 横幅），
  且远端含镜像侧源码修复（d896888 http.ts/任务中心收口）。今天先前的 4 个 src 快照提交
  已从镜像仓本地历史撤出（备份 `backup/pre-reshape-20261210`），改按归档纪律只推
  `brand/` + `docs/`（推送 d873be7..99253eb）；本方案源码真源 = agentui
  `feat/tgc-aihub-ui-san`。镜像仓 `docs/tgc-sanzhi-theme-handoff.md`（12-08 设计包交接，
  #00773D/data-skin/禁 blur 红线）与本项目风格来源（已上线系统 #0E6B4F 系）为两条规范线，
  仲裁待用户（见 §5 遗留建议第 2 条修订）。

## 9. 任务中心移植（d896888）及其评审整改（2026-12-10 追加）

- **移植**：`930006a` 把镜像仓 d896888（v0.2.5 已验证修复）带回产线——http.ts 共用请求层
  （65s 预算修 35s 假超时 P2-F4/ABORTED 区分/BAD_ENVELOPE/Bearer 统一）、搜索防抖+取消+序号
  （P1-F1）、操作后局部更新不重置分页（P2-F2）、停止二次确认（P2-F3）、members-api 死三元
  修复；保留产线增量（bffPath/parseRowCapabilities/rowCaps/sources）。产线缺陷行号实证与
  移植纪律见提交说明。
- **移植后评审（P3×3）整改**：`161019d`——①网络层 TypeError 归一 NETWORK 文案；②操作后
  详情刷新失败保留旧行能力快照（宁误灰勿误点）；③members-api 全部业务函数补 signal 透传。
  整改过程单测逼出 http.ts 一处契约瑕疵（BAD_ENVELOPE 分支误传真封 code='OK'）一并修正。
- **新增测试资产**：`src/ee/features/tgc-aihub/__tests__/http.test.ts`（NETWORK/ABORTED/
  TIMEOUT/BAD_ENVELOPE/成功路径 5 用例，abort 语义桩模拟真实 fetch）；task-center 用例 +
  2。回归：type-check ✓、jest 95 套件/1005 用例全绿、eslint 0 error。

## 10. 任务中心移植的评审整改（2026-12-10 追加，agentui main `07d75b7`）

任务中心移植（随方向 B 合并进 main）评审结论「无安全问题 + P3×2」，已整改：
- **P3-1**：confirm 词条命名空间对齐——`models.tasks.confirm.cancel`（tasks/locales 宿主），
  消除孤儿键与调用风格割裂；
- **P3-2**：openDetail 补 seq 守卫（快速连点不同任务只渲染最新详情，操作后回填取本次
  返回值）——评审原建议「登记后续批次」，实施时顺手闭合（复用 load 的 seq 模式）。
- 登记保留：main 线 tgcAihub 词条宿主缺失的既有遗留已因 tasks/locales 恢复而实际改善
  （models.tasks.* 全键可解析）。
回归：type-check✓ jest 146 套件/1306 用例全绿✓ eslint 0 error✓。
