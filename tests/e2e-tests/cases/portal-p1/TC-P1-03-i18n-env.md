# TC-P1-03 多语言与部署配置

- 截图目录：`results/portal-p1/`（受限）
- 前置：门户能力开启；语言可在 zh/en 间切换
- 隔离：只读用例
- R6：无运行环境，UI 步骤受限；环境变量用例为静态核对

## TC-P1-03-01 侧栏中英切换

| 项 | 内容 |
|---|---|
| 目的 | 验证一级「门户」与 13 项二级导航随语言切换，无 key 裸露 |
| 优先级 | P1 |
| 手册 | 3 |

| # | 操作（UI） | 预期结果 | 截图 |
|---|---|---|---|
| 1 | 中文界面进入门户 | 一级「门户」，侧栏全中文 | 03-01-1.png |
| 2 | 切换 English | 一级「Portal」，侧栏全英文（工作台/组织架构/…/邮件通知/个人资料） | 03-01-2.png |
| 3 | 刷新页面 | 语言保持，无 `portal.nav.*` 字样 | 03-01-3.png |
| 4 | 切换到其他语言 | 回退英文，不出现空白菜单 | 03-01-4.png |

## TC-P1-03-02 部署环境变量与门控（静态）

| 项 | 内容 |
|---|---|
| 目的 | 验证部署清单/文档与 BFF 识别变量一致 |
| 优先级 | P0 |
| 手册 | 4 |

| # | 操作（核对） | 预期结果 | 证据 |
|---|---|---|---|
| 1 | `git grep -n "HIEDU_\\|INTELLECT_AUTH_ENABLED" deploy/k8s` | 无输出 | 命令输出 |
| 2 | `deploy/k8s/agentui.yaml` | 含 `INTELLECT_UID_ENABLED`、`UID_AUTH_MODE`、`UID_BASE_URL`、`UID_ASSERT_ORG_CODE`、`UID_BFF_ASSERT_*`，Secret 名 `agentui-uid-assertion` | 文件片段 |
| 3 | `deploy/k8s/README.md` | 开启/关闭步骤、变量表全部为 uid 口径 | 文件片段 |
| 4 | 门控回归 | `INTELLECT_UID_ENABLED=false` → features false、菜单隐藏、`/api/bff/uid/*` 503；true → 反相 | 代码路径 + BFF 单测 |
