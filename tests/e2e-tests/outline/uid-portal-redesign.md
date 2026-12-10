# 测试大纲：UID 门户工作台 TAB 化与菜单收敛

- 日期：2026-12-10
- 模块：`uid-portal-redesign`
- 手册：[docs/uid-portal-manual.md](../../../docs/uid-portal-manual.md)
- 调研：[outline/uid-portal-redesign-research.md](./uid-portal-redesign-research.md)
- 需求映射：设计文档 §1 R1-R4 → 本大纲 TC 组

## 组矩阵（五轴覆盖）

| 组 | 用例文件 | 覆盖 | 轴 | 截图目录 |
|---|---|---|---|---|
| TC-UP-1 菜单收敛与排序 | `cases/uid-portal-redesign/TC-UP-1-menu.md` | R2/R3：13 项菜单、我的工作台第 2 位、3 项移除 | 正常×权限 | `results/uid-portal-redesign/2026-12-10/tc1/` |
| TC-UP-2 工作台 TAB 化 | `cases/uid-portal-redesign/TC-UP-2-tabs.md` | R2：五 TAB 内容、?tab= 深链、卡片切 TAB | 正常×联动 | `…/tc2/` |
| TC-UP-3 我的项目内联 | `cases/uid-portal-redesign/TC-UP-3-projects.md` | R4：已加入/我管理徽章、详情跳转、空态 | 正常×边界 | `…/tc3/` |
| TC-UP-4 访问与边界 | `cases/uid-portal-redesign/TC-UP-4-access.md` | R1：未绑定友好态、401 会话失效、旧路径 302 | 错误×直达 | `…/tc4/` |
| TC-UP-5 组件级回归 | （jest，无浏览器用例） | TAB 状态机/菜单过滤单测 | 回归 | — |

## 前置依赖与隔离声明

- 前置：生产 `ai.wust.edu.cn/uid`（UID 四要素齐）+ 已登录正式用户会话（simon）；本地四要素缺失 → 本地门户 E2E 受限（R6 降级，组件 jest 承载）；
- 隔离（R3/R5）：**只读验证为主**——邀请的接受/拒绝属用户真实数据，写操作不执行（断言到按钮可见为止）；
- R6 预告：普通用户视角（仅基线权限）无第二测试账号 → 以 visibleNav 单测 + 权限矩阵推演承载；
- 原生弹窗：邀请接受若有 confirm，预配置 accept。

## 执行顺序

TC-UP-1（菜单）→ 2（TAB）→ 3（项目）→ 4（边界+旧路径）；TC-UP-5 随实现即时跑。
