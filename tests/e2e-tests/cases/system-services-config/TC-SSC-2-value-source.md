# TC-SSC-2 来源徽章与 env 覆盖（A8）

> 截图目录：`results/system-services-config/2026-12-09/tc2/`
> 前置：管理员会话；aistack 卡展开
> 隔离：操作后恢复基线

| # | 目的 | 操作 | 预期结果 | 截图 |
|---|---|---|---|---|
| 2-1 | 默认值徽章 | 查看 AISTACK_API_KEY 参数 | 徽章=`默认值`（env 未设置），输入框可编辑 | tc2-01-default-badge.png |
| 2-2 | 保存后徽章切换 | 填入 `e2e-test-key-a8` 保存成功 | 徽章=`本页配置`，功能按 UI 值生效 | tc2-02-ui-badge.png |
| 2-3 | env 显式覆盖置灰 | `bff/.env` 临时加 `AISTACK_API_KEY=e2e-env-override` 并重启 BFF（诊断性环境操作），刷新页面 | 该参数输入框置灰 + 徽章=`部署环境`，提示「由部署环境覆盖」；页面值不生效 | tc2-03-env-badge.png |
| 2-4 | 恢复 | 移除临时 env，重启 BFF，清除页面密钥 | 徽章回到基线；记录恢复截图 | tc2-04-restored.png |

> 回归修订记录：无
