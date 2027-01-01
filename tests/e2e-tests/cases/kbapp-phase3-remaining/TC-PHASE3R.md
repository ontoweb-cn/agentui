# 用例：kbapp-phase3-remaining（Phase 3 其余工作包 P3-a4/a5/b1/b2/b3/c1/c2/c3/d1/d2/d3 + U22）

- 截图目录：无（本批为 Go 单测、helm 渲染断言、删码清理；无 UI 变更）
- 前置依赖：kb-app 工作区 `/tmp/kbapp-profile-wt`；rag-go 工作区；agentui 工作区；helm v3
- 隔离声明（R3/R5）：单测全部用进程内 SQLite 临时库 / httptest 假上游；helm 仅离线 `helm template` 到临时目录；无生产调用、无集群写入。

| 编号 | 目的 | 前置/数据 | 预期 | 结果 |
|---|---|---|---|---|
| TC-PHASE3R-01 | 系统 storage/config GET 脱敏 | temp `service_conf.yaml` minio 块 | 200/v2 code 0；s3.endpoint_url/bucket/region 原值；access_key/secret_key="(set)" | PASS |
| TC-PHASE3R-02 | 系统 storage/config PUT 写本地覆盖 | temp service_conf + PUT bucket/掩码 | 200；`restart_required=true`；主文件未改；`local.service_conf.yaml` 含新 bucket、不含 "(set)"；后续 GET 看到合并值 | PASS |
| TC-PHASE3R-03 | 系统 status 三态探针 | fakeProber + fakePinger | green 条目带 elapsed；red 条目带 error；task_executor_heartbeats={} | PASS |
| TC-PHASE3R-04 | 系统 stats 聚合与租户范围 | SQLite api_4_conversation/dialog/identity_membership | 取首个成员租户；pv/uv/tokens/speed(×1000 口径)派生正确；无成员→code 102 "Tenant not found!" | PASS |
| TC-PHASE3R-05 | app permissions | SQLite team_membership | 逗号拆分去重；缺列（uid 兼容视图）降级 `[]` 不 500 | PASS |
| TC-PHASE3R-06 | offboard 队列快照 | SQLite kb_offboard_queue 3 行 | counts pending/failed/done/total=1/1/1/3；FIFO 排序；过滤 status；limit 生效且 counts 全局 | PASS |
| TC-PHASE3R-07 | offboard 队列路由鉴权 | `X-Intellect-Service-Token` | 无/错令牌 401；正确令牌 200+快照；bad limit 400 | PASS |
| TC-PHASE3R-08 | 队列路由未配令牌 | token="" | 501 fail-closed | PASS |
| TC-PHASE3R-09 | 聊天渠道 create 校验 | 缺 channel/非对象 config | 101/102 信封；成功 200 code 0，config 对象、chat_id null、status=1 | PASS |
| TC-PHASE3R-10 | 聊天渠道租户隔离 | 两租户各建 1 条 | 列表仅本租户；跨租户 get/delete→109 data:false | PASS |
| TC-PHASE3R-11 | 聊天渠道 PATCH + chat_id 校验 | dialog 自/他/缺 | data 包裹解包；缺→102、他租户→109、本租户→0；空 chat_id 清 null；跨租户 patch→109 | PASS |
| TC-PHASE3R-12 | 聊天渠道 runtime 对拍 | slack/whatsapp | slack→102 "Runtime snapshot is only available for WhatsApp."；whatsapp→102 "WhatsApp runtime is unavailable." | PASS |
| TC-PHASE3R-13 | Langfuse 保存校验+不回显 | httptest fake `/api/public/projects` | 缺字段 101；错 key 102 "Invalid Langfuse keys" 且不落库；正确 0 且 secret_key="(set)"（非明文） | PASS |
| TC-PHASE3R-14 | Langfuse 读取/删除 | 存行后 GET/DELETE | GET 带 project_id/name 且 secret 掩码；无行/删空→"Have not record any Langfuse keys."；删除→success true | PASS |
| TC-PHASE3R-15 | Langfuse SSRF 守卫 | httptest loopback URL | 默认 client 拒回环（不可达）；显式 allow 可通 | PASS |
| TC-PHASE3R-16 | 连接器 create 默认值+脱敏 | POST /connectors | 缺字段 102；默认 poll/status 0/refresh5/prune5/timeout1740；响应 api_key="[REDACTED]"，库内保留明文供 worker | PASS |
| TC-PHASE3R-17 | 连接器可见性（4.4.21） | 两用户各建 1 条 | 成员只见自己；admin(owner 头) 见全部；缺/跨用户→HTTP 404 code 40401 | PASS |
| TC-PHASE3R-18 | 连接器 PATCH 合并 [REDACTED] + reschedule | 原 config 含 secret | 回写 `[REDACTED]` 不丢 secret；url 更新生效；reschedule→501；`{"data":{...}}` 解包 | PASS |
| TC-PHASE3R-19 | 连接器 logs 分页投影 + 删除事务 | sync_logs 1 行（status 1） | logs total=1/kb_name 连接正确；delete 后 connector 0 行、sync_logs.status='2'（CANCEL） | PASS |
| TC-PHASE3R-20 | 连接器执行腿代理 | httptest fake rag-go | test/sync-due/OAuth 路径原样转发；身份头+服务令牌+Bearer；callback 无身份也代理；未配 base→503 code 102 | PASS |
| TC-PHASE3R-21 | 模型中心 providers 目录 | Catalog 3 工厂（含 Builtin） | available=true 隐藏 Builtin、rank 降序 OpenAI→VLLM；registered 初始 [] | PASS |
| TC-PHASE3R-22 | 模型中心 provider 注册 | PUT /providers | 缺 name 101；未知工厂 102 "not allowed"；成功 0；重复 102 "already exists"；列表可见 | PASS |
| TC-PHASE3R-23 | 模型中心实例/模型/开关/级联 | provider+instance+model 行 | 实例列表/合并实例模型（目录骨架+DB 状态）；PATCH inactive 落库；重复 add→102；drop 缺名 102 全不回滚；删 provider 级联 models 归零 | PASS |
| TC-PHASE3R-24 | 模型中心默认模型 + owner 门控 | tenant 行 llm_id 复合串 | GET /models/default 解析 chat 复合串；PATCH 写 embd_id；非 owner 40401；非法 model_type 40001 | PASS |
| TC-PHASE3R-25 | 模型中心 /models + users/me/models | 注册 provider+instance | /models 返回 2 个已加模型（含 instance_id）；me/models owner 命中；member 回落请求租户；ghost→102；PATCH owner 成功/member 拒绝 | PASS |
| TC-PHASE3R-26 | 模型中心执行腿代理 | httptest fake rag-go | connection/instances POST/chat probe 原样转发且带身份+服务令牌 | PASS |
| TC-PHASE3R-27 | kb-app 全量门禁 | `scripts/go-gate.sh` | gofmt/build/vet/test/契约/分层/基线/golangci-lint/race 全绿（os_getenv 114/77 未增长） | PASS |
| TC-PHASE3R-28 | rag-go 门禁与退役 | `scripts/lint_gate.sh`；`go test ./internal/httpapi -run 'TestPluginToolsRetired\|TestConnectorTestRejectsNonRestAPI'` | lint 无问题；plugin tools 退休 404 用例 PASS | PASS |
| TC-PHASE3R-29 | agentui 类型检查与单测 | `npm run type-check`；`npx jest portal migrated/redirects` | type-check rc=0（含 color-token 基线 prune 后）；jest 2 套件 14 用例 PASS | PASS |
| TC-PHASE3R-30 | modelGateway 值块三模式渲染断言 | `bash tests/e2e-tests/scripts/model-gateway-helm-assert.sh`（kb-app 仓） | MGW-01..23 全 PASS（含新增 MGW-23：三模式 KB_PLATFORM_DEFAULT_* 派生 + team-alt 联动），渲染期 fail-fast 4 例 PASS | PASS |
| TC-PHASE3R-31 | 文档一致性 | 方案 v1.6 / 细化方案 / REPORT / outline / cases / spec | WP 状态、开关、R6 注记一致 | PASS |
