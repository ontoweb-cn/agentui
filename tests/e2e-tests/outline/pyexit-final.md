# pyexit-final 测试大纲（2026-12-12 深夜）

> 模块=Python 交付层退场最后一役。证据目录：`results/pyexit-final/`。
> 前置：九服务全 UP；ragcutover-e2e 会话；RULES 现 17 条。
> R1 口径：链路级走 API 直打+日志取证（SSE 工具计数类无法 GUI 断言，沿用先例）；R5 e2e 前缀隔离；R3 用例末尾清理。

## TC-PYF-1 切流前置缺陷修复（D-PYF-01/02）

| # | 用例 | 预期 |
|---|---|---|
| 1.1 | completion userauth 补挂后：KB_RAG_API_BASE 怜 9381 直打 POST /api/v1/searches/{id}/completions（带成员身份头） | 200 SSE 帧序列（非 109），creator 校验生效 |
| 1.2 | 非 creator 访问他人 search completion | 109 No authorization（accessible4deletion 生效） |
| 1.3 | mcp test 端点形状 | Go 返回 list 形状（对齐 Python mcp_api.py:342-359） |

## TC-PYF-2 RAG_GO_RULES 扩前缀切流（5 条新增）

| # | 用例 | 预期 |
|---|---|---|
| 2.1 | searches 列表/详情/CRUD 经 BFF | code:0（→9381，9381 日志命中） |
| 2.2 | searches completion 经 BFF（SSE） | 200 流式帧；9382 日志见 chats/completions 转译调用 |
| 2.3 | searchbots 五条经 BFF（ask SSE/detail/related/retrieval_test/mindmap） | 全 200；9382 日志命中 |
| 2.4 | mcp servers CRUD 经 BFF | code:0（→9381） |
| 2.5 | tasks cancel（对测试任务）经 BFF | code:0 或任务不存在语义（→9382） |
| 2.6 | auth 社区登录腿经 BFF（POST /auth/login 管理员凭据 RSA） | 200 token（→9382 rag-go 真实现） |
| 2.7 | 旧前缀回归 | users/me+datasets+memories+agents+retrieval 五探针全 code:0 |

## TC-PYF-3 W7 openapi 工件化

| # | 用例 | 预期 |
|---|---|---|
| 3.1 | 工件生成：curl 9380 /api/v1/openapi.json → 存 docs/openapi/python-face-final.json | 工件入库（构建期快照） |
| 3.2 | gen-api-types.ts 离线模式跑通 | 类型产物与在线模式一致（diff 零或仅注释） |
| 3.3 | 删 Python 两条 openapi 路由后 9380 | 404 |

## TC-PYF-4 P6 删码（Python 面物理删除）

| # | 用例 | 预期 |
|---|---|---|
| 4.1 | 删码域清单执行（search/bot/mcp/task/user-auth/system-tokens/openapi/channels/openapi_spec） | git rm；grep 零残留引用 |
| 4.2 | intellect_server.py 启动面收缩 | 渠道线程/对应注册删除；进程启动健康 |
| 4.3 | rag.flow 注册处置 | dsl boot 登记（迁移注记+保留引擎路径不破坏） |
| 4.4 | pytest gate | test/unit_test 全绿 |
| 4.5 | rag-go 死路由核对 | /system/tokens 等无残留挂载（verdict #9） |

## TC-PYF-5 停机演练（endgame 本地判据）

| # | 用例 | 预期 |
|---|---|---|
| 5.1 | kill 9380 → 登录（网关） | code:0 |
| 5.2 | 停机后五探针+searches+searchbots+mcp+tasks | 全部正常（零 Python 依赖） |
| 5.3 | 检索 completion 全链 | SSE 正常（9381→9382） |
| 5.4 | 分享页问答全链（searchbots/ask） | SSE 正常 |
| 5.5 | 记忆/DSL/文档缩略图 | code:0 |
| 5.6 | 网关日志与 BFF 日志 | 无 9380 引用、无 5xx 激增 |

## TC-PYF-6 生产 T6 交付物（不执行，只验证产物）

| # | 用例 | 预期 |
|---|---|---|
| 6.1 | T6 checklist 文档 | 含 helm RULES diff 草案+env 清单+回滚步骤 |
| 6.2 | combined 镜像 entrypoint 核对 | KB_RAG_API_BASE 接线点登记 |

## R6 现状口径声明

- R6-1 SSE 伪流式观感差异（Go 按句 vs Python 逐 token）——已裁定接受（Q2）。
- R6-2 9380 停机后 venv editable 命名空间（api.db/common 由 rag 仓供给）随之失效——删码以 git 树为准。
- R6-3 生产 T6/D10 双跑观察属部署侧窗口，本批不执行。
- R6-4 chat_channel 运行时死码（ImportError 循环）——无功能损失，删码取证留档。
