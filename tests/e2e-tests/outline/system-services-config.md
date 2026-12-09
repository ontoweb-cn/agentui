# 测试大纲：系统服务配置中心（P0+P1）

- 日期：2026-12-09
- 模块：`system-services-config`
- 手册：[docs/system-services-config-manual.md](../../../docs/system-services-config-manual.md)
- 调研：[outline/system-services-config-research.md](./system-services-config-research.md)
- 验收映射：设计文档 §15.4 矩阵 A1-A11 → 本大纲 TC 组

## 组矩阵（五轴覆盖）

| 组 | 用例文件 | 覆盖验收项 | 轴 | 截图目录 |
|---|---|---|---|---|
| TC-SSC-1 运行时状态与可见性 | `cases/system-services-config/TC-SSC-1-runtime-status.md` | A4 + P0 全部 | 正常×权限×联动 | `results/system-services-config/2026-12-09/tc1/` |
| TC-SSC-2 来源徽章与 env 覆盖 | `cases/system-services-config/TC-SSC-2-value-source.md` | A8 | 正常×边界 | `…/tc2/` |
| TC-SSC-3 密钥 UI 与即时生效 | `cases/system-services-config/TC-SSC-3-secret-ui.md` | A6 + 手册 §4 | 正常×联动 | `…/tc3/` |
| TC-SSC-4 探测门/输入校验/并发冲突 | `cases/system-services-config/TC-SSC-4-probe-gate-conflict.md` | A1/A2/A3/A5 | 错误×边界 | `…/tc4/` |
| TC-SSC-5 回归硬验收 | `cases/system-services-config/TC-SSC-5-regression.md` | A9/A11 | 正常×回归 | `…/tc5/` |

## 前置依赖与隔离声明

- 前置：本地 BFF(9390)+前端(9391) 运行中；已登录企业版会话（canWrite=true，LOCAL_ADMIN=1）；基线=features 六项 false、aistack env 无 Key；
- 隔离（R3/R5）：测试密钥值一律 `e2e-test-key-*`；用例末尾恢复基线（清除密钥/停用 force 产物）；共享数据（现网网关地址）只读；
- 原生弹窗：本模块无文件上传/无系统对话框，不适用 R2 夹具；
- R6 现状口径：A7（uid 断言失效）无 uid 凭据 → 受限降级注记；A10（kid 轮换）属 P4 范围外，不测；
- 破坏性用例（force 保存死地址）放 TC-SSC-4 收尾并立即恢复。

## 执行顺序

TC-SSC-1 → 2 → 3（主体路径）→ 4（错误路径+破坏性，收尾即恢复）→ 5（回归收口）。
