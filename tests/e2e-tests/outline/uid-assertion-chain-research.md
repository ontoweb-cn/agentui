# S1 调研笔记 — uid-assertion-chain（#22 伴签链闭环，2026-12-21）

## 0. 批次范围（承接 pyexit ledger #22，897e4f9a）

①rag-go/kb-platform 验签键下发 ②aud 契约统一 ③mem-go 身份闸回开（投影补齐）④MEM_ADMIN_KEY 分离。
验收：直连面断言可验签、身份闸可回开、四 aud 面契约文档化。

## 1. 三服务验签能力矩阵（S1 核心）

| 服务 | 静态公钥 | JWKS | iss env（默认） | aud env（默认） | 生产现状 |
|---|---|---|---|---|---|
| rag-go | `RAG_UID_ASSERTION_PUBLIC_KEY`（PEM/base64 ed25519） | ✗ 不支持 | `RAG_UID_EXPECTED_ISS`（uid） | `RAG_UID_EXPECTED_AUD`（rag） | **三键全缺** |
| kb-platform | `KB_UID_ASSERTION_PUBLIC_KEY` | ✓ `KB_UID_JWKS_URL`（KeyRing+后台刷新,空 kid=静态回落） | `KB_UID_ASSERT_ISS`（uid） | `KB_UID_ASSERT_AUD`（**kb-app**=BFF 现签值 ✓） | **全缺** |
| mem-go | `MEM_UID_ASSERTION_PUBLIC_KEY` | ✗ | `MEM_UID_EXPECTED_ISSUER`（uid） | `MEM_UID_EXPECTED_AUD`（mem） | ✅ A 步已配（pub/kb-app/signer iss） |
| intellect-team | — imt 自有体系，不走断言 | | | | 不适用 |

## 2. signer 事实

- iss=`https://ai.wust.edu.cn/uid-assertion`；JWKS=`http://uid-signer.intellect.svc.cluster.local:8080/.well-known/jwks.json`（别名 `/.well-known/jwks` 同份；实测 200，kid=`uid-1`，Ed25519/OKP）
- 允许 audience 表：uid,rag,team,kb-app,dsl,mem,aistack,aidevops（kb-app/mem/rag 全在许可内）
- BFF 注入单点=proxy.ts（唯一注入点，backend-context 无）；aud=`BFF_UID_ASSERTION_AUD_RAG`（生产=kb-app）→ **全场断言 aud 恒为 kb-app**

## 3. #22① 语义修正确认（重要）

「直连面 40101」复判：生产 UI **全部**走 `/api/bff`（bffBase 默认 /api/bff，api.ts 全量 restAPIv1=bffBase/proxy/v1；前端无裸 /api/v1 直调面）。06:01 的直连 40101 实锤源=e2e 回归工具直打 `ai.wust.edu.cn/intellect-kb/api/v1/*`（无身份头）。浏览器无法自签断言 → 公钥下发治不了"浏览器直调"。
**修正后的①**=服务侧验签能力补齐（BFF proxy 面断言在 rag-go/kb-platform 落地可验）+ e2e 工具直连探针自带身份头（测试资产侧修正,登记 R6）。

## 4. ③ 投影回开前提（已研明）

- mem-go source=db 直读 identity_*（MEM_IDENTITY_DB_DSN=intellect_rag），**无需 identity_link**（link 只是 kb-app api-resolve 路径的绑定）
- 需补数据：`identity_tenant`(0000, source=local) + `identity_user`（本地成员 stripped id：0586fa9e2979 / 058b18dc0e31 / 3c53f7c5442ed83d / a4e3d7e16e2ad0cb，source=local）+ `identity_membership`（0000 × 全员[4 本地+8 uid=12 行]，scope=tenant，role=owner(本地 admin)/normal(uid 用户)）
- 同步安全性：kb-app Syncer.disableDeletedMember 只碰有 uid link 的行；ensureTenant 只 ensure uid 租户——手插 source=local 行不被同步触碰 ✓
- uid 用户身份行已存在（uid source，bare 32hex），只补 0000 membership 行
- 回开顺序：先插数→复放验证（闸开+unknown_user 消失+列表正常）→开 `MEM_IDENTITY_SOURCE=db` →重启 mem-go→回归
- mem-go identity cache ttl=60s，重启即生效

## 5. ④ MEM_ADMIN_KEY 分离现状

- mem-go：`RequireAdminKey`=Bearer 精确匹配 adminKey；空=回落业务键（WARN 在案）
- kb-app：memory Client.Call 一律带业务键（ServiceAPIKey=KB_PLATFORM_MEM_SERVICE_TOKEN 同源）；AdminAPIKey()（MEM_SERVICE_API_KEY→MEM_API_KEY→INTELLECT_MEM_SERVICE_API_KEY 链）是 **kb-app 自己 admin 路由**的键，不是打 mem-go admin 的键——**kb-app 无"打 mem-go admin 专用键"支持 = 需代码改造**（client.go：admin 路径专用 env，如 `KB_MEM_ADMIN_KEY` 优先，缺省回落业务键=向后兼容）
- 顺序约束：先发 kb-app 代码（列车窗口），再切 mem-go 键；顺序反了 admin 面立刻断

## 6. 部署面现状

- rag-go deploy：无任何 RAG_UID_*/RAG_LEGACY env（envFrom 无 configMap 灌入）→ 需部署 env 追加（或并入现有 env 块）
- intellect-rag（kb-platform）deploy：无 KB_UID_*/KB_IDENTITY env 于 deployment yaml（身份配置可能走启动参数/默认）→ 部署时同块追加
- mem-go：A 步后三键在位（intellect-mem-secrets）
- 涉及变更面：rag-go env、intellect-rag env、intellect-mem-secrets、rag-go+mem-go 重启（滚动）

## 7. 风险与回滚

- 断言失败语义（rag-go identity.go）：带断言+验证失败=硬 401（legacy on 也救不回）→ BFF 断言 TTL 30s+leeway 60s 余量足够；配置错 iss/aud 会让"带断言"请求全 401——先在 mem-go 验证过同形配置（A 步实证 iss/aud 值正确）
- 回滚：三处部署 env/secret 均可一键回退（备份先行）
