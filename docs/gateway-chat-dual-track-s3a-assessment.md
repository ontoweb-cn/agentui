# S3a 立项评估:网关 chat-completions 接入 registry(双轨收敛)v2

- 日期:2026-12-20(2026-12-19 初版细化;本轮全部落到 intellect-gateway 源码行)
- 状态:**已实施,待部署**(2026-12-20 用户拍板实施;intellect-team `feat/s3a-chat-registry-override` 1e1ac9a4 已推 github;默认关,部署后行为零变化,激活=拨 `agent.chat_registry_override: true`)

## 0. 实施记录(2026-12-20)

| 项 | 落地 |
|---|---|
| 开关 | `intellect-config` types.rs/parts.rs:`agent.chat_registry_override: Option<bool>`(yaml 解析/Default/finalize 全链);core `config.rs` 运行时字段+Default+from_intellect_config 映射(unwrap_or(false)) |
| 路径收敛 | gateway `chat.rs` 新增 `chat_provider_set(st,cfg)` helper,四处调用点(62/258/850/959→99/295/891/1001)统一:开关关=纯 `build_provider_set()`;开=`resolve_from_state`→`build_provider_set_with_override` |
| 语义 | legacy 恒 None;hybrid 命中整组覆盖/未命中回落静态;db 空集 fail-fast;req.model 先覆盖 cfg.model 再按其查 registry(缓存键含 model) |
| 测试 | core 新增 `test_chat_registry_override_defaults_off_and_wires_from_yaml`(默认关+yaml 接通);core lib 1189 全绿(新测试在内)、gateway lib 1436 全绿;cargo check 三 crate 干净 |
| 部署边界 | 网关镜像是独立流水线(agentui 发版链不含它);合分支→出镜像→生产 PVC config.yaml 拨 `agent.chat_registry_override: true`→gateway 滚 Pod;回退=拨回 false |
- 关联:`docs/aistack-model-consumption-analysis.md` §5.1/§6.3(双轨事实)、REPORT-v083-gateway-sync-2026-12-20.md

## 0b. 部署与验收记录（2026-12-20，全链闭环）

| 项 | 结果 |
|---|---|
| 网关发版 | `intellect-team-release`（**tag 触发**：Gitee semver tag→webhook 自动双架构构建；build-main 已禁用勿用）。v0.8.23=release #67 SUCCESS（#66 失败教训：并行批把 resolve_from_state 扩成 3 参+requested_provider，merge 后必须重跑 cargo check）→ Harbor 双架构 manifest |
| 部署 | values-aiwust.yaml gateway tag 0.8.22→0.8.23 推 Gitee → ArgoCD（automated+selfHeal）自动滚动（2 副本） |
| 拨档 | PVC config.yaml 追加 `agent: chat_registry_override: true`（备份 .bak-s3a-20261220；回退=改 false+滚动）+ rollout restart |
| 验收①hit | chat 探针模型（registry 假 base_url 行+假 key）→ gateway INFO `Provider: base_url=http://127.0.0.1:9 api_key_prefix=sk-a…`——**registry 完全接管 chat 的 provider 组装** |
| 验收②hybrid 回退 | 同 provider 无 key 时 WARN「no DB API key or env binding; hybrid mode falls back」→ 回落静态腿（设计的回退语义活体） |
| 验收③真模型回归 | Qwen3-14B / Qwen3-30B（registry 命中 aistack 有效行）均 200 |
| 验收④miss 回落 | 删探针行后 chat 未知模型 → 静态腿→aistack Model not found（miss→静态路径成立） |
| 清理 | 探针 provider 行已 DELETE；回退开关与备份文件留档 |

**验收结论：S3a 双轨收敛在生产活体成立**——registry 命中即接管 chat 的 provider/base_url/key 组装，未命中或缺 key 按 hybrid 设计回落静态；runs/session 路径不受影响（并行批的三参签名演进随版兼容）。

## 1. 问题

网关双轨:页面上配的 provider/model(动态层,Postgres registry)对 `/v1/runs`、session、后台 runner 生效(hybrid 模式,DB 命中整组覆盖静态层,30s 缓存);但 `/v1/chat/completions` **只看静态层**(config.yaml `model` 段)。后果:模型页/GatewayProviderPanel 停用某 provider 后,直连 OpenAI 兼容客户端仍能调它;计量/治理口径不一致。

## 2. 代码事实(2026-12-20 grep 实证,intellect-team 本地仓)

### 2.1 缺口本体

- chat 路径 4 组调用,**无一处**接 provider_override:
  - `platform/api_server/chat.rs:62/83`(agents alias 处理)、`:258/279`(clarify)、`:850/875`(非流式)、`:959/985`(流式)
  - 模式统一:`let mut cfg = build_request_config(&st, &auth, &ih);` → `AgentSubsystems::from_config(&cfg)` → 内部 `cfg.build_provider_set()`(不带 override)
- 对照组(已接 registry 的模板):`platform/agent_api.rs:755-770`——`build_session_config` → 显式凭据判断(`session_has_explicit_credentials`,客户端自带 api_key/base_url 则客户端意图胜过 DB)→ `resolve_from_state(&st, &config)` → `config.build_provider_set_with_override(db_override.as_ref())` → `check_all_backends_unconfigured()`。

### 2.2 现成件(改动量小的根本原因)

