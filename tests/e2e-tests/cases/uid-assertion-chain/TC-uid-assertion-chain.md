# TC — uid-assertion-chain（2026-12-21）

> 组头：截图目录 `results/uid-assertion-chain/`；前置=S-OV 本地栈+产线变更；R3/R5 见大纲；
> 断言级取证依赖真实 SSO 会话（BFF 换取），无离线铸造路径（R6）。

## TC-01 rag-go 验签键生效（P0，UI）

| # | 操作 | 预期 | 证据 |
|---|---|---|---|
| 1 | 本地栈登录态进 /knowledge 页 | datasets 列表 200 渲染 | 截图 TC-01 |
| 2 | rag-go 日志近 5m 过滤 identity 拒绝 | 无 40101/断言拒绝新增 | 日志摘录 |
| 3 | BFF 日志确认请求携带断言（resolveUidAssertion 无 fail 告警） | 无 exchange failed | 日志摘录 |

## TC-02 kb-platform 面验签（P0，UI）

| # | 操作 | 预期 | 证据 |
|---|---|---|---|
| 1 | /knowledge/memories 页 | 200 渲染（kb 面验签生效） | 截图 TC-02 |
| 2 | mem-go 日志无 uid_assertion_* 拒绝 | 无新增拒绝 | 日志摘录 |

## TC-03 JWKS 通道（P1，日志检视）

| # | 操作 | 预期 |
|---|---|---|
| 1 | kb-platform 启动日志检索 jwks | 无 "uid jwks unusable" 告警 |
| 2 | 验证 JWKS URL 可达（pod 内 wget） | 200 返回 kid=uid-1 键集 |

## TC-04 投影补齐（P0，数据）

| # | 操作 | 预期 |
|---|---|---|
| 1 | psql 事务内插 identity_tenant(0000)+identity_user(4 本地成员 stripped)+identity_membership(0000×12) | INSERT 数量符合 |
| 2 | 重放 memories（带完整头组） | code:0 |
| 3 | 复查 uid sync 一轮后行仍在 | 行数不变（同步不触碰 local 行） |

## TC-05 身份闸回开（P0，UI+诊断）

| # | 操作 | 预期 |
|---|---|---|
| 1 | secret 回写 MEM_IDENTITY_SOURCE=db + rollout | 滚动完成 |
| 2 | 启动日志 identity: db | 出现该行且无 WARN 反转 |
| 3 | UI memories 页 + 重放 | 全通；identity check failed 不再出现 |
| 4 | 回归：知识库/模型页 | 不受影响 |

## TC-06 负路径（P2，R6 静态登记）

未配键服务带断言=401：已由 #21 现场实证（mem-go 无键期全员 500/401），不重跑。

## TC-07 MEM_ADMIN_KEY 代码（P1，go test）

| # | 操作 | 预期 |
|---|---|---|
| 1 | kb-app client.go：admin 路径 Authorization 优先专用键（env KB_MEM_ADMIN_KEY，缺省回落业务键） | diff+单测 |
| 2 | go build + go test ./internal/memory/... | 全绿 |
| 3 | 部署生效 | 随列车窗口（R6 注记,本批不切 mem 键） |

## TC-08 契约文档（P0，检视）

docs/uid-assertion-chain-manual.md 四面矩阵与三铁律完整，与实测一致。

## TC-09 全量回归（P1，UI）

模型页（树去重/类型富化/owner 门）+错误文案面不受本批部署影响。
