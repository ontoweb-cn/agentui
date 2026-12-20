# TC-D1B-S* self-test 桩矩阵(scripts/d1b-provision-tenant-keys.mjs --self-test)

- 组头:截图目录=无(文本证据);前置=无网络;隔离=纯桩 fetch,零生产触达;R6=apply 真实发放不在本批

| # | 目的 | 操作(断言) | 预期 |
|---|---|---|---|
| S1-1 | 全新租户流程顺序 | 桩 fetch 记录调用序列 | POST /v2/users → POST /v2/api-keys → POST providers → instances → models,顺序一致;key 载体(name/scope/allowed_model_names)正确 |
| S1-2 | provider/instance 载体 | 检查桩收到的 body | provider llm_factory=GPUStack;instance base_url 含尾斜杠;model 名=qwen3-embedding-4b/Qwen3-Reranker-8B,api_key=租户 key |
| S2-1 | 号已存在 | 桩返回已有 svc-kb-t1 | 零 POST /v2/users;plan 标记 skip-create-user |
| S2-2 | key 已存在 | 桩返回同名 key | 零 POST /v2/api-keys;复用已有 key |
| S2-3 | 行已存在 | 桩返回已有 instance/model | 零 POST instances/models |
| S3-1 | 单步失败不中断 | 桩对 t2 的铸 key 返 500 | t1 完成;t2 errors 记录且继续写三表尝试;退出码 1 |
| S4-1 | apply 双确认 | --apply 无 D1B_APPLY=YES | 拒绝+零网络调用;D1B_APPLY=YES 才放行 |
| S4-2 | dry-run 默认 | 无 --apply | 数据写端点零 POST(仅允许 RAG 登录 POST /auth/login,无数据副作用);plan 打印 |

> 回归修订日期:2026-12-20——S4-2 原断言"零 POST"过严:dry-run 需 RAG 登录(POST /auth/login,无数据副作用)才能读三表现状,断言收敛为"数据写端点零 POST"。
| S5-1 | 租户名归一 | 输入 `t/1 x` | 归一为 `t-1-x` 且日志告警 |
| S5-2 | 尾斜杠强制 | 桩捕获 instance base_url | `https://…/aistack/` 以 / 结尾 |

证据:results/d1b-provision/S-selftest.txt
