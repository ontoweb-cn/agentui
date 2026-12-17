# T6 生产 Python 交付面退场——调研笔记(2026-12-17)

> 九步交付步骤 1 产物。证据源:三代理代码终审(kb-app/agentui/rag)+生产实控核查(kubectl/curl)。
> 模块=生产 /intellect-kb 交付面从 python 单体切换到 Go 双面+nginx sidecar 门面,分三阶段。

## 1. 生产拓扑现状(实控)

| 进程/组件 | 端口 | 语言 | 角色 | 证据 |
|---|---|---|---|---|
| hypercorn `api.intellect_server:app` | 9380 | python | /intellect-kb 唯一门面+探针答案方 | pod ps+`/proc/net/tcp` |
| `rag.svr.task_executor` | — | python | 摄取 worker | 只 import api.db.*,与 HTTP 面零交叉 |
| `rag.svr.sync_data_source` | — | python | 数据源同步 worker | 同上 |
| `bin/kb-platform` | 9381 | Go | agents/agentbots/memories/messages/tenants/searches/mcp/admin 面 | entrypoint+server.go:344-468 |
| `bin/rag-server` | **9384** | Go | 最小 admin 级联删除(D-ADM-01;entrypoint.sh:44 注释":9383"过时,9383=mem-go) | entrypoint.sh:368 |
| 部署 intellect-rag-rag-go | 9382 svc | Go | 数据面全量(独立部署) | helm rag-go.yaml |

链路:ingress `/intellect-kb` → svc `intellect-rag`:80(targetPort http-api=9380)→ python。
探针:readiness/liveness/startup 全打 http-api(9380),路径 `/intellect-kb/api/v1/system/healthz|ping`,timeout 已加固 5s(ddfa4215)。

## 2. 消费方盘点(切 python 前必须全部处置)

1. agentui nginx:`RAG_API_UPSTREAM`+`RAG_ADMIN_UPSTREAM`=`https://ai.wust.edu.cn/intellect-kb`(SPA 直连腿,BFF RULES 不覆盖)
2. agentui BFF:`INTELLECT_RAG_URL=http://intellect-rag.../intellect-kb`+`harness-backends.json` fallbackBaseUrl(未命中 RULES 的归宿,fallback 优先于 env)
3. webui:`INTELLECT_RAG_SERVICE_URL=https://ai.wust.edu.cn/intellect-kb`(models/storage-config/upload+parse 腿)
4. 探针×3(9380)、svc targetPort、NetworkPolicy 9380 条目
5. kb-platform catalog ping 9380 旧实例行(stale 无害,退役时清理)
6. MCP:`MCP_BASE_URL` 默认 `127.0.0.1:9380`(entrypoint.sh:56;当前 ENABLE_MCP_SERVER=0 未启用,启用即断)
7. gateway:生产无 `RAG_SERVICE_URL` → 检索腿不依赖 python ✅(rag_http.rs:9 未设=provider 不可用)

## 3. RULES 机制与差集(agentui)

