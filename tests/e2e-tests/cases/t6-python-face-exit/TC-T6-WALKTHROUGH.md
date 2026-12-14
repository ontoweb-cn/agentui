# TC-T6-WALKTHROUGH：T6 生产切流走查（2026-12-14）

> 前置：真实账号登录 https://ai.wust.edu.cn（uid SSO）；九步步5-W3 已切 RULES 11→24。
> 走查主体=用户（R6-T6-03，先例 R6-E5DB-01）；本清单为用户复核脚本。
> 隔离：只读浏览不造数；破坏性操作（取消任务用自己刚建的任务）。

| # | 页面/操作 | 前缀→上游 | 预期 |
|---|---|---|---|
| W1 | 系统设置→版本/状态信息 | /api/v1/system/version,status→9382 | 版本与状态正常渲染（rag-go 信封） |
| W2 | 系统设置→存储配置 | /api/v1/system/storage/config→9382 | S3 配置正常显示 |
| W3 | 搜索页→新建/打开应用→提问 completion | /api/v1/searches→9381(kb-platform)→KB_RAG_API_BASE→9382 | SSE 流式回答真 data（D-PYF-01/09/10 链路） |
| W4 | 搜索页→应用详情 | /api/v1/searches→9381 | 列表/详情 200 |
| W5 | MCP 设置页→服务器列表/测试 | /api/v1/mcp→9381 | 列表 200；test 面 toolsList enabled:true（D-PYF-02 对齐） |
| W6 | 租户/成员页（whoami 侧栏） | /api/v1/tenants→9381 | 租户列表/成员 200（joined 路由已活体验证）；uid 模式下写路由=code 102 拒绝为**预期行为** |
| W7 | 登录→登出→再登录（RSA 全链） | /api/v1/auth→9382 | 登录链全通（R6-1 补课）；旧 python 会话令牌仍可解析（同钥同列） |
| W8 | 任务中心→取消一个进行中任务 | /api/v1/tasks→9382 | 取消 200（rag-go 信封） |
| W9 | 知识库问答→检索引用 | /api/v1/retrieval→9382 | 引用 chunks 真 data（Citation json tags 已补 D-PYF-11） |
| W10 | searchbots（若有入口） | /api/v1/searchbots→9382 | ask/detail 200 |
| — | 记忆页/文件柜/缩略图/app-permissions 依赖页 | 挂起前缀（mem-go 部署中/D-T6-01..04） | 维持 python/待补切，不属本批验收 |

## 验收判据
- 各页 200 + 真数据渲染；BFF 日志（`kubectl logs deploy/agentui`）对应请求落新上游无 5xx 激增。
- 任一页异常 → 回滚单条规则（agentui.yaml 删该前缀→sync→BFF Recreate 秒级生效，manual §1「整体回退」语义）。
