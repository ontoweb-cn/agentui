# Python 交付层退场运维手册（pyexit-final 批，2026-12-12）

> 面向运维/开发：:9380 退役后的功能归属、开关接线、停机判据。业务口径，实现细节见 REPORT。

## 1. 功能归属总表（9380 停机后）

| 用户功能 | 入口 | 退役后承接 | 备注 |
|---|---|---|---|
| 登录/登出（社区版口令） | 登录页 | rag-go :9382 `/api/v1/auth/*`（RSA+scrypt+限流+token 轮换） | 企业版登录走网关 members，不受影响 |
| 找回密码（OTP） | 登录页 | rag-go :9382 `/auth/password/forgot/*` | Redis 状态机同构移植 |
| OAuth 回调 | 登录页 | rag-go oauth_login_routes（社区）/ kb-platform issuance RP（企业） | — |
| 知识库检索页（searches） | 搜索页 | kb-platform :9381 searchapp 7/7；completion **仅** rag-server 直连（KB_RAG_API_BASE，评审轮已摘 Python 兜底） | SSE 为按句伪流式（观感差异，已裁定接受） |
| 分享页问答（searchbots） | 分享页 | rag-go :9382 searchbots 5/5（ask SSE/retrieval_test/related/detail/mindmap） | — |
| MCP 服务器管理 | 设置页 | kb-platform :9381 mcpapi 7/7 | — |
| 任务取消 | 画布/数据流 | rag-go :9382 `/tasks/{id}/cancel`+PATCH(action=stop) | Redis cancel 标志+progress=-1 语义同构 |
| 缩略图/图片/工件/摄取 | 文档页 | rag-go documents 面 19/19（前缀已切，随行） | — |
| 渠道接入（IM 机器人） | — | **下线**（chat_channel 0 行零使用；Python 渠道线程本就是死码） | 裁定⑥ |
| API 文档（openapi.json） | 开发期脚本 | 离线工件（gen-api-types.ts OPENAPI_SPEC_URL=<file>，W7） | 运行期无调用方 |
| API 令牌页（system/tokens） | 设置页 | **下线**（zero_consumer；F-S1 产品决策） | 待批 |

## 2. 接线开关速查

| 开关 | 值 | 作用 |
|---|---|---|
| BFF `RAG_GO_RULES` | 新增 5 前缀：searches→9381、searchbots→9382、mcp→9381、tasks→9382、auth→9382 | BFF 数据面切流（补足既有 17 条） |
| kb-platform `KB_RAG_API_BASE` | http://127.0.0.1:9382（生产=rag-server 服务名） | searches completion 唯一后端（不设=503 显式报错；KB_PYTHON_API_BASE 兜底已随评审轮摘除） |
| gen-api-types | `OPENAPI_SPEC_URL=<离线工件路径>` | 类型生成不再依赖 9380 |

## 3. 停机判据（:9380 关停前置，endgame 判据对齐）

1. 本批切流前缀全量生效+五轴回归全绿（TC-PYF 全表）。
2. 停机演练：kill 9380 → 登录/检索/分享页问答/记忆/DSL/文档/任务取消 全部正常（企业姿态零可见损失）。
3. 生产侧另需：kb-platform 上 prod（T6）+helm RULES 扩前缀+D10 双跑观察 ≥1 周（本批只交付 checklist）。

## 4. 评审轮（2026-12-13）修复追记

- P1：误提交的本地 `.zcode/plans/` 会话文件已摘除（kb-app b5c0692），`.gitignore` 补 `.zcode/`。
- P2：completion_rag SSE 体读入加 32MB 上限；**Python 反代兜底摘除**（completionProxy 仅 rag 路径，未配 KB_RAG_API_BASE=显式 503）；RULES 切流契约单测钉住（bff rag-base-url.test.ts 36 测）。
- P3：tokens/embed 孤儿词条清扫（16 语言文件 70 行）、IToken 孤儿接口删除、worker 注册失败日志补可行动指引。

## 5. 退役边界（保留项，勿误删）

- rag 仓 Python 引擎库（rag/、deepdoc/、rag/svr worker）：**保留**（CGO=1 原生轨+dataflow 唯一完整实现）——Python 引擎库 ≠ Python 交付层。
- dsl Python 组件库：保留（休眠；rag.flow 注册随本批迁 dsl boot 登记）。
- intellect-webui :9119：独立产品，不在本链。
