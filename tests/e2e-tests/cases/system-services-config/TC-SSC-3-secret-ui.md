# TC-SSC-3 密钥 UI 与即时生效（A6 + 手册 §4）

> 截图目录：`results/system-services-config/2026-12-09/tc3/`
> 前置：管理员会话；`https://ai.wust.edu.cn/aistack` 可达（实测 302）；基线 features.aistack=false
> 隔离：密钥值 `e2e-test-key-*`；用例末尾清除并确认 features 回落

| # | 目的 | 操作 | 预期结果 | 截图 |
|---|---|---|---|---|
| 3-1 | 密钥输入形态 | 展开凭据区 | 密码框（内容不可见）；旁有「已配置/未配置」徽章；无任何回显通道 | tc3-01-secret-input.png |
| 3-2 | 保存+探测通过 | 填入 `e2e-test-key-a6` → 保存 | 先出现探测中状态；探测通过后保存成功；「已配置」徽章亮起 | tc3-02-saved.png |
| 3-3 | features 即时翻转（A6 核心） | 保存成功后刷新页面 | `features.aistack=true`（前端 features 查询失效后重取）；**无需重启 BFF** | tc3-03-feature-flipped.png |
| 3-4 | 模型专区解锁联动 | 打开 /system → /models | 模型专区入口出现并可进入 | tc3-04-models-visible.png |
| 3-5 | 审计留痕 | 查看 BFF 日志 | `[system-services][audit]` 单行 JSON：action/update、serviceId/aistack、changedFields 含 secretRef；**不含密钥值** | tc3-05-audit.png |
| 3-6 | 清除密钥回落 | 凭据区「清除」→ 刷新 | 「未配置」徽章；features.aistack 回落 false；模型专区回灰态 | tc3-06-cleared.png |

> 回归修订记录：无
