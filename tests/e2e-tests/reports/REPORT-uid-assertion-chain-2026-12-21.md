# REPORT-uid-assertion-chain（九步交付批：#22 伴签链闭环）-2026-12-21

> 九步交付（产线部署轨+S-OV 浏览器轨）。范围=pyexit ledger #22 四件：验签键下发、aud 统一、
> 投影补齐+身份闸回开、MEM_ADMIN_KEY 代码、契约文档化。用户批准 Spec 后连续执行。

## 1. 结论摘要

| 项 | 结果 |
|---|---|
| ① rag-go 验签键 | ✅ 运维已预置（rag-go-secrets 公钥与 signer JWKS 逐字一致+iss/aud 已配）——本批验证而非部署 |
| ② kb-platform 验签键 | ✅ 三键下发（静态公钥+JWKS+iss）+rollout；新 pod 曾落病变节点 .184→按 F-DSS-07 解法重排 .22 后健康 |
| ③ 投影补齐+闸回开 | ✅ identity_tenant(0000)+identity_user×4+identity_membership×12 插入；MEM_IDENTITY_SOURCE=db 回开；重放 code:0；负路径 bogus 身份被拦（闸真守门） |
| ④ MEM_ADMIN_KEY 代码 | ✅ kb-app e98042f（KB_MEM_ADMIN_KEY 专用键，缺省回落业务键=线上字节级不变）；键切换随列车（R6-03） |
| ⑤ 契约文档 | ✅ docs/uid-assertion-chain-manual.md（四面矩阵+三铁律+故障对照） |
| **断言签名级验证** | ✅ signer 私钥铸 Ed25519 JWS→mem-go 验签 200 code:0；坏签名 401 uid_assertion_invalid（正反双向实证） |
| **残余（唯一）** | ⏸ BFF wust-sso 标准登录流不产 idp session → 生产断言未流动（legacy 头承运中，零拒绝）——BFF 登录流接入 idp token store 后全通（另批小改，已登记 #22 残余） |

## 2. 用例执行结果

| 用例 | 结果 | 说明 |
|---|---|---|
| TC-01 rag-go 面带断言流量 | ✅ | datasets 页 200 渲染（S-OV 登录态）；rag-go 零断言拒绝日志 |
| TC-02 kb-platform 面 | ✅ | memories 页干净空态（截图 TC-02）；零 toast（本地 RULES 前缀/服务令牌两处环境债修正后） |
| TC-03 JWKS 通道 | ✅ | 新 pod 启动零 "jwks unusable" 告警；JWKS URL pod 内实测 200 kid=uid-1 |
| TC-04 投影补齐 | ✅ | 17 行 INSERT；uid sync full 轮后行数不变（local 行不被触碰） |
| TC-05 闸回开回归 | ✅ | 启动 identity: db；memories 重放 code:0；负路径拦截；知识库/模型页无损 |
| TC-06 负路径对照 | R6 静态 | #21 现场已实证（无键期全员 401/500），不重跑 |
| TC-07 MEM_ADMIN_KEY 代码 | ✅ | go build+全包测试绿；部署随列车（R6-03） |
| TC-08 契约文档 | ✅ | 四面矩阵完整与实测一致 |
| TC-09 全量回归 | ✅ | 模型页/错误文案面不受部署影响（前批 UI 验证结论继续有效） |

## 3. 交付物清单

**产线变更**（均可独立回滚，备份在远端节点）：rag-go env（已预置,零变更）；intellect-rag-env-config 三键+rollout；intellect_rag 库 17 行投影；intellect-mem-secrets 回写 MEM_IDENTITY_SOURCE=db+rollout。
**代码**：intellect-kb-app e98042f（client.go admin 键分离+client_admin_key_test.go，已推 gitee）。
**文档**：docs/uid-assertion-chain-manual.md；tests/e2e-tests/{outline,spec,cases,results}/uid-assertion-chain*；台账 #21 止血实录+#22 执行实录对账（本文档同批提交）。

## 4. 受限注记（专节）

- **R6-01** ①语义修正（S1 复判）：生产 UI 无裸直连面（bffBase 全量 /api/bff），「直连面 40101」实为 e2e 工具直打产物——公钥的真正落点=BFF proxy 面断言；e2e 直连探针需自带身份头（工具侧约定）。
- **R6-02** 本地栈两处环境债修正（非缺陷）：RAG_GO_RULES mem 族前缀缺 /intellect-kb 尾（F-RUL-01 同款）；BFF_RAG_SERVICE_TOKEN 本地值≠产线。
- **R6-03** MEM_ADMIN_KEY 键切换必须晚于 kb-app 代码上线（顺序约束）——本批只交付代码，键切换随列车窗口。
- **R6-04** TC-02 期间 memories 404=kb-platform pod 切换窗口打到 Terminating 旧 pod 的瞬态；tenants 401=F-UI-01 同族既有（uid 租户无 rag 行），非本批回归。
- **R6-05** 断言流量的 UI 级取证受限于 BFF 登录流（残余项）：本批以 signer 私钥铸真实 JWS 完成签名级验证（含负路径），流量级验证随 BFF 登录流改造后闭环。
- **R6-06** kb-platform rollout 新 pod 落病变节点 .184（CNI 挡 DB）——按 F-DSS-07 既定解法删 pod 重排至 .22。

## 5. 遗留建议（不阻塞）

- **BFF 登录流接 idp token store**（#22 残余单条）：wust-sso 回调同步 putIdpTokens+设 IDP_SESSION_COOKIE → 断言在生产流量流动 → 可评估 MEM/KBLegacy 头通道退役时间表。
- kb-platform 面对身份拒绝的信封语义（403/40401）替代 code:500 掩蔽（诊断友好化，与本批 40401 文案批同族）。
- 按面细分 aud（rag/mem/…）演进项（契约手册 §3 已登记）。

## 6. 九步闭环声明

S1 调研（验签能力矩阵+回开前提研明）→S2 契约手册→S3 双向检视→S4 大纲用例→S5.5 Spec 批准门（用户批准）→S6 实施→S7 审查+产线部署+健康验证（pod 重排+零告警启动）→S8 回归全通（签名级正反验证+UI 全通）→S9 报告归档，九步完成。