| 件 | 位置 | 说明 |
|---|---|---|
| `ProviderOverride`/`apply_override` | intellect-core `src/inference_registry.rs:68/94` | 语义:**Legacy→None(原行为)/Hybrid→resolved(None=回落静态)/Db→Some(default)空集 fail-fast** |
| `resolve_from_state` | gateway `src/provider_override.rs:66` | AppState 携带 inference_store/api_key_store;**带 (mode,model) TTL 缓存**——未命中一次 4-6 个 PG 往返 |
| `build_provider_set_with_override` | gateway `src/config.rs:645` + core `config.rs:722` | **现成,无需新写 provider 组装** |
| mode 解析 | core `inference_registry.rs::resolve` | **缺省 hybrid**;`INTELLECT_PROVIDER_REGISTRY_MODE` 环境变量优先于 yaml(实施前必核生产 env!) |

## 3. 改动方案(草案,~60-100 行 Rust)

### 3.1 落点:chat.rs 四组调用统一走一个 helper

```rust
// chat.rs 新增(骨架):
async fn build_request_cfg_and_subsystems(
    st: &AppState, auth: &AuthContext, ih: &IntellectHeaders,
) -> Result<(AgentConfig, AgentSubsystems), ...> {
    let mut cfg = build_request_config(st, auth, ih);
    // req.model 与静态路径同序:先让客户端指定模型覆盖 cfg.model,再按它查 registry
    if let Some(m) = /* req.model 见 §3.3 */ { cfg.llm_model = m; }
    let db_override = crate::provider_override::resolve_from_state(st, &cfg).await;
    let s = AgentSubsystems::from_config_with_override(cfg, db_override.as_ref())?;
    Ok((cfg, s))
}
```

- `AgentSubsystems::from_config_with_override(cfg, Option<&ProviderOverride>)`:新变体,内部把 `cfg.build_provider_set()` 换成 `build_provider_set_with_override(...)`(4 处调用点换成 helper,原 `from_config` 保留给不需要 registry 的调用方)。
- 四组调用点(62/258/850/959)统一替换——一个 helper 覆盖 agents alias/clarify/流式/非流式,避免四处复制。

### 3.2 灰度开关(新增,与 mode 正交)

新 config 项 `chat_registry_override: bool`(默认 **false**):
- false=现行为,零变化(默认上线安全);
- true=按 `provider_registry_mode` 语义接入(legacy 模式下依旧 None=零变化,双保险);
- 回退=拨回 false,**不动 mode、不影响 runs/session/后台路径**。
- 为什么不用 mode 做开关:mode 是全局语义(runs/session 已在用),用它灰度 chat 会把「回退 chat」变成「回退全局」。

### 3.3 两个设计决策(实施前拍板)

| 决策 | 建议 | 理由 |
|---|---|---|
| **req.model 与 registry 的关系** | 客户端 `req.model` 先覆盖 `cfg.model` 再按该名查 registry;registry 无此模型行 → hybrid 回落静态腿(aistack base_url),模型名原样透传 | 与静态路径「req.model 直接覆盖 cfg.model」语义对齐;registry 命中=换 provider/key,未命中=模型名照样能调(只要静态腿认识它) |
| **db 不可用时的行为** | 跟 `resolve_from_state` 现语义:hybrid 返 None=回落静态(fail-open);db 模式维持空集 fail-fast | 与 agent_api 一致,不新造语义;直连聊天是主路径,不建议 fail-closed |

## 4. 风险与回归面

| 风险 | 说明 | 缓解 |
|---|---|---|
| 主推理路径变更 | 直连 chat 流量过新分支 | 开关默认 false;true 后 hybrid 仅 DB 命中才覆盖,未命中回落 |
| QPS×缓存 | chat 高频,每未命中 4-6 PG 往返 | 现成 (mode,model) TTL 缓存;chat 的 model 长尾有限(生产 15 个模型);实施时观测缓存命中率 |
| member token 直打 chat | `check_member_chat_rbac` 表明成员令牌可用 chat → registry 覆盖后成员流量开始走 registry key(credential_pool 轮换) | 这正是治理目的;发布说明提示计量口径变化 |
| webui/agentui 兼容 | 两者都以 OpenAI 兼容客户端打 chat | 未带显式 api_key 的客户端才被覆盖;带 key 的客户端意图优先(现成判断) |

## 5. 测试计划

- Rust 单测(5 例):legacy 开关关=零变化;hybrid 命中=整组覆盖;hybrid 未命中=回落静态;显式凭据=不覆盖;db 不可用=回落静态。
- 回归清单:非流式/流式/clarify/agents alias/session 续聊/带 api_key 的直连客户端;runs 与 session 路径零影响(开关关)。
- 生产灰度:开关 true → 观察 24h(错误率/延迟/credential_pool 日志)→ 保持;回退=开关 false。

## 6. 实施前核对项

1. 生产 gateway PVC config.yaml 的 `provider_registry_mode` 实值 + **`INTELLECT_PROVIDER_REGISTRY_MODE` env 是否存在**(env 优先于 yaml,§2.2);
2. AppState(api_server)确认 inference_store/api_key_store 已装配(agent_api 同型 AppState,预期已具备);
3. prod registry 现状与静态腿的一致性(2026-12-19 差集为零,基线良好)。

## 7. 工作量

开发+单测 1.5-2 天(含 helper 收敛四处调用);网关回归 1 天;灰度 24h。回退=开关拨 false,秒级,无需回滚镜像。

## 8. 拍板项

1. 是否立项(收益=直连聊天治理口径统一;成本=网关仓专项+回归);
2. §3.2 灰度开关设计(chat_registry_override 与 mode 正交)是否认可;
3. §3.3 两个语义决策(req.model 透传/	db-down fail-open)是否认可。
