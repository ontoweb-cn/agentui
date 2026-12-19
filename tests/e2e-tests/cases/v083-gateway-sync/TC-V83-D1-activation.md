# TC-V83-D1 线上激活(dry-run 观察→拨档)

- 组头:截图目录=results/v083-gateway-sync/(日志文本归档);前置=v0.8.3 已上线;隔离=只改 ConfigMap 两个键;R6=目录快照口径

| # | 目的 | 操作 | 预期 |
|---|---|---|---|
| D1-1 | dry-run 观察≥2 轮 | INTERVAL 调 5min+rollout restart 后,pod 日志 grep aistack-sync | ≥2 条 `cycle done dryRun=true ... errors=0`;dry-run plan 打印 models=[...] |
| D1-2 | 拨档前基线 | GET /v1/admin/providers/aistack/models 计数 | N=快照值(2026-12-19=15) |
| D1-3 | 拨档激活 | patch DRY_RUN=false+INTERVAL=30+rollout restart | 首轮日志 `cycle done dryRun=false ... errors=0`;upsert 数=0(差集为零) |
| D1-4 | 幂等零写验证 | D1-3 后 GET registry 计数 | 计数=D1-2 基线,无多余行 |
| D1-5 | 熔断健康 | 观察期 grep cycle error | 无连续失败(若有,按 R6 记录并排查) |

证据:日志片段归档 `results/v083-gateway-sync/D1-*.log`