- 机制:`bff/src/utils/rag-base-url.ts:112-218`,最长前缀+路径段边界匹配;FORBIDDEN=/api/v1/{admin,platform,wargame}+/api/bff;任一条非法=整体回退 python(非 fail-fast);无健康预检。
- 未命中落点:`fallbackBaseUrl ?? INTELLECT_RAG_URL ?? http://localhost:9380`(rag-base-url.ts:113)。
- 生产实值 24 条(=deploy/k8s/agentui.yaml:136-137,与集群 pod env 一致);本地 bff/.env:91 = 23 条。
- **差集 8 条(生产未切)**:documents/files/thumbnails→9382 + agents/agentbots/tenants/searches/mcp→9381。
- BFF 内 python 强依赖 2 处:`kb-connection.ts:206-209`(/users/me 会话身份,刻意绕 RULES,随登录面退役)、`rag-token-provider.ts:109`(动态 admin 登录硬编码 getRagBaseUrl,auth 已在表→本批修)。
- prod 特有细粒度 system/* 条目与本地裸 `/api/v1/system` 等价(longest-prefix),终态取本地 23 条形态。

## 4. Go 面覆盖与形态约束(rag+kb-app)

- rag-go 路由全景:`internal/httpapi/routes.go:250-343`+~40 个 *_routes.go;含 `/api/v1/system/healthz`(深检 200 all_ok,实测)、documents/files/thumbnails/chats_openai/admin 全套。
- rag-go 明确不挂载:agents/agentbots/searches/mcp/memories/messages/tenants(→kb-platform 承接)。
- kb-platform:`server.go:344(memory)/384(searchapp)/408-452(agentflow+webhook)/458(tenantapi)/464-468(mcpapi)`;admin health 探 `admin/health.go:268`。
- **形态不对称(生产实测)**:kb-platform 裸 `/api/v1/memories`=404、带 `/intellect-kb` 前缀=401(路由在);rag-go 带前缀=404、裸路径=200。门面必须分流+分别保/剥前缀。
- kb-platform **无反代能力**(零 ReverseProxy/NoRoute)→ 不能当聚合门面;9381 有 /api/v1/admin+裸身份头通道,NetworkPolicy 仅放行 BFF(networkpolicy.yaml:27-29,40,51)。
- 身份链:rag-go 含 itsdangerous 同钥通道(可解析 python 会话令牌,auth 腿已实证)+withIdentity 三级回退;kb-platform S-1 裸身份头通道(无 trust token 时告警放行)。
- PG 双写契约:Go 裸 SQL 镜像 peewee 模型;D-PYF-15/16 已修;残余风险=python ORM 自动加列 vs Go 列清单纪律+PG JSON 方言(D-T6-01 教训)。

## 5. webhook/回调面(摘 9380 会断什么)

- agents webhook(canvas Begin 入站):python restful_apis/agent_api.py:1679 → kb-platform `internal/agentflow/webhook_routes.go:74-78` 有 Go 版;须把该前缀指到 9381。
- OAuth 登录回调:user_api.py:183 → rag-go oauth_login_routes.go 同形路由。
- MCP self-host 回打 `{MCP_BASE_URL}/api/v1/*`:必须重指 rag-go。
- connector OAuth(box/gmail/google-drive):只在 rag-go,python 无此 HTTP 面。

## 6. 删码边界(阶段 3)

- **可删(kb-app)**:`api/intellect_server.py`(+pyproject py-modules=142)、`api/apps/**`(restful_apis 16+llm_app+backward_compat 死文件+注册机制)、`api/openapi/**`、`api/channels/**`(prod chat_channel 0 行)、`api/adapters/**`、`api/utils/{commands,base_path,health_utils}`。
- **必须保留**:kb-app `api/db/**`+`api/utils` 核心 12 模块(OWNERS.md)、rag 仓 `api/db/`+`api/utils` 核心+`common/`+`rag/`+`deepdoc/`(task_executor/sync_data_source 依赖;entrypoint ensure_db_init 建表走它)。
- **rag 仓配套**:`docker/entrypoint.sh:465-489` webserver 块+`:39,19` usage、`Dockerfile.combined:447-449` find_spec 门禁、`ci/validate_runtime.py:56-57` 断言。
- **跨仓红线**:rag `api.utils`/`common` 留最后(verdict §5)。
- **方法红线**:glob 动态注册,静态零引用扫描必炸(75fc426/v0.42.1 事故 137 crash-loop);验收=运行时路由表快照对拍。

## 7. 方案(用户已拍板)

- 阶段 1:生产 RULES 补 8 前缀(纯配置,deploy/k8s/agentui.yaml,ArgoCD agentui app 自动同步)+rag-token-provider RULES 感知(代码小修,随 agentui 发版)。
- 阶段 2:nginx sidecar 占位 9380(kb-app 仓 helm chart):python hypercorn 移 `HOST_PORT=9385` 影子位,sidecar 绑 9380:kb-platform 7 前缀→localhost:9381(保前缀),其余→rag-go svc 9382(剥前缀),healthz/ping→rag-go 深检;svc/探针/消费者 env 零改动;回滚=nginx upstream 翻回 9385。
- 阶段 3:v0.42.13 四仓 tag 发版:entrypoint webserver 块删+缺省关,删码清单见 §6,镜像产物反查;**随下个维护窗口**,以阶段 1/2 验收+v0.42.12 稳定为前提。

## 8. 已知风险登记

- R-01 前缀对拍身份:探针用服务身份头(X-Intellect-*),kb-platform S-1 通道告警放行;UI 级验证放回归步。
- R-02 现网 0.42.11 combined 仍有 D-AM-04 稳态循环(0.42.12 #125 building);阶段 1/2 不依赖其完成,但回归基线应在 0.42.12 上做。
- R-03 nginx sidecar 镜像来源:需 hub.wust.edu.cn 可拉镜像(实施时核 Harbor)。
- R-04 `/api/v1/admin` ingress 路径:python 侧 restful_apis 无 admin 模块(疑 404 残留路径),门面侧路由处置在用例中核实。
- R-05 SPA 直连前缀全集未采样(nginx access log),阶段 2 实施前补采样。
