# Spec — uid-assertion-chain（#22 伴签链闭环，批准门文档，2026-12-21）

## 0. 范围与产出

| 项 | 内容 | 落点 |
|---|---|---|
| ① 验签键下发 rag-go | RAG_UID_ASSERTION_PUBLIC_KEY(signer pub)+RAG_UID_EXPECTED_ISS(https://ai.wust.edu.cn/uid-assertion)+RAG_UID_EXPECTED_AUD(kb-app) | 产线 rag-go deployment env |
| ② 验签键下发 kb-platform | KB_UID_ASSERTION_PUBLIC_KEY + KB_UID_JWKS_URL(http://uid-signer...:8080/.well-known/jwks.json) + KB_UID_ASSERT_ISS | 产线 intellect-rag deployment env |
| ③ 投影补齐+身份闸回开 | identity_tenant(0000)+identity_user(4 本地成员 stripped,source=local)+identity_membership(0000×12) → 验证 → MEM_IDENTITY_SOURCE=db 回开+重启 mem-go | rag 库数据+mem secret |
| ④ MEM_ADMIN_KEY 代码 | kb-app client.go admin 路径专用键（KB_MEM_ADMIN_KEY 优先,缺省回落业务键=向后兼容）+单测 | intellect-kb-app 代码（部署随列车,键切换同步延后=R6） |
| ⑤ 契约文档 | docs/uid-assertion-chain-manual.md（四面矩阵+三铁律+故障对照） | agentui docs |

## 1. 关键设计取舍

- **aud 统一=kb-app**（BFF 单 audience 不变），服务侧显式对齐；按面细分 aud（rag/mem）登记为演进项不做
- **iss 必须显式覆盖**（默认 uid 与现网 signer 不符,漏配=断言面全 401）
- kb-platform 走 JWKS（支持轮换）；rag-go/mem-go 静态键（上游无 JWKS 支持,轮换=手动）
- ①语义修正（S1 复判）:生产 UI 无裸直连面——「公钥治直连 40101」修正为「proxy 面断言落地+e2e 工具直连探针自带身份头」（R6 登记）
- 同步安全性已研明：手插 source=local 行不被 uid sync 触碰（disableDeletedMember 只碰有 link 行）
- 部署顺序：投影先插→闸后开→回归；MEM_ADMIN_KEY 键切换必须晚于 kb-app 代码上线（本批不切键）

## 2. 缺陷/风险清单

| 编号 | 项 | 处置 |
|---|---|---|
| R-AC-01 | 配错 iss/aud 会让带断言请求全 401（无降级） | 变更后立即跑真实 SSO 流量验收（TC-01/02）；回滚=yaml 一键 |
| R-AC-02 | 投影行与 uid sync 的长期共存 | TC-04 复查一轮 sync 后行数不变；文档登记 |
| R-AC-03 | mem identity cache 60s | 闸回开后以重启刷新 |

## 3. 报告与归档路径

- 报告 `tests/e2e-tests/reports/REPORT-uid-assertion-chain-2026-12-21.md`；截图 `results/uid-assertion-chain/`
- 手册 `docs/uid-assertion-chain-manual.md`；调研/大纲/用例在 tests/e2e-tests/

## 4. 验收标准

1. TC-01/02：真实 SSO 流量过 rag-go/kb-platform 面，验签生效（日志+UI 双证）
2. TC-04/05：投影 12 行在位、闸回开后 memories 全通、知识库/模型页回归无损
3. TC-07：kb-app 代码+单测绿（部署 R6 注记随列车）
4. TC-08：契约文档四面矩阵完整
5. 台账 #22 对账更新（状态/残余）

## 5. 生产变更清单（批准即授权执行）

rag-go env 三键、intellect-rag env 三键、intellect_rag 库 13 行 INSERT、mem secret 回写 MEM_IDENTITY_SOURCE、mem-go/rag-go rollout。全部可独立回滚（备份先行）。
