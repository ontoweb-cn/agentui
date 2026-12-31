# UID 断言链契约手册（#22 伴签链闭环，2026-12-21）

> 面向运维与开发：X-UID-Assertion（Ed25519 JWS）在四条服务面如何签发、验签、对齐。
> 本文档即台账 #22 验收项「四 aud 面契约文档化」的交付物。

## 1. 断言是什么

用户登录后，前端对后端的每次调用都由 BFF 代为"捎带一张签名的身份便签"（X-UID-Assertion），
后端服务验签后即可确认"这个请求真的是哪个用户发起的"，不再单纯信任内网身份头。
便签 30 秒有效，kb-app 等面由 uid-signer 签发；**aud=uid 的门户面由 BFF 用独立
密钥对自签**（见 §2 注）。

## 2. 签发方（唯一）：uid-signer

| 项 | 值 |
|---|---|
| 发行方 iss | `https://ai.wust.edu.cn/uid-assertion` |
| 公钥发布 JWKS | `http://uid-signer.intellect.svc.cluster.local:8080/.well-known/jwks.json`（Ed25519；kid 随轮换变化——2026-12-30 起生产为 `uid-2`，以 JWKS 实际 `keys[].kid` 为准；别名 `/.well-known/jwks` 同份） |
| 允许 audience | uid, rag, team, kb-app, dsl, mem, aistack, aidevops |
| 有效期 | 30s（验签方留 60s 时钟余量） |
| 换取入口 | BFF → uid-signer `POST /api/token/exchange`（按会话+aud 缓存） |

**注（aud=uid 门户面不走 signer JWKS）**：BFF 自签 aud=uid 断言（`/uid` 代理与
`uid-inject` 在位探测）使用**独立密钥对** `agentui-uid-assertion`（kid `bff-*`），
其公钥登记在 uid 的 `uid-bff-assertion/UID_AUTH_PUBLIC_KEYS`。轮换 uid-signer
私钥（`rotate-signer-key.sh`）不会更新这把密钥；**严禁**把 uid-signer 私钥拷贝到
BFF（4.4.11 整改红线）。BFF kid 未登记在 uid 钥匙环时，uid 审计记
`401 unauthenticated: unknown assertion key`，AgentUI 门户页显示「门户校验异常」
（会话可能仍有效，不引导重新登录；v0.8.23 及更早版本显示「未登录或会话已失效」）。

## 3. 四 aud 面契约矩阵

| 服务面 | 谁注入断言 | 签发 aud | 验签公钥 | 期望 iss | 期望 aud | 状态 |
|---|---|---|---|---|---|---|
| **mem-go**（记忆面） | BFF→kb-platform→mem 透传 | kb-app | `MEM_UID_ASSERTION_PUBLIC_KEY`（静态） | `MEM_UID_EXPECTED_ISSUER` | `MEM_UID_EXPECTED_AUD` | ✅ 2026-12-21 已配（signer 公钥/kb-app/iss） |
| **kb-platform**（kb 面） | BFF 直注 | kb-app | `KB_UID_ASSERTION_PUBLIC_KEY` + `KB_UID_JWKS_URL`（支持轮换） | `KB_UID_ASSERT_ISS` | `KB_UID_ASSERT_AUD`（默认即 kb-app） | 本批下发 |
| **rag-go**（数据面） | BFF 直注 | kb-app | `RAG_UID_ASSERTION_PUBLIC_KEY`（静态） | `RAG_UID_EXPECTED_ISS` | `RAG_UID_EXPECTED_AUD` | 本批下发 |
| **intellect-team**（网关面） | 不走断言（imt 自有体系+API_SERVER_KEY） | — | — | — | — | 不适用 |

**统一口径（本批拍板）**：全场断言 aud=`kb-app`（BFF 单 audience 设计不变）；各服务把
期望 iss 显式配成 signer 的 iss（默认值 `uid` 与现网不符，必须显式覆盖）。
演进方向（后续可选）：按面细分 aud（rag 面=rag、mem 面=mem），signer 已在允许表内，
BFF 需按面选 aud——本批不做，仅登记为演进项。

## 4. 三条铁律（运维须知）

1. **iss 必须显式覆盖**：三服务的默认 iss 都是 `uid`，而现网 signer 是完整 URL——漏配
   iss = 所有带断言的请求 401（`uid_assertion_invalid`）。
2. **带断言的请求验签失败必拒**（无降级）：公钥配错比不配更糟——变更后必须实测一条
   真实登录流量再收工。
3. **身份闸（MEM_IDENTITY_SOURCE）与断言是两回事**：闸=按身份投影表做成员关系校验；
   断言=验签身份本体。闸回开的先决条件是投影表补齐（见 #21/#22），不是下发公钥。

## 5. 常见故障对照

| 症状 | 根因 | 处置 |
|---|---|---|
| 服务日志 `uid_assertion_not_configured` | 公钥 env 未下发 | 补公钥三键 |
| 401 `uid_assertion_invalid` | iss/aud 配错或时钟偏移>60s | 对照 §3 矩阵核对 |
| 403 `uid_assertion_audience_mismatch` | aud 不一致 | 服务侧 EXPECTED_AUD 对齐签发值 |
| `identity_unknown_user`（mem） | 投影表缺该用户/租户行 | 走 #22③ 投影补齐，勿删闸 |
| uid `401 unauthenticated: unknown assertion key` + 门户报「门户校验异常」（旧版报「未登录或会话已失效」） | BFF `agentui-uid-assertion` 的 kid 公钥未登记在 uid `UID_AUTH_PUBLIC_KEYS`（典型：轮换了 uid-signer 私钥，BFF 仍持旧 `uid-*` 拷贝） | 用独立密钥对补配：`KID=bff-N ROTATE=1 bash intellect-uid/deploy/k8s/provision-agentui-assertion.sh`，并滚动重启 agentui/uid |

## 6. 回滚

三处部署变更（rag-go env / intellect-rag env / intellect-mem-secrets）均可独立回退：
恢复备份 yaml → `kubectl apply` → `rollout restart` 对应 deployment 即可，无级联。
