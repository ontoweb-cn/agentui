# S3a 立项评估:网关 chat-completions 接入 registry(双轨收敛)

- 日期:2026-12-19 | 状态:**立项评估,未实施**(拍板后进 intellect-team 网关仓排期)
- 关联:`docs/aistack-model-consumption-analysis.md` §5.1/§6.3(双轨事实)、`tests/e2e-tests/outline/v083-gateway-sync-research.md`(本轮实证)

## 1. 问题

网关双轨:页面上配的 provider/model(动态层,Postgres registry)对 `/v1/runs`、session、后台 runner 生效(hybrid 模式,DB 命中整组覆盖静态层,30s 缓存);但 `/v1/chat/completions` **只看静态层**(config.yaml `model` 段,`req.model` 直接覆盖 `cfg.model`,不查 DB)。后果:模型页面/GatewayProviderPanel 停用某 provider 后,直连 OpenAI 兼容客户端仍能调它;计量/治理口径不一致。

## 2. 代码事实(2026-12-19 grep 实证,intellect-team@本地)

- `provider_override.rs`:`ProviderRegistryMode::resolve`(legacy | hybrid | db,`config.rs:99-101`);`resolve_from_config`/`resolve_from_state` 是现成入口。
- 调用点四类:`background_runner.rs:185`、`agent_api.rs:765/1467`(session/runs)、`runner/run.rs:72/2459`——**chat-completions handler(platform/api_server/mod.rs)不在其中**,这是缺口本体。
- chat-completions 现状:static ProviderSet 直接组装,registry 不可见。

## 3. 改动方案(草案)

在 `/v1/chat/completions` handler 进入上游组装前,按 `provider_registry_mode` 分支:
- `legacy`:现行为不变(零影响);
- `hybrid`/`db`:调用现成 `resolve_from_config(&cfg, pool)`,DB 命中则整组覆盖静态 ProviderSet(与 agent_api 同构);未命中回落静态层。

估计改动 ~30-60 行 + 错误路径(db 不可用时的回落策略)。**不新增配置项**,复用现成 mode 与缓存(override_cache)。

## 4. 风险与回归面

| 风险 | 说明 | 缓解 |
|---|---|---|
| 主推理路径变更 | 直连 chat 流量全量过新分支 | legacy 模式零改动;hybrid 仅 DB 命中时覆盖,未命中回落 |
| db 不可用时行为 | resolve 失败要 fail-open(回落静态)还是 fail-closed | 建议与 agent_api 现行为对齐(读 provider_override.rs 现有错误策略),不新造语义 |
| 兼容性 | 客户端传 `req.model` 的覆盖语义与 registry 模型名可能不一致 | 覆盖顺序保持"req.model 优先",registry 只提供 provider/key 组;名称不匹配时按现网 miss 语义 404/503 |
| 计量预期变化 | 直连流量开始走 registry key(credential_pool 轮换) | 是 S3a 的目的本身;发布说明需提示 |

## 5. 工作量与排期建议

- 开发+单测(Rust):1-2 天;网关仓回归(chat/runs/session/后台全链):1 天;灰度:先 ai-prod `provider_registry_mode=hybrid` 已是现网值?→ 实施前核对生产 config 实际 mode(未核对,列入实施前检查项)。
- 依赖:无(纯网关仓内);与 D1 计量审计无耦合,可并行。
- 回退:mode 拨回 `legacy`(env/config)即回现行为,无需回滚镜像。

## 6. 拍板项

1. 是否立项(收益=治理口径统一;成本=网关仓一个专项+一轮回归);
2. db 不可用时 fail-open/closed 的选择(建议对齐 agent_api 现行为);
3. 实施前必核:生产 gateway config 的 `provider_registry_mode` 现值与 PVC config.yaml 实况(§6.5 播种机制)。
